import { FormEvent, useEffect, useMemo, useState } from "react";
import { apiClient } from "../api/client";
import type { ArticleMode, Candidate, CandidateStatus, ContentColumn, ReviewStatus, SourceType } from "../api/types";
import { Button } from "../components/Button";
import { CandidateCard } from "../components/CandidateCard";
import { Drawer } from "../components/Drawer";
import { EmptyState } from "../components/EmptyState";
import { analyzeIntegrity, IntegrityPanel } from "../components/IntegrityPanel";
import { Modal } from "../components/Modal";
import { Notice } from "../components/Notice";
import { StatusBadge } from "../components/StatusBadge";
import { columnLabel, formatFullDateTime } from "../utils/format";

type WorkspaceProps = {
  column: ContentColumn;
  mode: ArticleMode;
  title: string;
  subtitle: string;
  collectLabel: string;
  generateLabel: string;
  titleHint: string;
  requirements: string;
  strictSourceCheck?: boolean;
  highlight?: "member" | "policy" | "project" | "report" | "weekly";
  minCount?: number;
};

type ManualForm = {
  title: string;
  url: string;
  sourceName: string;
  sourceType: SourceType;
  summary: string;
  bodyText: string;
  memberName: string;
  selected: boolean;
  reviewStatus: ReviewStatus;
  autoFetchUrl: boolean;
};

type SortMode = "score_desc" | "time_desc" | "selected_first" | "review_first";

type ManualOpenRequest = {
  column?: ContentColumn;
  sourceName?: string;
  sourceType?: SourceType;
  url?: string;
  notes?: string;
};

const manualOpenStorageKey = "wind-v3-open-manual-material";

const initialManualForm: ManualForm = {
  title: "",
  url: "",
  sourceName: "人工添加",
  sourceType: "manual",
  summary: "",
  bodyText: "",
  memberName: "",
  selected: true,
  reviewStatus: "not_required",
  autoFetchUrl: true
};

const sourceTypes: Array<{ value: SourceType; label: string }> = [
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

const pageSize = 10;

function buildManualForm(highlight?: WorkspaceProps["highlight"]): ManualForm {
  if (highlight === "member") return { ...initialManualForm, sourceName: "会员单位公开动态", sourceType: "member_company", reviewStatus: "pending" };
  if (highlight === "policy") return { ...initialManualForm, sourceName: "政策/标准公开来源", sourceType: "government" };
  if (highlight === "project") return { ...initialManualForm, sourceName: "招投标公开来源", sourceType: "tender_project", reviewStatus: "pending" };
  if (highlight === "report") return { ...initialManualForm, sourceName: "公开报告来源", sourceType: "research_report", reviewStatus: "pending" };
  return initialManualForm;
}

export function ContentWorkspace({
  column,
  mode,
  title,
  subtitle,
  collectLabel,
  generateLabel,
  titleHint,
  requirements,
  strictSourceCheck = true,
  highlight = "weekly",
  minCount = 3
}: WorkspaceProps) {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [reviewFilter, setReviewFilter] = useState<ReviewStatus | "all">("all");
  const [statusFilter, setStatusFilter] = useState<CandidateStatus | "all">("all");
  const [sortMode, setSortMode] = useState<SortMode>("score_desc");
  const [minScore, setMinScore] = useState(0);
  const [quickFilter, setQuickFilter] = useState<"all" | "high" | "selected" | "needs_review">("all");
  const [page, setPage] = useState(1);
  const [collecting, setCollecting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [bulkLoading, setBulkLoading] = useState<"select" | "clear" | null>(null);
  const [folderLoading, setFolderLoading] = useState(false);
  const [latestLoading, setLatestLoading] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualFetchingUrl, setManualFetchingUrl] = useState(false);
  const [quickUrl, setQuickUrl] = useState("");
  const [quickSourceType, setQuickSourceType] = useState<SourceType>(buildManualForm(highlight).sourceType);
  const [quickImporting, setQuickImporting] = useState(false);
  const [manualForm, setManualForm] = useState<ManualForm>(buildManualForm(highlight));
  const [notice, setNotice] = useState<{ tone: "success" | "warning" | "danger" | "info"; title: string; message: string } | null>(null);

  const load = async () => {
    setLoading(true);
    const result = await apiClient.listCandidates({ column, q: query, reviewStatus: reviewFilter, status: statusFilter });
    if (result.ok && result.data) setCandidates(result.data.candidates);
    else setNotice({ tone: "danger", title: "加载失败", message: result.error ?? "未知错误" });
    setLoading(false);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 160);
    return () => window.clearTimeout(timer);
  }, [column, query, reviewFilter, statusFilter]);

  useEffect(() => {
    const nextManualForm = buildManualForm(highlight);
    setManualForm(nextManualForm);
    setQuickSourceType(nextManualForm.sourceType);
  }, [highlight]);

  useEffect(() => {
    const raw = window.sessionStorage.getItem(manualOpenStorageKey);
    if (!raw) return;
    let request: ManualOpenRequest | null = null;
    try {
      request = JSON.parse(raw) as ManualOpenRequest;
    } catch {
      request = null;
    }
    if (!request) {
      window.sessionStorage.removeItem(manualOpenStorageKey);
      return;
    }
    if (request.column && request.column !== column && column !== "weekly") return;
    const base = buildManualForm(highlight);
    setManualForm({
      ...base,
      sourceName: request.sourceName || base.sourceName,
      sourceType: request.sourceType || base.sourceType,
      url: request.url && request.url !== "about:manual" ? request.url : "",
      summary: request.notes ? `来源说明：${request.notes}` : base.summary,
      reviewStatus: request.sourceType === "member_company" ? "pending" : base.reviewStatus
    });
    setManualOpen(true);
    setNotice({
      tone: "info",
      title: "请补充素材内容",
      message: request.sourceName ? `正在录入：${request.sourceName}` : "请填写标题、来源、链接和摘要。"
    });
    window.sessionStorage.removeItem(manualOpenStorageKey);
  }, [column, highlight]);

  useEffect(() => {
    setPage(1);
  }, [column, query, reviewFilter, statusFilter, sortMode, minScore, quickFilter]);

  const selected = useMemo(() => candidates.filter((candidate) => candidate.selected), [candidates]);
  const integrity = useMemo(() => analyzeIntegrity(selected, minCount), [selected, minCount]);
  const selectedNeedsReview = useMemo(
    () =>
      selected.filter(
        (candidate) =>
          candidate.reviewStatus === "pending" ||
          candidate.status === "needs_review" ||
          (candidate.requiresManualReview && candidate.reviewStatus !== "confirmed")
      ),
    [selected]
  );
  const filteredCandidates = useMemo(() => {
    const rows = candidates.filter((candidate) => {
      if (candidate.score < minScore) return false;
      if (quickFilter === "high" && candidate.score < 85) return false;
      if (quickFilter === "selected" && !candidate.selected) return false;
      if (quickFilter === "needs_review" && candidate.reviewStatus !== "pending" && candidate.status !== "needs_review") return false;
      return true;
    });
    return [...rows].sort((a, b) => {
      if (sortMode === "time_desc") return new Date(b.collectedAt).getTime() - new Date(a.collectedAt).getTime();
      if (sortMode === "selected_first") return Number(b.selected) - Number(a.selected) || b.score - a.score;
      if (sortMode === "review_first") {
        const reviewA = a.reviewStatus === "pending" || a.status === "needs_review" ? 1 : 0;
        const reviewB = b.reviewStatus === "pending" || b.status === "needs_review" ? 1 : 0;
        return reviewB - reviewA || b.score - a.score;
      }
      return b.score - a.score || new Date(b.collectedAt).getTime() - new Date(a.collectedAt).getTime();
    });
  }, [candidates, minScore, quickFilter, sortMode]);
  const pageCount = Math.max(1, Math.ceil(filteredCandidates.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageCandidates = useMemo(
    () => filteredCandidates.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredCandidates, safePage]
  );
  const pageStart = filteredCandidates.length ? (safePage - 1) * pageSize + 1 : 0;
  const pageEnd = Math.min(safePage * pageSize, filteredCandidates.length);

  const collect = async () => {
    setCollecting(true);
    setNotice({ tone: "info", title: "正在采集公开信息", message: "候选列表会在任务完成后刷新。单个信源失败不会中断整个任务。" });
    const result = await apiClient.collectCandidates({ column, sourceIds: [], mode: "normal" });
    if (result.ok && result.data) {
      if (result.data.alreadyRunning) {
        setNotice({
          tone: "info",
          title: "采集正在进行",
          message: "后台已有采集任务在运行，可到“运行记录”查看进度。任务完成后再刷新候选列表。"
        });
        setCollecting(false);
        return;
      }
      const failedNames = result.data.failedSources.map((source) => source.name).join("、");
      setNotice({
        tone: result.data.failedSources.length ? "warning" : "success",
        title: "采集完成",
        message: `新增 ${result.data.added} 条，更新 ${result.data.updated} 条。${failedNames ? `失败信源：${failedNames}` : ""}`
      });
      await load();
    } else {
      setNotice({ tone: "danger", title: "采集失败", message: result.error ?? "未知错误" });
    }
    setCollecting(false);
  };

  const toggleCandidate = async (candidate: Candidate) => {
    const result = await apiClient.updateCandidate(candidate.id, { selected: !candidate.selected, status: !candidate.selected ? "selected" : "new" });
    if (result.ok) await load();
    else setNotice({ tone: "danger", title: "更新失败", message: result.error ?? "未知错误" });
  };

  const updateCandidate = async (candidate: Candidate, patch: Partial<Candidate>, success: string) => {
    const result = await apiClient.updateCandidate(candidate.id, patch);
    if (result.ok) {
      setNotice({ tone: "success", title: success, message: candidate.title });
      await load();
      if (selectedCandidate?.id === candidate.id && result.data?.candidate) setSelectedCandidate(result.data.candidate);
    } else {
      setNotice({ tone: "danger", title: "更新失败", message: result.error ?? "未知错误" });
    }
  };

  const selectAll = async () => {
    setBulkLoading("select");
    const ids = pageCandidates.filter((candidate) => candidate.status !== "ignored").map((candidate) => candidate.id);
    const result = await apiClient.bulkUpdateCandidates(ids, { selected: true, status: "selected" });
    if (result.ok) {
      setNotice({ tone: "success", title: "已选择当前页候选", message: `${ids.length} 条素材已加入选择。` });
      await load();
    } else {
      setNotice({ tone: "danger", title: "全选失败", message: result.error ?? "未知错误" });
    }
    setBulkLoading(null);
  };

  const clearSelected = async () => {
    setBulkLoading("clear");
    const ids = selected.map((candidate) => candidate.id);
    const result = await apiClient.bulkUpdateCandidates(ids, { selected: false, status: "new" });
    if (result.ok) {
      setNotice({ tone: "success", title: "已清空选择", message: `${ids.length} 条素材已取消选择。` });
      await load();
    } else {
      setNotice({ tone: "danger", title: "清空失败", message: result.error ?? "未知错误" });
    }
    setBulkLoading(null);
  };

  const generate = async () => {
    setGenerating(true);
    setNotice({ tone: "info", title: `正在生成${title}`, message: "正在检查素材数量、来源链接和待确认内容，完成后会生成桌面 HTML 文件。" });
    const result = await apiClient.generateArticle({
      mode,
      titleHint,
      candidateIds: selected.map((candidate) => candidate.id),
      requirements,
      strictSourceCheck
    });
    if (result.ok && result.data) {
      setNotice({ tone: "success", title: "已生成桌面文件", message: `${result.data.article.title}｜${result.data.article.files.desktopDir}` });
      await load();
    } else {
      setNotice({ tone: "danger", title: "生成失败", message: result.error ?? "未知错误" });
    }
    setGenerating(false);
  };

  const openFolder = async () => {
    setFolderLoading(true);
    const result = await apiClient.openOutputFolder();
    if (result.ok && result.data) setNotice({ tone: "success", title: "已打开桌面文件夹", message: result.data.dir });
    else setNotice({ tone: "danger", title: "打开失败", message: result.error ?? "未知错误" });
    setFolderLoading(false);
  };

  const latestOutput = async () => {
    setLatestLoading(true);
    const result = await apiClient.getLatestOutput();
    if (result.ok && result.data) setNotice({ tone: "success", title: "最新输出", message: `${result.data.article.title}｜${result.data.files.desktopDir}` });
    else setNotice({ tone: "danger", title: "读取失败", message: result.error ?? "未知错误" });
    setLatestLoading(false);
  };

  const openManual = () => {
    setManualForm(buildManualForm(highlight));
    setManualOpen(true);
  };

  const fetchManualUrl = async () => {
    if (!manualForm.url.trim()) {
      setNotice({ tone: "warning", title: "请先填写网址", message: "粘贴公开网页链接后再抓取标题和正文。" });
      return;
    }
    setManualFetchingUrl(true);
    const result = await apiClient.fetchCandidateFromUrl({
      url: manualForm.url,
      sourceName: manualForm.sourceName,
      sourceType: manualForm.sourceType,
      column
    });
    if (result.ok && result.data) {
      const material = result.data.material;
      setManualForm({
        ...manualForm,
        title: String(material.title || manualForm.title),
        url: String(material.url || manualForm.url),
        sourceName: String(material.sourceName || manualForm.sourceName),
        sourceType: (material.sourceType as SourceType) || manualForm.sourceType,
        summary: String(material.summary || manualForm.summary),
        bodyText: String(material.bodyText || manualForm.bodyText)
      });
      setNotice({ tone: "success", title: "网址内容已抓取", message: "已填入标题、摘要和正文摘录，发布前请核对原文。" });
    } else {
      setNotice({ tone: "danger", title: "网址抓取失败", message: result.error ?? "未知错误" });
    }
    setManualFetchingUrl(false);
  };

  const importUrlCandidate = async () => {
    const url = quickUrl.trim();
    if (!url) {
      setNotice({ tone: "warning", title: "请先粘贴网址", message: "把公开网页链接粘贴到输入框后，再抓取并加入本期。" });
      return;
    }
    setQuickImporting(true);
    setNotice({ tone: "info", title: "正在抓取网页", message: "系统正在读取网页标题、摘要和正文摘录，完成后会自动加入本期素材。" });
    const result = await apiClient.createCandidateFromUrl({
      url,
      sourceType: quickSourceType,
      column,
      selected: true
    });
    if (result.ok && result.data) {
      setNotice({ tone: "success", title: "已抓取并加入本期", message: result.data.candidate.title });
      setQuickUrl("");
      setQuery("");
      setReviewFilter("all");
      setStatusFilter("all");
      setMinScore(0);
      setQuickFilter("selected");
      setPage(1);
      const refreshed = await apiClient.listCandidates({ column });
      if (refreshed.ok && refreshed.data) setCandidates(refreshed.data.candidates);
    } else {
      setNotice({
        tone: "danger",
        title: "网址抓取失败",
        message: result.error ?? "该网页可能限制读取。可以点击“手动添加素材”，粘贴标题、摘要和正文摘录。"
      });
    }
    setQuickImporting(false);
  };

  const addManual = async (event: FormEvent) => {
    event.preventDefault();
    setManualSaving(true);
    const isMemberUpdate = highlight === "member" || manualForm.sourceType === "member_company";
    const result = await apiClient.createManualCandidate({
      title: manualForm.title,
      url: manualForm.url || undefined,
      sourceName: manualForm.sourceName,
      sourceType: manualForm.sourceType,
      column,
      summary: manualForm.summary,
      bodyText: manualForm.bodyText,
      isMemberUpdate,
      memberName: manualForm.memberName,
      reviewStatus: isMemberUpdate && manualForm.reviewStatus === "not_required" ? "pending" : manualForm.reviewStatus,
      selected: manualForm.selected,
      autoFetchUrl: manualForm.autoFetchUrl
    });
    if (result.ok) {
      setNotice({ tone: "success", title: "已添加并勾选", message: result.data?.candidate.title ?? "人工素材已添加" });
      setManualOpen(false);
      await load();
    } else {
      setNotice({ tone: "danger", title: "添加失败", message: result.error ?? "未知错误" });
    }
    setManualSaving(false);
  };

  const workflowSteps = [
    {
      title: "采集素材",
      detail: candidates.length ? `${candidates.length} 条候选素材` : "先采集本周信息",
      state: candidates.length ? "done" : "active"
    },
    {
      title: "选择选题",
      detail: selected.length ? `${selected.length} 条已选` : "从候选素材中加入选题",
      state: selected.length ? "done" : candidates.length ? "active" : "idle"
    },
    {
      title: "审核处理",
      detail: selectedNeedsReview.length ? `${selectedNeedsReview.length} 条待处理` : selected.length ? "已完成检查" : "选题后自动检查",
      state: selectedNeedsReview.length ? "active" : selected.length ? "done" : "idle"
    },
    {
      title: mode === "weekly" ? "选择模板" : "生成成稿",
      detail: integrity.canGenerate ? (mode === "weekly" ? "选择模板后进入成稿" : "可以生成 HTML") : "完成前面步骤后生成",
      state: integrity.canGenerate ? "active" : "idle"
    }
  ] as const;

  const selectedTitle = selected.length ? `${selected.length} 条已选素材` : "尚未选择素材";

  return (
    <div className="page-stack workspace-grid-shell">
      <section className="toolbar-row">
        <div>
          <p className="eyebrow">{columnLabel[column]}制作流程</p>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="toolbar-actions">
          <Button loading={collecting} variant="primary" onClick={collect}>{collecting ? "正在采集公开信息" : collectLabel}</Button>
          <Button onClick={openManual}>手动添加素材</Button>
          <Button loading={folderLoading} variant="soft" onClick={openFolder}>{folderLoading ? "正在打开" : "打开桌面文件夹"}</Button>
        </div>
      </section>

      {notice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} /> : null}

      <section className="workflow-steps" aria-label={`${title}制作流程`}>
        {workflowSteps.map((step, index) => (
          <div className={`workflow-step ${step.state}`} key={step.title}>
            <span className="workflow-step-index">{index + 1}</span>
            <div>
              <strong>{step.title}</strong>
              <span>{step.detail}</span>
            </div>
          </div>
        ))}
      </section>

      <section className="url-capture-panel">
        <div className="url-capture-copy">
          <p className="eyebrow">网址抓取</p>
          <h3>粘贴网页链接，直接加入本期素材</h3>
          <p>适合临时看到的新闻、公告、会议通知或会员动态。系统会读取网页正文并保留原始链接。</p>
        </div>
        <form
          className="url-capture-form"
          onSubmit={(event) => {
            event.preventDefault();
            void importUrlCandidate();
          }}
        >
          <input
            value={quickUrl}
            onChange={(event) => setQuickUrl(event.target.value)}
            placeholder="粘贴公开网页 URL，例如 https://..."
            disabled={quickImporting}
          />
          <select value={quickSourceType} disabled={quickImporting} onChange={(event) => setQuickSourceType(event.target.value as SourceType)}>
            {sourceTypes.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
          </select>
          <Button variant="primary" type="submit" loading={quickImporting}>
            {quickImporting ? "正在抓取" : "抓取并加入本期"}
          </Button>
        </form>
      </section>

      <div className="workspace-grid">
        <section className="workspace-main">
          <div className="filter-card candidate-filter">
            <label className="wide-input">
              <span>搜索候选</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="输入标题、来源、标签关键词" />
            </label>
            <label>
              <span>排序</span>
              <select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)}>
                <option value="score_desc">评分从高到低</option>
                <option value="time_desc">最新采集优先</option>
                <option value="selected_first">已选素材优先</option>
                <option value="review_first">待确认优先</option>
              </select>
            </label>
            <label>
              <span>最低评分</span>
              <select value={minScore} onChange={(event) => setMinScore(Number(event.target.value))}>
                <option value={0}>不限</option>
                <option value={60}>60 分以上</option>
                <option value={75}>75 分以上</option>
                <option value={85}>85 分以上</option>
                <option value={90}>90 分以上</option>
              </select>
            </label>
            <label>
              <span>确认状态</span>
              <select value={reviewFilter} onChange={(event) => setReviewFilter(event.target.value as ReviewStatus | "all")}>
                <option value="all">全部</option>
                <option value="not_required">无需处理</option>
                <option value="pending">待确认</option>
                <option value="confirmed">已确认</option>
                <option value="rejected">已驳回</option>
              </select>
            </label>
            <label>
              <span>素材状态</span>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as CandidateStatus | "all")}>
                <option value="all">全部</option>
                <option value="new">未选择</option>
                <option value="selected">已选择</option>
                <option value="needs_review">待处理</option>
                <option value="ignored">已忽略</option>
                <option value="used">已使用</option>
              </select>
            </label>
            <div className="quick-filter-row">
              <span>快捷筛选</span>
              <div>
                <button type="button" className={quickFilter === "all" ? "active" : ""} onClick={() => setQuickFilter("all")}>全部</button>
                <button type="button" className={quickFilter === "high" ? "active" : ""} onClick={() => setQuickFilter("high")}>高分</button>
                <button type="button" className={quickFilter === "selected" ? "active" : ""} onClick={() => setQuickFilter("selected")}>已选</button>
                <button type="button" className={quickFilter === "needs_review" ? "active" : ""} onClick={() => setQuickFilter("needs_review")}>待确认</button>
              </div>
            </div>
          </div>

          <div className="section-bar">
            <div>
              <p className="eyebrow">候选素材</p>
              <h2>{loading ? "正在加载" : `${filteredCandidates.length} 条符合条件`}</h2>
              {!loading && candidates.length !== filteredCandidates.length ? <p className="section-hint">仅保留近 7 天素材。共 {candidates.length} 条候选，当前显示第 {pageStart}-{pageEnd} 条</p> : !loading ? <p className="section-hint">仅保留近 7 天素材。当前显示第 {pageStart}-{pageEnd} 条，每页 {pageSize} 条</p> : null}
            </div>
            <div className="toolbar-actions">
              <Button loading={bulkLoading === "select"} onClick={selectAll}>{bulkLoading === "select" ? "正在更新" : "选择当前页全部素材"}</Button>
              <Button loading={bulkLoading === "clear"} variant="ghost" onClick={clearSelected}>{bulkLoading === "clear" ? "正在清空" : "清空选择"}</Button>
            </div>
          </div>

          {loading ? (
            <div className="candidate-loading-stack">
              <div className="candidate-skeleton" />
              <div className="candidate-skeleton" />
              <div className="candidate-skeleton" />
            </div>
          ) : filteredCandidates.length ? (
            <>
              <PaginationBar
                page={safePage}
                pageCount={pageCount}
                total={filteredCandidates.length}
                pageStart={pageStart}
                pageEnd={pageEnd}
                onPageChange={setPage}
              />
              <div className="candidate-list">
                {pageCandidates.map((candidate) => (
                  <CandidateCard
                    key={candidate.id}
                    candidate={candidate}
                    onOpen={setSelectedCandidate}
                    onToggleSelected={toggleCandidate}
                    onConfirm={(item) => updateCandidate(item, { reviewStatus: "confirmed", status: item.selected ? "selected" : "new" }, "已确认")}
                    onReject={(item) => updateCandidate(item, { reviewStatus: "rejected", selected: false, status: "ignored" }, "已驳回")}
                    onNeedsReview={(item) => updateCandidate(item, { reviewStatus: "pending", status: "needs_review", selected: false }, "已标记待处理")}
                    onIgnore={(item) => updateCandidate(item, { selected: false, status: "ignored" }, "已忽略")}
                  />
                ))}
              </div>
              <PaginationBar
                page={safePage}
                pageCount={pageCount}
                total={filteredCandidates.length}
                pageStart={pageStart}
                pageEnd={pageEnd}
                onPageChange={setPage}
              />
            </>
          ) : (
            <EmptyState title="暂无符合条件的候选素材" description="可降低最低评分、调整状态筛选，或重新采集公开信息。" action={<Button onClick={() => { setMinScore(0); setQuickFilter("all"); setStatusFilter("all"); setReviewFilter("all"); }}>清空筛选</Button>} />
          )}
        </section>

        <aside className="workspace-side">
          <section className="panel-card selected-panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">已选素材区</p>
                <h2>{selectedTitle}</h2>
              </div>
              <StatusBadge value={integrity.canGenerate ? (integrity.hasWarning ? "warning" : "ok") : "failed"} />
            </div>
            {selected.length ? (
              <div className="selected-list">
                {selected.map((candidate) => (
                  <button className="selected-item" key={candidate.id} onClick={() => setSelectedCandidate(candidate)}>
                    <strong>{candidate.title}</strong>
                    <span>{candidate.sourceName}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="muted">从左侧候选区勾选素材后，会在这里进行生成前检查。</p>
            )}
          </section>

          <IntegrityPanel candidates={selected} minCount={minCount} />

          <section className="panel-card generation-card">
            <p className="eyebrow">生成设置</p>
            <h2>{titleHint}</h2>
            <p>{requirements}</p>
            <div className="compact-dl slim">
              <div><dt>来源链接检查</dt><dd>{strictSourceCheck ? "开启" : "关闭"}</dd></div>
              <div><dt>素材数量</dt><dd>至少 {minCount} 条</dd></div>
              <div><dt>输出文件</dt><dd>桌面 HTML / 公众号源码</dd></div>
            </div>
            <div className="stack-actions">
              {selectedNeedsReview.length ? (
                <Button variant="soft" onClick={() => { window.location.hash = "/review"; }}>
                  去审核处理（{selectedNeedsReview.length} 条）
                </Button>
              ) : null}
              <Button variant="primary" disabled={!selected.length} onClick={() => { window.location.hash = mode === "weekly" ? "/weekly-template" : "/weekly-draft"; }}>
                {mode === "weekly" ? "选择模板并成稿" : "进入周报成稿"}
              </Button>
              {mode !== "weekly" ? (
                <Button variant="primary" loading={generating} disabled={!integrity.canGenerate} onClick={generate}>{generating ? `正在生成${title}` : generateLabel}</Button>
              ) : null}
              <Button loading={latestLoading} onClick={latestOutput}>{latestLoading ? "正在读取" : "查看最新输出"}</Button>
            </div>
          </section>
        </aside>
      </div>

      <Drawer
        open={Boolean(selectedCandidate)}
        onClose={() => setSelectedCandidate(null)}
        title={selectedCandidate?.title ?? "素材详情"}
        subtitle={selectedCandidate?.sourceName}
      >
        {selectedCandidate ? (
          <div className="detail-stack">
            <div className="tag-row">
              <StatusBadge value={selectedCandidate.status} />
              <StatusBadge value={selectedCandidate.reviewStatus} />
              {selectedCandidate.fetchStatus ? <StatusBadge value={selectedCandidate.fetchStatus} /> : null}
            </div>
            <dl className="compact-dl">
              <div><dt>栏目</dt><dd>{columnLabel[selectedCandidate.column]}</dd></div>
              <div><dt>来源</dt><dd>{selectedCandidate.sourceName}</dd></div>
              <div><dt>发布时间</dt><dd>{formatFullDateTime(selectedCandidate.publishedAt)}</dd></div>
              <div><dt>采集时间</dt><dd>{formatFullDateTime(selectedCandidate.collectedAt)}</dd></div>
              <div><dt>评分</dt><dd>{selectedCandidate.score}</dd></div>
              <div><dt>会员单位</dt><dd>{selectedCandidate.memberName || "—"}</dd></div>
            </dl>
            <section>
              <h3>摘要</h3>
              <p>{selectedCandidate.summary}</p>
            </section>
            <section>
              <h3>正文摘录</h3>
              <p>{selectedCandidate.bodyText || "暂无正文摘录。"}</p>
            </section>
            <section>
              <h3>来源链接</h3>
              {selectedCandidate.url ? <a href={selectedCandidate.url} target="_blank" rel="noreferrer">{selectedCandidate.url}</a> : <p className="missing-link">缺少来源链接，政策/标准/项目类不能直接生成。</p>}
            </section>
            <section>
              <h3>核对提示</h3>
              <div className="tag-row">
                {selectedCandidate.riskFlags.length ? selectedCandidate.riskFlags.map((flag) => <span className="risk-tag" key={flag}>{flag}</span>) : <span className="tag">无</span>}
              </div>
            </section>
            <div className="drawer-actions">
              <Button variant={selectedCandidate.selected ? "secondary" : "primary"} onClick={() => toggleCandidate(selectedCandidate)}>{selectedCandidate.selected ? "取消选择" : "加入选择"}</Button>
              <Button onClick={() => updateCandidate(selectedCandidate, { reviewStatus: "confirmed" }, "已确认")}>标记已确认</Button>
              <Button variant="danger" onClick={() => updateCandidate(selectedCandidate, { reviewStatus: "rejected", selected: false, status: "ignored" }, "已驳回")}>驳回</Button>
            </div>
          </div>
        ) : null}
      </Drawer>

      <Modal open={manualOpen} onClose={() => setManualOpen(false)} title="手动添加素材" description="用于人工粘贴公开信息、微信链接或报告摘要。">
        <form className="form-grid" onSubmit={addManual}>
          <label className="form-field span-2"><span>标题</span><input required value={manualForm.title} onChange={(event) => setManualForm({ ...manualForm, title: event.target.value })} placeholder="请输入素材标题" /></label>
          <label className="form-field span-2"><span>来源链接</span><input value={manualForm.url} onChange={(event) => setManualForm({ ...manualForm, url: event.target.value })} placeholder="https://...（政策/标准/项目必须填写）" /></label>
          <div className="url-fetch-row span-2">
            <Button type="button" loading={manualFetchingUrl} onClick={fetchManualUrl}>{manualFetchingUrl ? "正在抓取网页" : "抓取网址内容"}</Button>
            <label className="switch-line compact"><input type="checkbox" checked={manualForm.autoFetchUrl} onChange={(event) => setManualForm({ ...manualForm, autoFetchUrl: event.target.checked })} /><span>添加时自动抓取</span></label>
          </div>
          <label className="form-field"><span>来源名称</span><input required value={manualForm.sourceName} onChange={(event) => setManualForm({ ...manualForm, sourceName: event.target.value })} /></label>
          <label className="form-field"><span>来源类型</span><select value={manualForm.sourceType} onChange={(event) => setManualForm({ ...manualForm, sourceType: event.target.value as SourceType })}>{sourceTypes.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
          <label className="form-field"><span>会员单位</span><input value={manualForm.memberName} onChange={(event) => setManualForm({ ...manualForm, memberName: event.target.value })} placeholder="会员动态时填写" /></label>
          <label className="form-field"><span>确认状态</span><select value={manualForm.reviewStatus} onChange={(event) => setManualForm({ ...manualForm, reviewStatus: event.target.value as ReviewStatus })}><option value="not_required">无需处理</option><option value="pending">待确认</option><option value="confirmed">已确认</option><option value="rejected">已驳回</option></select></label>
          <label className="form-field span-2"><span>摘要</span><textarea value={manualForm.summary} onChange={(event) => setManualForm({ ...manualForm, summary: event.target.value })} rows={3} placeholder="用于生成文章的简要摘要" /></label>
          <label className="form-field span-2"><span>正文摘录</span><textarea value={manualForm.bodyText} onChange={(event) => setManualForm({ ...manualForm, bodyText: event.target.value })} rows={4} placeholder="人工粘贴正文或关键摘录" /></label>
          <label className="switch-line span-2"><input type="checkbox" checked={manualForm.selected} onChange={(event) => setManualForm({ ...manualForm, selected: event.target.checked })} /><span>添加后立即勾选</span></label>
          <div className="modal-actions span-2">
            <Button variant="ghost" type="button" onClick={() => setManualOpen(false)}>取消</Button>
            <Button variant="primary" loading={manualSaving} type="submit">{manualSaving ? "正在添加" : "添加素材"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function PaginationBar({
  page,
  pageCount,
  total,
  pageStart,
  pageEnd,
  onPageChange
}: {
  page: number;
  pageCount: number;
  total: number;
  pageStart: number;
  pageEnd: number;
  onPageChange: (page: number) => void;
}) {
  const pages = paginationPages(page, pageCount);
  return (
    <div className="pagination-bar">
      <span>第 {pageStart}-{pageEnd} 条 / 共 {total} 条</span>
      <div>
        <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>上一页</button>
        {pages.map((item, index) => item === "..." ? (
          <span className="pagination-ellipsis" key={`${item}-${index}`}>...</span>
        ) : (
          <button
            type="button"
            key={item}
            className={item === page ? "active" : ""}
            onClick={() => onPageChange(item)}
          >
            {item}
          </button>
        ))}
        <button type="button" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>下一页</button>
      </div>
    </div>
  );
}

function paginationPages(page: number, pageCount: number): Array<number | "..."> {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index + 1);
  const pages = new Set<number>([1, pageCount, page - 1, page, page + 1]);
  if (page <= 3) {
    pages.add(2);
    pages.add(3);
    pages.add(4);
  }
  if (page >= pageCount - 2) {
    pages.add(pageCount - 1);
    pages.add(pageCount - 2);
    pages.add(pageCount - 3);
  }
  const sorted = [...pages].filter((item) => item >= 1 && item <= pageCount).sort((a, b) => a - b);
  const output: Array<number | "..."> = [];
  for (const item of sorted) {
    const previous = output[output.length - 1];
    if (typeof previous === "number" && item - previous > 1) output.push("...");
    output.push(item);
  }
  return output;
}
