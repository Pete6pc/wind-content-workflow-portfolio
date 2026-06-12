import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  FolderOpen,
  Globe2,
  Newspaper,
  RefreshCw,
  type LucideIcon
} from "lucide-react";
import { apiClient } from "../api/client";
import type { Dashboard, Health } from "../api/types";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Notice } from "../components/Notice";
import { StatusBadge } from "../components/StatusBadge";
import { formatDateTime, taskTypeLabel } from "../utils/format";

type Props = {
  onNavigate: (path: string) => void;
};

type TaskCard = {
  title: string;
  description: string;
  path: string;
  icon: LucideIcon;
  badge?: ReactNode;
  primary?: boolean;
};

export function Overview({ onNavigate }: Props) {
  const [health, setHealth] = useState<Health | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [folderState, setFolderState] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState<string>("");

  const load = async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    const [healthResult, dashboardResult] = await Promise.all([apiClient.getHealth(), apiClient.getDashboard()]);
    setHealth(healthResult);
    if (dashboardResult.ok && dashboardResult.data) setDashboard(dashboardResult.data);
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const openFolder = async () => {
    setFolderState("loading");
    const result = await apiClient.openOutputFolder();
    if (result.ok && result.data) {
      setFolderState("success");
      setMessage(`已请求打开：${result.data.dir}`);
    } else {
      setFolderState("error");
      setMessage(result.error ?? "打开输出文件夹失败。");
    }
  };

  if (loading || !dashboard) {
    return (
      <div className="page-stack">
        <div className="hero-skeleton" />
        <div className="grid metrics-grid">
          <div className="skeleton-card" />
          <div className="skeleton-card" />
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
      </div>
    );
  }

  const tasks: TaskCard[] = [
    {
      title: "制作行业周报",
      description: "采集本周素材，选择选题，审核后生成公众号 HTML。",
      path: "/weekly",
      icon: Newspaper,
      primary: true
    },
    {
      title: "处理待审核素材",
      description: "集中确认已选素材是否可用于发布。",
      path: "/review",
      icon: CheckCircle2,
      badge: dashboard.stats.pendingReviewTotal ? `${dashboard.stats.pendingReviewTotal} 条待处理` : "暂无待处理"
    },
    {
      title: "查看成稿文件",
      description: "预览已生成文章，复制源码到公众号后台。",
      path: "/outputs",
      icon: FileText,
      badge: `${dashboard.stats.articlesTotal} 篇`
    },
    {
      title: "管理信息来源",
      description: "维护网站、公众号和人工录入来源。",
      path: "/sources",
      icon: Globe2,
      badge: `${dashboard.stats.sourcesTotal} 个来源`
    }
  ];

  return (
    <div className="page-stack">
      <section className="home-hero">
        <div>
          <p className="eyebrow">工作台</p>
          <h2>公众号工作台</h2>
          <p>选择一个任务开始。</p>
        </div>
        <div className="home-hero-actions">
          <Button variant="primary" size="lg" icon={<Newspaper size={18} />} onClick={() => onNavigate("/weekly")}>
            制作行业周报
          </Button>
          <Button loading={refreshing} icon={<RefreshCw size={17} />} onClick={() => load(true)}>
            {refreshing ? "正在刷新" : "刷新状态"}
          </Button>
        </div>
      </section>

      {message ? <Notice tone={folderState === "error" ? "danger" : "success"} title={folderState === "error" ? "操作失败" : "操作完成"} message={message} /> : null}

      <section className="home-task-grid" aria-label="主要任务">
        {tasks.map((task) => {
          const Icon = task.icon;
          return (
            <button
              className={`home-task-card ${task.primary ? "primary" : ""}`}
              key={task.path}
              onClick={() => onNavigate(task.path)}
            >
              <span className="home-task-icon"><Icon size={20} /></span>
              <span className="home-task-copy">
                <strong>{task.title}</strong>
                <span>{task.description}</span>
              </span>
              <span className="home-task-side">
                {task.badge ? <em>{task.badge}</em> : null}
                <ArrowRight size={18} />
              </span>
            </button>
          );
        })}
      </section>

      <section className="home-status-strip">
        <div>
          <strong>{dashboard.stats.candidatesTotal}</strong>
          <span>候选素材</span>
        </div>
        <div>
          <strong>{dashboard.stats.selectedTotal}</strong>
          <span>已选素材</span>
        </div>
        <div>
          <strong>{dashboard.stats.pendingReviewTotal}</strong>
          <span>待审核素材</span>
        </div>
        <div>
          <strong>{health?.ok ? "正常" : "待检查"}</strong>
          <span>本地服务</span>
        </div>
      </section>

      <section className="home-section-grid">
        <div className="panel-card">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">最近任务</p>
              <h2>系统处理记录</h2>
            </div>
            <Button variant="ghost" onClick={() => onNavigate("/tasks")}>查看全部</Button>
          </div>
          <div className="list-stack">
            {dashboard.recentTasks.slice(0, 4).map((task) => (
              <div className="task-row" key={task.id}>
                <div>
                  <strong>{task.title}</strong>
                  <p>{taskTypeLabel[task.type]} · {task.message}</p>
                </div>
                <div className="task-row-side">
                  <StatusBadge value={task.status} />
                  <span>{formatDateTime(task.startedAt)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel-card">
          <div className="panel-title-row">
            <div>
              <p className="eyebrow">成稿文件</p>
              <h2>最近生成</h2>
            </div>
            <div className="toolbar-actions">
              <Button variant="soft" icon={<FolderOpen size={17} />} loading={folderState === "loading"} onClick={openFolder}>
                {folderState === "loading" ? "正在打开" : "打开文件夹"}
              </Button>
              <Button variant="primary" onClick={() => onNavigate("/outputs")}>查看成稿</Button>
            </div>
          </div>
          {dashboard.recentArticles.length ? (
            <div className="article-strip compact">
              {dashboard.recentArticles.slice(0, 3).map((article) => (
                <button className="article-chip" key={article.id} onClick={() => onNavigate("/outputs")}>
                  <strong>{article.title}</strong>
                  <span>{article.summary}</span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState title="还没有成稿文件" description="完成选题和审核后，可以在行业周报页面生成文章。" />
          )}
        </div>
      </section>
    </div>
  );
}
