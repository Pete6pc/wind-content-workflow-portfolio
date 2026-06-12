import { useEffect, useMemo, useState } from "react";
import { apiClient } from "../api/client";
import type { Task, TaskStatus, TaskType } from "../api/types";
import { Button } from "../components/Button";
import { Drawer } from "../components/Drawer";
import { EmptyState } from "../components/EmptyState";
import { Notice } from "../components/Notice";
import { StatusBadge } from "../components/StatusBadge";
import { formatFullDateTime, taskTypeLabel } from "../utils/format";

const taskTypes: Array<{ value: TaskType | "all"; label: string }> = [
  { value: "all", label: "全部类型" },
  { value: "source_check", label: "信源检测" },
  { value: "collect", label: "采集" },
  { value: "classify", label: "分类" },
  { value: "generate", label: "生成" },
  { value: "qa", label: "质检" },
  { value: "export", label: "导出" },
  { value: "model_test", label: "模型测试" }
];

const taskStatuses: Array<{ value: TaskStatus | "all"; label: string }> = [
  { value: "all", label: "全部状态" },
  { value: "queued", label: "排队中" },
  { value: "running", label: "运行中" },
  { value: "completed", label: "已完成" },
  { value: "failed", label: "失败" },
  { value: "cancelled", label: "已取消" }
];

const taskProgress = (task: Task, now = Date.now()) => {
  if (task.status === "completed") return 100;
  if (task.status === "failed" || task.status === "cancelled") return Math.max(0, Math.min(100, task.progress ?? 0));
  const base = Math.max(0, Math.min(99, task.progress ?? 0));
  const started = task.startedAt ? new Date(task.startedAt).getTime() : now;
  const elapsedSeconds = Math.max(0, Math.floor((now - started) / 1000));
  const estimate = task.status === "queued"
    ? Math.min(8, Math.floor(elapsedSeconds / 3))
    : Math.min(95, base + Math.floor(elapsedSeconds / 5));
  return Math.max(base, estimate);
};

const isActiveTask = (task: Task) => task.status === "running" || task.status === "queued";

export function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [typeFilter, setTypeFilter] = useState<TaskType | "all">("all");
  const [statusFilter, setStatusFilter] = useState<TaskStatus | "all">("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Task | null>(null);
  const [nowTick, setNowTick] = useState(Date.now());
  const [notice, setNotice] = useState<{ tone: "success" | "danger" | "warning"; title: string; message: string } | null>(null);

  const load = async (silent = false, showSpinner = true) => {
    if (silent) {
      if (showSpinner) setRefreshing(true);
    }
    else setLoading(true);
    const result = await apiClient.listTasks({ type: typeFilter, status: statusFilter, limit: 80 });
    if (result.ok && result.data) {
      const nextTasks = result.data.tasks;
      setTasks(nextTasks);
      setSelected((current) => current ? nextTasks.find((task) => task.id === current.id) ?? current : current);
    }
    else setNotice({ tone: "danger", title: "加载失败", message: result.error ?? "未知错误" });
    setLoading(false);
    if (showSpinner) setRefreshing(false);
  };

  useEffect(() => {
    void load();
  }, [typeFilter, statusFilter]);

  useEffect(() => {
    if (!tasks.some(isActiveTask)) return;
    const timer = window.setInterval(() => {
      setNowTick(Date.now());
      void load(true, false);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [tasks, typeFilter, statusFilter]);

  const stats = useMemo(() => ({
    total: tasks.length,
    completed: tasks.filter((task) => task.status === "completed").length,
    failed: tasks.filter((task) => task.status === "failed").length,
    running: tasks.filter((task) => task.status === "running" || task.status === "queued").length
  }), [tasks]);

  const retry = async (task: Task) => {
    setRetryingId(task.id);
    const result = await apiClient.retryTask(task.id);
    if (result.ok && result.data) {
      setNotice({ tone: result.data.task.status === "failed" ? "warning" : "success", title: "重试已完成", message: result.data.task.resultSummary ?? result.data.task.message });
      await load(true);
    } else {
      setNotice({ tone: "danger", title: "重试失败", message: result.error ?? "未知错误" });
    }
    setRetryingId(null);
  };

  return (
    <div className="page-stack">
      <section className="toolbar-row">
        <div>
          <p className="eyebrow">Task log</p>
          <h2>任务记录</h2>
          <p>展示采集、生成、检测、导出任务；失败原因必须直接可见。</p>
        </div>
        <div className="toolbar-actions">
          <Button loading={refreshing} onClick={() => load(true)}>{refreshing ? "正在刷新" : "刷新任务"}</Button>
        </div>
      </section>

      {notice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} /> : null}

      <section className="mini-metrics">
        <div><strong>{stats.total}</strong><span>当前任务</span></div>
        <div><strong>{stats.completed}</strong><span>已完成</span></div>
        <div><strong>{stats.failed}</strong><span>失败</span></div>
        <div><strong>{stats.running}</strong><span>运行/排队</span></div>
      </section>

      <section className="filter-card">
        <label>
          <span>任务类型</span>
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as TaskType | "all")}>{taskTypes.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select>
        </label>
        <label>
          <span>任务状态</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as TaskStatus | "all")}>{taskStatuses.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select>
        </label>
      </section>

      <section className="panel-card no-padding">
        {loading ? (
          <div className="table-loading">正在加载任务...</div>
        ) : tasks.length ? (
          <div className="task-table">
            <div className="task-table-row task-table-head">
              <span>任务</span>
              <span>类型</span>
              <span>状态</span>
              <span>进度</span>
              <span>时间</span>
              <span>操作</span>
            </div>
            {tasks.map((task) => (
              <div className="task-table-row" key={task.id}>
                <div>
                  <strong>{task.title}</strong>
                  <p>{task.message}</p>
                  {task.error ? <p className="error-line">{task.error}</p> : null}
                </div>
                <span>{taskTypeLabel[task.type]}</span>
                <StatusBadge value={task.status} />
                <div className="progress-cell">
                  <div className={`progress-track ${isActiveTask(task) ? "is-running" : ""}`}><span style={{ width: `${taskProgress(task, nowTick)}%` }} /></div>
                  <span>{taskProgress(task, nowTick)}%</span>
                </div>
                <span>{formatFullDateTime(task.startedAt)}</span>
                <div className="row-actions">
                  <Button size="sm" variant="ghost" onClick={() => setSelected(task)}>详情</Button>
                  <Button size="sm" loading={retryingId === task.id} disabled={task.status !== "failed" || task.type !== "collect"} onClick={() => retry(task)}>
                    {task.status === "failed" && task.type !== "collect" ? "查看原因" : retryingId === task.id ? "正在重试" : "重试采集"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="没有任务记录" description="调整筛选条件或执行一次采集/生成任务。" />
        )}
      </section>

      <Drawer open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.title ?? "任务详情"} subtitle={selected ? taskTypeLabel[selected.type] : undefined}>
        {selected ? (
          <div className="detail-stack">
            <div className="tag-row"><StatusBadge value={selected.status} /><span className="tag">{taskTypeLabel[selected.type]}</span></div>
            <dl className="compact-dl">
              <div><dt>开始时间</dt><dd>{formatFullDateTime(selected.startedAt)}</dd></div>
              <div><dt>结束时间</dt><dd>{formatFullDateTime(selected.finishedAt)}</dd></div>
              <div>
                <dt>进度</dt>
                <dd>
                  <span className="progress-detail">
                    <span>{taskProgress(selected, nowTick)}%</span>
                    <span className={`progress-track ${isActiveTask(selected) ? "is-running" : ""}`}><span style={{ width: `${taskProgress(selected, nowTick)}%` }} /></span>
                  </span>
                </dd>
              </div>
              <div><dt>摘要</dt><dd>{selected.resultSummary ?? "—"}</dd></div>
            </dl>
            <section><h3>任务消息</h3><p>{selected.message}</p></section>
            {selected.error ? <section className="error-box"><h3>错误原因</h3><p>{selected.error}</p></section> : null}
            {selected.meta ? <section><h3>Meta</h3><pre>{JSON.stringify(selected.meta, null, 2)}</pre></section> : null}
            <div className="drawer-actions"><Button disabled={selected.status !== "failed" || selected.type !== "collect"} loading={retryingId === selected.id} onClick={() => retry(selected)}>{selected.status === "failed" && selected.type !== "collect" ? "该任务暂不支持重试" : "重新运行采集任务"}</Button></div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
