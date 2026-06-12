import { FormEvent, useEffect, useMemo, useState } from "react";
import { apiClient } from "../api/client";
import type { ContentColumn, CrawlMethod, Source, SourceType } from "../api/types";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Modal } from "../components/Modal";
import { Notice } from "../components/Notice";
import { columnLabel, formatDateTime } from "../utils/format";

const sourceTypeOptions: Array<{ value: SourceType | "all"; label: string }> = [
  { value: "all", label: "全部类型" },
  { value: "government", label: "政府" },
  { value: "association", label: "协会" },
  { value: "industry_media", label: "行业媒体" },
  { value: "member_company", label: "会员单位" },
  { value: "standard_certification", label: "标准认证" },
  { value: "tender_project", label: "项目招投标" },
  { value: "research_report", label: "技术报告" },
  { value: "wechat", label: "微信" },
  { value: "overseas", label: "海外" },
  { value: "manual", label: "人工" }
];

const columnOptions: Array<{ value: ContentColumn | "all"; label: string }> = [
  { value: "all", label: "全部栏目" },
  { value: "weekly", label: "行业周报" },
  { value: "member_updates", label: "会员单位动态" },
  { value: "policy_standard", label: "政策标准" },
  { value: "projects", label: "项目/招投标" },
  { value: "reports", label: "技术报告" },
  { value: "events", label: "会议活动" },
  { value: "industry_chain", label: "产业链" },
  { value: "international", label: "国际动态" }
];

type SourceForm = {
  name: string;
  url: string;
  type: SourceType;
  defaultColumn: ContentColumn;
  crawlMethod: CrawlMethod;
  riskLevel: "low" | "medium" | "high";
  enabled: boolean;
  notes: string;
};

const blankForm: SourceForm = {
  name: "",
  url: "",
  type: "government",
  defaultColumn: "policy_standard",
  crawlMethod: "fetch",
  riskLevel: "low",
  enabled: true,
  notes: ""
};

const manualMaterialIntentKey = "wind-v3-open-manual-material";

function toForm(source?: Source): SourceForm {
  if (!source) return blankForm;
  return {
    name: source.name,
    url: source.url,
    type: source.type,
    defaultColumn: source.defaultColumn,
    crawlMethod: source.crawlMethod,
    riskLevel: source.riskLevel,
    enabled: source.enabled,
    notes: source.notes ?? ""
  };
}

function isManualSource(source: Source) {
  return source.crawlMethod === "manual" || source.url === "about:manual" || source.type === "manual";
}

function routeForColumn(column: ContentColumn) {
  const routeMap: Record<ContentColumn, string> = {
    weekly: "/weekly",
    member_updates: "/members",
    policy_standard: "/policies",
    projects: "/projects",
    reports: "/reports",
    events: "/weekly",
    industry_chain: "/weekly",
    international: "/weekly"
  };

  return routeMap[column];
}

function inferSourceRisk(form: SourceForm): SourceForm["riskLevel"] {
  if (form.crawlMethod === "manual" || form.type === "member_company" || form.type === "wechat" || form.type === "tender_project") return "high";
  if (form.crawlMethod === "browser" || form.crawlMethod === "external" || form.type === "standard_certification" || form.type === "government") return "medium";
  return "low";
}

function sourceCollectionMode(source: Source) {
  if (isManualSource(source)) {
    return { label: "人工录入", detail: "点击右侧按钮补充素材或配置渠道", tone: "info" as const };
  }
  if (source.crawlMethod === "browser" || source.crawlMethod === "external" || canUseFallback(source)) {
    return { label: "搜索补充", detail: "可编辑来源、重新检测或停用", tone: "neutral" as const };
  }
  return { label: "自动采集", detail: "公开网页自动读取", tone: "success" as const };
}

function sourceLatestResult(source: Source) {
  if (source.lastStatus === "ok") {
    return {
      label: source.lastItemCount ? `${source.lastItemCount} 条` : "已连接",
      detail: "最近一次采集成功",
      tone: "success" as const
    };
  }
  if (source.lastStatus === "manual_required" || isManualSource(source)) {
    return {
      label: "人工补充",
      detail: "需要录入素材或配置公开渠道",
      tone: "info" as const
    };
  }
  if (source.lastStatus === "warning") {
    return {
      label: "已记录",
      detail: "可作为后续采集线索",
      tone: "neutral" as const
    };
  }
  if (source.lastStatus === "failed") {
    return {
      label: "需要处理",
      detail: "请重新检测，或编辑来源后再试",
      tone: "info" as const
    };
  }
  return {
    label: "未检测",
    detail: "尚未进行采集测试",
    tone: "neutral" as const
  };
}

function canUseFallback(source: Source) {
  return source.crawlMethod === "browser"
    || source.crawlMethod === "external"
    || source.type === "tender_project"
    || source.type === "standard_certification"
    || /公共资源|招标|标准|认证|发展改革委|能源局/.test(`${source.name} ${source.url}`);
}

function sourceFixPatch(source: Source): Partial<Source> {
  const text = `${source.name} ${source.url} ${source.notes ?? ""}`;

  if (source.url === "about:manual" || source.crawlMethod === "manual" || source.type === "manual") {
    return { crawlMethod: "manual", riskLevel: "high" };
  }

  if (source.type === "member_company" || source.type === "wechat" || /会员|公众号|微信|公开渠道/.test(text)) {
    return { crawlMethod: "manual", riskLevel: "high" };
  }

  if (source.type === "tender_project" || /公共资源|招标|投标|采购|cebpubservice|ggzy/.test(text)) {
    return { crawlMethod: "browser", riskLevel: "high" };
  }

  if (source.type === "standard_certification" || /标准|认证|samr|cqc|cgc/.test(text)) {
    return { crawlMethod: "browser", riskLevel: "medium" };
  }

  if (source.lastStatus === "failed") {
    return { crawlMethod: "external", riskLevel: "medium" };
  }

  if (source.type === "government" || /\.gov\.cn|发展改革委|能源局/.test(text)) {
    return { crawlMethod: "fetch", riskLevel: "medium" };
  }

  if (source.type === "association") {
    return { crawlMethod: "fetch", riskLevel: "low" };
  }

  return { crawlMethod: "fetch", riskLevel: "medium" };
}

function patchChanged(source: Source, patch: Partial<Source>) {
  return Object.entries(patch).some(([key, value]) => source[key as keyof Source] !== value);
}

function sourceActionHint(source: Source) {
  if (isManualSource(source)) return "先配置会员名单和公开渠道，再录入素材。";
  if (source.lastStatus === "failed") return "建议先重新检测；仍无内容时编辑来源或停用。";
  if (source.crawlMethod === "browser" || source.crawlMethod === "external") return "搜索补充来源可编辑关键词或重新检测。";
  return "";
}

function SourceLabel({ label, detail, tone }: { label: string; detail: string; tone: "success" | "info" | "neutral" | "warning" }) {
  return (
    <div className="source-state">
      <span className={`source-pill source-pill-${tone}`}>{label}</span>
      <small>{detail}</small>
    </div>
  );
}

export function SourceCenter() {
  const [sources, setSources] = useState<Source[]>([]);
  const [typeFilter, setTypeFilter] = useState<SourceType | "all">("all");
  const [columnFilter, setColumnFilter] = useState<ContentColumn | "all">("all");
  const [enabledFilter, setEnabledFilter] = useState<"all" | "enabled" | "disabled">("all");
  const [loading, setLoading] = useState(true);
  const [checkAllLoading, setCheckAllLoading] = useState(false);
  const [fixingSources, setFixingSources] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Source | null>(null);
  const [form, setForm] = useState<SourceForm>(blankForm);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "danger" | "warning"; title: string; message: string } | null>(null);

  const load = async () => {
    setLoading(true);
    const result = await apiClient.listSources({
      type: typeFilter,
      column: columnFilter,
      enabled: enabledFilter === "all" ? "all" : enabledFilter === "enabled"
    });
    if (result.ok && result.data) setSources(result.data.sources);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, [typeFilter, columnFilter, enabledFilter]);

  const totals = useMemo(() => ({
    total: sources.length,
    ok: sources.filter((source) => source.lastStatus === "ok").length,
    fallback: sources.filter((source) => source.lastStatus === "failed" && canUseFallback(source)).length,
    manual: sources.filter((source) => source.lastStatus === "manual_required" || source.crawlMethod === "manual").length,
    adjust: sources.filter((source) => source.lastStatus === "failed" && !canUseFallback(source)).length
  }), [sources]);

  const openCreate = () => {
    setEditing(null);
    setForm(blankForm);
    setModalOpen(true);
  };

  const openEdit = (source: Source) => {
    setEditing(source);
    setForm(toForm(source));
    setModalOpen(true);
  };

  const configureManualSource = (source: Source) => {
    openEdit(source);
  };

  const enterManualMaterial = (source: Source) => {
    const route = routeForColumn(source.defaultColumn);
    sessionStorage.setItem(manualMaterialIntentKey, JSON.stringify({
      action: "open-manual-material-form",
      sourceId: source.id,
      sourceName: source.name,
      url: source.url === "about:manual" ? "" : source.url,
      sourceType: source.type,
      column: source.defaultColumn,
      columnLabel: columnLabel[source.defaultColumn],
      notes: source.notes ?? "",
      targetRoute: route,
      createdAt: new Date().toISOString()
    }));
    window.location.hash = route;
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const nextForm = { ...form, riskLevel: inferSourceRisk(form) };
    const result = editing
      ? await apiClient.updateSource(editing.id, nextForm)
      : await apiClient.createSource({ ...nextForm, notes: nextForm.notes });
    if (result.ok) {
      setNotice({ tone: "success", title: editing ? "已保存" : "信源已添加", message: result.data?.source.name ?? "" });
      setModalOpen(false);
      await load();
    } else {
      setNotice({ tone: "danger", title: "保存失败", message: result.error ?? "未知错误" });
    }
    setSaving(false);
  };

  const toggleEnabled = async (source: Source) => {
    const result = await apiClient.updateSource(source.id, { enabled: !source.enabled });
    if (result.ok) {
      setNotice({ tone: "success", title: source.enabled ? "已停用" : "已启用", message: source.name });
      await load();
    } else {
      setNotice({ tone: "danger", title: "更新失败", message: result.error ?? "未知错误" });
    }
  };

  const checkOne = async (source: Source) => {
    setCheckingId(source.id);
    const result = await apiClient.checkSource(source.id);
    if (result.ok && result.data) {
      const display = sourceLatestResult(result.data.source);
      setNotice({
        tone: result.data.source.lastStatus === "failed" ? "warning" : "success",
        title: "检测完成",
        message: `${source.name}：${display.label}，${display.detail}`
      });
      await load();
    } else {
      setNotice({ tone: "danger", title: "检测失败", message: result.error ?? "未知错误" });
    }
    setCheckingId(null);
  };

  const checkAll = async () => {
    setCheckAllLoading(true);
    const result = await apiClient.checkAllSources();
    if (result.ok && result.data) {
      const checkedSources = result.data.results ?? [];
      const direct = checkedSources.filter((source) => source.lastStatus === "ok").length;
      const fallback = checkedSources.filter((source) => source.lastStatus === "failed" && canUseFallback(source)).length;
      const manual = checkedSources.filter((source) => source.lastStatus === "manual_required" || source.crawlMethod === "manual").length;
      const adjust = checkedSources.filter((source) => source.lastStatus === "failed" && !canUseFallback(source)).length;
      setNotice({
        tone: adjust ? "warning" : "success",
        title: "检测完成",
        message: `自动读取 ${direct} 个，辅助或人工处理 ${fallback + manual} 个，待整理 ${adjust} 个。`
      });
      await load();
    } else {
      setNotice({ tone: "danger", title: "检测失败", message: result.error ?? "未知错误" });
    }
    setCheckAllLoading(false);
  };

  const fixSources = async () => {
    setFixingSources(true);
    const changes = sources
      .map((source) => ({ source, patch: sourceFixPatch(source) }))
      .filter(({ source, patch }) => patchChanged(source, patch));

    if (!changes.length) {
      setNotice({ tone: "success", title: "来源已整理", message: "当前来源已经按栏目和采集方式归类，无需调整。" });
      setFixingSources(false);
      return;
    }

    const preview = changes.slice(0, 8).map(({ source }) => `- ${source.name}`).join("\n");
    const more = changes.length > 8 ? `\n等 ${changes.length} 个来源` : "";
    if (!window.confirm(`将整理 ${changes.length} 个来源的获取方式。\n\n${preview}${more}\n\n是否继续？`)) {
      setFixingSources(false);
      return;
    }

    const results = await Promise.all(
      changes.map(({ source, patch }) => apiClient.updateSource(source.id, patch))
    );
    const failed = results.filter((result) => !result.ok).length;

    setNotice({
      tone: failed ? "warning" : "success",
      title: "来源已整理",
        message: failed
        ? `已整理 ${changes.length - failed} 个来源，${failed} 个来源未更新，可逐条编辑。`
        : `已整理 ${changes.length} 个来源：普通网页自动采集，特殊页面辅助采集，会员和微信内容人工录入。`
    });
    await load();
    setFixingSources(false);
  };

  const disableSource = async (source: Source) => {
    if (!window.confirm(`确认移除这个来源吗？\n\n${source.name}\n\n移除后不会再参与后续采集，历史文章不受影响。`)) return;
    const result = await apiClient.deleteSource(source.id);
    if (result.ok) {
      setNotice({ tone: "success", title: "已停用", message: `${source.name} 已软删除/停用，历史引用保留。` });
      await load();
    } else {
      setNotice({ tone: "danger", title: "停用失败", message: result.error ?? "未知错误" });
    }
  };

  const editingManualSource = editing
    ? isManualSource(editing)
    : form.crawlMethod === "manual" || form.url === "about:manual" || form.type === "manual";

  return (
    <div className="page-stack">
      <section className="toolbar-row">
        <div>
          <p className="eyebrow">来源管理</p>
          <h2>信息来源</h2>
          <p>维护公众号文章来源，设置每个来源属于哪个栏目、是否启用、如何获取内容。</p>
        </div>
        <div className="toolbar-actions">
          <Button onClick={openCreate} variant="primary">新增信源</Button>
          <Button loading={fixingSources} onClick={fixSources}>{fixingSources ? "正在整理来源" : "一键整理来源"}</Button>
          <Button loading={checkAllLoading} onClick={checkAll}>{checkAllLoading ? "正在检测全部信源" : "检测全部信源"}</Button>
        </div>
      </section>

      {notice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} /> : null}

      <section className="source-explain-grid">
        <div>
          <strong>这个页面做什么</strong>
          <p>这里统一管理系统采集文章时会参考的网站、公众号、会员单位和人工补充来源。</p>
        </div>
        <div>
          <strong>怎么整理来源</strong>
          <p>点“一键整理来源”后，系统会按来源类型分配获取方式：普通网页自动采集，特殊页面辅助采集，会员和微信内容人工录入。</p>
        </div>
        <div>
          <strong>待处理内容在哪里看</strong>
          <p>素材是否需要确认，不在这里处理。选题后进入“审核处理”页面统一确认。</p>
        </div>
      </section>

      <section className="mini-metrics">
        <div><strong>{totals.total}</strong><span>当前列表</span></div>
        <div><strong>{sources.filter((source) => source.enabled).length}</strong><span>已启用</span></div>
        <div><strong>{sources.filter((source) => source.crawlMethod === "manual" || source.url === "about:manual").length}</strong><span>人工录入</span></div>
        <div><strong>{totals.ok}</strong><span>最近有内容</span></div>
      </section>

      <section className="filter-card">
        <label>
          <span>信源类型</span>
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as SourceType | "all")}>{sourceTypeOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select>
        </label>
        <label>
          <span>栏目</span>
          <select value={columnFilter} onChange={(event) => setColumnFilter(event.target.value as ContentColumn | "all")}>{columnOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select>
        </label>
        <label>
          <span>启用状态</span>
          <select value={enabledFilter} onChange={(event) => setEnabledFilter(event.target.value as "all" | "enabled" | "disabled")}>
            <option value="all">全部</option>
            <option value="enabled">已启用</option>
            <option value="disabled">已停用</option>
          </select>
        </label>
      </section>

      <section className="panel-card no-padding">
        {loading ? (
          <div className="table-loading">正在加载信源...</div>
        ) : sources.length ? (
          <div className="source-table">
            <div className="source-row source-head">
              <span>信源</span>
              <span>栏目</span>
              <span>获取方式</span>
              <span>最近结果</span>
              <span>上次检测</span>
              <span>操作</span>
            </div>
            {sources.map((source) => {
              const mode = sourceCollectionMode(source);
              const result = sourceLatestResult(source);
              const manual = isManualSource(source);
              const actionHint = sourceActionHint(source);
              return (
                <div className="source-row" key={source.id}>
                  <div>
                    <strong>{source.name}</strong>
                    <a href={source.url} target="_blank" rel="noreferrer">{source.url}</a>
                    <p>{source.notes}</p>
                  </div>
                  <div>
                    <span>{columnLabel[source.defaultColumn]}</span>
                    <small>{source.enabled ? "已启用" : "已停用"}</small>
                  </div>
                  <SourceLabel {...mode} />
                  <SourceLabel {...result} />
                  <div>
                    <span>{formatDateTime(source.lastCheckedAt)}</span>
                    <small>{source.lastItemCount ?? 0} 条</small>
                  </div>
                  <div className="row-actions">
                    {manual ? (
                      <>
                        <Button size="sm" variant="primary" onClick={() => enterManualMaterial(source)}>录入素材</Button>
                        <Button size="sm" variant="ghost" onClick={() => configureManualSource(source)}>配置渠道</Button>
                      </>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => openEdit(source)}>编辑来源</Button>
                    )}
                    <Button size="sm" loading={checkingId === source.id} onClick={() => checkOne(source)}>{checkingId === source.id ? "正在检测" : "重新检测"}</Button>
                    <Button size="sm" variant="soft" onClick={() => toggleEnabled(source)}>{source.enabled ? "停用" : "启用"}</Button>
                    <Button size="sm" variant="danger" onClick={() => disableSource(source)}>移除</Button>
                    {actionHint ? <small>{actionHint}</small> : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState title="没有匹配的信源" description="调整筛选条件，或新增一个公开信源。" action={<Button onClick={openCreate}>新增信源</Button>} />
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "编辑信源" : "新增信源"}
        description={editingManualSource ? "可以在备注里填写会员名单、公开渠道、采集说明。" : "配置来源所属栏目和获取方式。"}
      >
        <form className="form-grid" onSubmit={save}>
          <label className="form-field span-2"><span>信源名称</span><input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="例如：国家能源局" /></label>
          <label className="form-field span-2"><span>URL</span><input value={form.url} onChange={(event) => setForm({ ...form, url: event.target.value })} placeholder="https://..." /></label>
          <label className="form-field"><span>信源类型</span><select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as SourceType })}>{sourceTypeOptions.filter((item) => item.value !== "all").map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
          <label className="form-field"><span>默认栏目</span><select value={form.defaultColumn} onChange={(event) => setForm({ ...form, defaultColumn: event.target.value as ContentColumn })}>{columnOptions.filter((item) => item.value !== "all").map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
          <label className="form-field"><span>获取方式</span><select value={form.crawlMethod} onChange={(event) => setForm({ ...form, crawlMethod: event.target.value as CrawlMethod })}><option value="fetch">自动采集</option><option value="browser">辅助采集</option><option value="external">辅助采集</option><option value="manual">人工录入</option><option value="pdf">PDF/报告</option></select></label>
          <label className="form-field span-2">
            <span>{editingManualSource ? "备注 / 会员名单 / 公开渠道" : "备注"}</span>
            <textarea
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
              rows={editingManualSource ? 5 : 3}
              placeholder={editingManualSource ? "例如：会员单位名单、官网链接、公众号名称、公开渠道、联系人提供的采集说明。" : "补充说明。"}
            />
          </label>
          <label className="switch-line span-2"><input type="checkbox" checked={form.enabled} onChange={(event) => setForm({ ...form, enabled: event.target.checked })} /><span>启用该信源</span></label>
          <div className="modal-actions span-2">
            <Button variant="ghost" type="button" onClick={() => setModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={saving} type="submit">{saving ? "正在保存" : "保存"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
