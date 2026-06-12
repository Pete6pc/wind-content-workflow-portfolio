import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Copy, Database, FileSpreadsheet, FileText, FolderOpen, RefreshCw, RotateCcw, Wrench } from "lucide-react";
import { apiClient } from "../api/client";
import type { Article, Candidate, ExportMaterial, MaterialExportFormat } from "../api/types";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Notice } from "../components/Notice";
import { StatusBadge } from "../components/StatusBadge";
import { formatFullDateTime } from "../utils/format";

type QaCheck = Article["qa"]["checks"][number];
type DisplayQaCheck = QaCheck & { fixed?: boolean };

export function Outputs() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [openFolderLoading, setOpenFolderLoading] = useState(false);
  const [latestLoading, setLatestLoading] = useState(false);
  const [copying, setCopying] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [fixing, setFixing] = useState<string | null>(null);
  const [exportMode, setExportMode] = useState<"days" | "custom">("days");
  const [exportDays, setExportDays] = useState(30);
  const [exportStart, setExportStart] = useState("");
  const [exportEnd, setExportEnd] = useState("");
  const [exportFormat, setExportFormat] = useState<MaterialExportFormat>("markdown");
  const [exportPreview, setExportPreview] = useState<ExportMaterial[]>([]);
  const [previewingExport, setPreviewingExport] = useState(false);
  const [exportingMaterials, setExportingMaterials] = useState(false);
  const [qaOverrides, setQaOverrides] = useState<Record<string, DisplayQaCheck[]>>({});
  const [notice, setNotice] = useState<{ tone: "success" | "danger" | "warning" | "info"; title: string; message: string } | null>(null);
  const sourceTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const load = async () => {
    setLoading(true);
    const [articleResult, candidateResult] = await Promise.all([apiClient.listArticles(), apiClient.listCandidates()]);
    if (articleResult.ok && articleResult.data) {
      setArticles(articleResult.data.articles);
      if (!selectedId && articleResult.data.articles.length) setSelectedId(articleResult.data.articles[0].id);
    }
    if (candidateResult.ok && candidateResult.data) setCandidates(candidateResult.data.candidates);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const exportQuery = () => exportMode === "custom"
    ? { startDate: exportStart, endDate: exportEnd, limit: 100 }
    : { days: exportDays, limit: 100 };

  const previewMaterialExport = async () => {
    setPreviewingExport(true);
    const result = await apiClient.previewMaterialExport(exportQuery());
    if (result.ok && result.data) {
      setExportPreview(result.data.materials);
      setNotice({ tone: "success", title: "已生成预览", message: `当前范围内共 ${result.data.count} 条已选素材。` });
    } else {
      setNotice({ tone: "danger", title: "预览失败", message: result.error ?? "无法读取已选素材" });
    }
    setPreviewingExport(false);
  };

  const exportMaterials = async (format: MaterialExportFormat) => {
    setExportFormat(format);
    setExportingMaterials(true);
    const result = await apiClient.exportMaterials({ ...exportQuery(), format });
    if (result.ok && result.data) {
      setExportPreview(result.data.materials);
      setNotice({ tone: "success", title: "已导出素材", message: `${result.data.count} 条素材已导出到：${result.data.filePath}` });
    } else {
      setNotice({ tone: "danger", title: "导出失败", message: result.error ?? "无法导出素材" });
    }
    setExportingMaterials(false);
  };

  const selected = useMemo(() => articles.find((article) => article.id === selectedId) ?? articles[0], [articles, selectedId]);
  const displayedQaChecks = useMemo<DisplayQaCheck[]>(() => {
    if (!selected) return [];
    return qaOverrides[selected.id] ?? selected.qa.checks;
  }, [selected, qaOverrides]);
  const sourceCandidates = useMemo(() => {
    if (!selected) return [];
    return selected.candidateIds.map((id) => candidates.find((candidate) => candidate.id === id)).filter(Boolean) as Candidate[];
  }, [selected, candidates]);
  const articleOutputPath = selected
    ? selected.files.articleHtml ?? selected.files.desktopFiles?.articleHtml ?? selected.files.previewHtml ?? selected.files.sourceHtml ?? ""
    : "";
  const outputFileName = articleOutputPath ? articleOutputPath.split(/[\\/]/).pop() : "暂无文件";
  const issueCount = displayedQaChecks.filter((check) => check.level !== "info" && !check.fixed).length;

  const openFolder = async () => {
    setOpenFolderLoading(true);
    const result = await apiClient.openOutputFolder();
    if (result.ok && result.data) setNotice({ tone: "success", title: "已打开桌面文件夹", message: result.data.dir });
    else setNotice({ tone: "danger", title: "打开失败", message: result.error ?? "未知错误" });
    setOpenFolderLoading(false);
  };

  const latest = async () => {
    setLatestLoading(true);
    const result = await apiClient.getLatestOutput();
    if (result.ok && result.data) {
      const latestArticle = result.data.article;
      setArticles((current) => [latestArticle, ...current.filter((article) => article.id !== latestArticle.id)]);
      setSelectedId(latestArticle.id);
      setNotice({ tone: "success", title: "已切换到最新输出", message: latestArticle.title });
      await load();
    } else {
      setNotice({ tone: "danger", title: "读取失败", message: result.error ?? "未知错误" });
    }
    setLatestLoading(false);
  };

  const copySource = async () => {
    if (!selected) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(selected.sourceHtml || selected.html);
      setNotice({ tone: "success", title: "已复制公众号源码", message: "可粘贴到微信公众号编辑器源码区域。" });
    } catch {
      sourceTextareaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      sourceTextareaRef.current?.focus();
      sourceTextareaRef.current?.select();
      setNotice({ tone: "warning", title: "浏览器限制复制", message: "源码区域已自动选中，请按 Ctrl+C 复制。" });
    }
    setCopying(false);
  };

  const regenerate = async () => {
    if (!selected) return;
    setRegenerating(true);
    const result = await apiClient.generateArticle({
      mode: selected.mode,
      titleHint: selected.title,
      candidateIds: selected.candidateIds,
      requirements: "根据原文章来源重新生成，保留来源链接、审核清单和源码输出。",
      strictSourceCheck: true
    });
    if (result.ok && result.data) {
      setNotice({ tone: "success", title: "已重新生成", message: result.data.article.title });
      await load();
      setSelectedId(result.data.article.id);
    } else {
      setNotice({ tone: "danger", title: "重新生成失败", message: result.error ?? "未知错误" });
    }
    setRegenerating(false);
  };

  const applyFixedArticle = (article: Article) => {
    setArticles((current) => current.map((item) => (item.id === article.id ? article : item)));
    setSelectedId(article.id);
  };

  const checkKey = (check: QaCheck) => `${check.level}::${check.title}::${check.detail}`;

  const buildChecksAfterFix = (article: Article, currentChecks: DisplayQaCheck[], targetCheck?: QaCheck) => {
    const returnedChecks = article.qa.checks ?? [];
    const returnedKeys = new Set(returnedChecks.map(checkKey));
    const targetKey = targetCheck ? checkKey(targetCheck) : "";
    const resolvedChecks = currentChecks
      .filter((check) => check.level !== "info")
      .filter((check) => !targetCheck || checkKey(check) === targetKey)
      .filter((check) => !returnedKeys.has(checkKey(check)))
      .map((check) => ({ ...check, fixed: true }));
    return [...resolvedChecks, ...returnedChecks];
  };

  const fixSelectedArticle = async (reason = "自动修复成稿问题", targetCheck?: QaCheck) => {
    if (!selected) return;
    const beforeFixChecks = displayedQaChecks;
    setFixing(reason);
    const result = await apiClient.fixArticle(selected.id, reason);
    if (result.ok && result.data) {
      applyFixedArticle(result.data.article);
      const nextChecks = buildChecksAfterFix(result.data.article, beforeFixChecks, targetCheck);
      setQaOverrides((current) => ({ ...current, [result.data.article.id]: nextChecks }));
      const remaining = nextChecks.filter((check) => check.level !== "info" && !check.fixed).length;
      setNotice({
        tone: remaining ? "warning" : "success",
        title: remaining ? "已尝试修复，请继续核对" : "已修复成稿",
        message: remaining ? `仍有 ${remaining} 项需要处理。` : (result.data.message || "问题已清理，HTML 文件已更新。")
      });
    } else {
      setNotice({ tone: "danger", title: "修复失败", message: result.error ?? "未知错误" });
    }
    setFixing(null);
  };

  const handleQaAction = async (check: Article["qa"]["checks"][number]) => {
    const text = `${check.title} ${check.detail}`;
    if (/来源|链接/.test(text)) {
      document.querySelector(".source-list-mini")?.scrollIntoView({ behavior: "smooth", block: "start" });
      setNotice({ tone: "info", title: "请核对素材来源", message: "右侧素材来源区可打开原始链接；缺少链接的素材需要回到对应栏目重新补充。" });
      return;
    }
    if (/会员|审核|确认/.test(text)) {
      window.location.hash = "/review";
      return;
    }
    if (/正文偏短|内容不足/.test(text)) {
      await regenerate();
      return;
    }
    await fixSelectedArticle(check.title, check);
  };

  const qaActionLabel = (check: QaCheck) => {
    const text = `${check.title} ${check.detail}`;
    if (/来源|链接/.test(text)) return "查看来源";
    if (/会员|审核|确认/.test(text)) return "去处理";
    if (/正文偏短|内容不足/.test(text)) return "重新生成";
    return "自动修复";
  };

  return (
    <div className="page-stack outputs-page">
      <section className="toolbar-row outputs-toolbar">
        <div>
          <p className="eyebrow">成稿文件</p>
          <h2>成稿文件</h2>
          <p>查看已生成的 HTML 成稿，复制公众号源码，或打开桌面输出文件夹。</p>
        </div>
        <div className="toolbar-actions">
          <Button icon={<RefreshCw size={15} />} loading={latestLoading} onClick={latest}>{latestLoading ? "正在读取" : "查看最新"}</Button>
          <Button icon={<Copy size={15} />} loading={copying} variant="primary" disabled={!selected} onClick={copySource}>{copying ? "正在复制" : "复制公众号源码"}</Button>
          <Button icon={<FolderOpen size={15} />} loading={openFolderLoading} variant="soft" onClick={openFolder}>{openFolderLoading ? "正在打开" : "打开桌面文件夹"}</Button>
          <Button icon={<RotateCcw size={15} />} loading={regenerating} disabled={!selected} onClick={regenerate}>{regenerating ? "正在重新生成" : "重新生成"}</Button>
        </div>
      </section>

      {notice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} /> : null}

      {loading ? (
        <div className="hero-skeleton" />
      ) : selected ? (
        <div className="outputs-grid">
          <aside className="article-list-panel panel-card no-padding">
            <div className="list-panel-header">
              <p className="eyebrow">历史成稿</p>
              <h2>{articles.length} 篇</h2>
            </div>
            <div className="article-list">
              {articles.map((article) => (
                <button key={article.id} className={`article-list-item ${selected.id === article.id ? "active" : ""}`} onClick={() => setSelectedId(article.id)}>
                  <strong>{article.title}</strong>
                  <span>{article.summary}</span>
                  <small>{formatFullDateTime(article.createdAt)}</small>
                </button>
              ))}
            </div>
          </aside>

          <main className="output-main-stack">
            <section className="panel-card output-current-card">
              <div className="output-current-copy">
                <p className="eyebrow">当前成稿</p>
                <h2>{selected.title}</h2>
                <p>{selected.summary}</p>
              </div>
              <div className="output-current-status">
                <StatusBadge value={issueCount ? "warning" : "ok"} />
                <span>{formatFullDateTime(selected.createdAt)}</span>
              </div>
            </section>

            <section className="output-meta-grid">
              <div className="output-meta-card">
                <FileText size={18} />
                <span>HTML 文件</span>
                <strong>{outputFileName}</strong>
              </div>
              <div className="output-meta-card">
                <FolderOpen size={18} />
                <span>输出目录</span>
                <strong>{selected.files.desktopDir}</strong>
              </div>
              <div className="output-meta-card">
                <span>素材数量</span>
                <strong>{selected.candidateIds.length} 条</strong>
              </div>
              <div className={`output-meta-card ${issueCount ? "attention" : ""}`}>
                <span>检查结果</span>
                <strong>{issueCount ? `${issueCount} 项需核对` : "可复制使用"}</strong>
                {issueCount ? (
                  <Button size="sm" icon={<Wrench size={14} />} loading={fixing === "自动修复成稿问题"} onClick={() => fixSelectedArticle()}>
                    自动修复
                  </Button>
                ) : null}
              </div>
            </section>

            <section className="panel-card material-export-card">
              <div className="panel-title-row">
                <div>
                  <p className="eyebrow">素材导出</p>
                  <h2>导出已选素材</h2>
                  <p>按时间范围导出标题、一句话摘要和原网址，最多预览 100 条。</p>
                </div>
                <Button icon={<CalendarDays size={15} />} loading={previewingExport} onClick={previewMaterialExport}>{previewingExport ? "正在预览" : "预览素材"}</Button>
              </div>
              <div className="material-export-controls">
                <div className="segmented-control">
                  <button className={exportMode === "days" ? "active" : ""} onClick={() => setExportMode("days")}>近 N 天</button>
                  <button className={exportMode === "custom" ? "active" : ""} onClick={() => setExportMode("custom")}>自定义时间</button>
                </div>
                {exportMode === "days" ? (
                  <label className="form-field compact-input"><span>导出最近天数</span><input type="number" min="1" max="365" value={exportDays} onChange={(event) => setExportDays(Number(event.target.value || 30))} /></label>
                ) : (
                  <div className="date-range-fields">
                    <label className="form-field"><span>开始日期</span><input type="date" value={exportStart} onChange={(event) => setExportStart(event.target.value)} /></label>
                    <label className="form-field"><span>结束日期</span><input type="date" value={exportEnd} onChange={(event) => setExportEnd(event.target.value)} /></label>
                  </div>
                )}
                <div className="export-format-actions">
                  <Button icon={<FileText size={15} />} loading={exportingMaterials && exportFormat === "markdown"} onClick={() => exportMaterials("markdown")}>导出 Markdown</Button>
                  <Button icon={<FileSpreadsheet size={15} />} loading={exportingMaterials && exportFormat === "excel"} onClick={() => exportMaterials("excel")}>导出 Excel</Button>
                  <Button icon={<Database size={15} />} loading={exportingMaterials && exportFormat === "database"} onClick={() => exportMaterials("database")}>导出数据库</Button>
                </div>
              </div>
              <div className="material-export-preview">
                {exportPreview.length ? (
                  exportPreview.map((item) => (
                    <div className="material-export-row" key={item.id}>
                      <span>{item.index}</span>
                      <strong>{item.title}</strong>
                      <p>{item.summary}</p>
                      {item.url ? <a href={item.url} target="_blank" rel="noreferrer">{item.url}</a> : <em>无原网址</em>}
                    </div>
                  ))
                ) : (
                  <div className="material-export-empty">点击“预览素材”查看当前范围内的已选素材。</div>
                )}
              </div>
            </section>

            <section className="output-preview panel-card">
              <div className="panel-title-row">
                <div>
                  <p className="eyebrow">正文预览</p>
                  <h2>公众号阅读效果</h2>
                </div>
                <Button icon={<Copy size={15} />} loading={copying} variant="primary" onClick={copySource}>{copying ? "正在复制" : "复制源码"}</Button>
              </div>
              <iframe className="preview-frame" title="成稿预览" sandbox="" srcDoc={selected.html} />
            </section>

            <section className="output-support-grid">
              <div className="panel-card">
                <div className="qa-panel-header">
                <p className="eyebrow">成稿检查</p>
                  {issueCount ? (
                    <Button size="sm" icon={<Wrench size={14} />} loading={fixing === "自动修复成稿问题"} onClick={() => fixSelectedArticle()}>
                      自动修复全部
                    </Button>
                  ) : null}
                </div>
                <div className="qa-list">
                  {displayedQaChecks.length ? displayedQaChecks.map((check) => (
                    <div className={`qa-item ${check.fixed ? "qa-fixed" : `qa-${check.level}`}`} key={checkKey(check)}>
                      <div className="qa-item-main">
                        <strong>
                          {check.title}
                          {check.fixed ? <span className="qa-fixed-badge">已修复</span> : null}
                        </strong>
                        <p>{check.detail}</p>
                      </div>
                      {check.level !== "info" && !check.fixed ? (
                        <Button size="sm" variant={check.level === "error" ? "primary" : "secondary"} loading={fixing === check.title} onClick={() => handleQaAction(check)}>
                          {qaActionLabel(check)}
                        </Button>
                      ) : null}
                    </div>
                  )) : (
                    <div className="qa-item qa-fixed">
                      <div className="qa-item-main">
                        <strong>已通过检查<span className="qa-fixed-badge">可使用</span></strong>
                        <p>当前成稿没有需要处理的检查项。</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="panel-card">
                <p className="eyebrow">素材来源</p>
                <div className="source-list-mini">
                  {sourceCandidates.map((candidate) => (
                    <div key={candidate.id}>
                      <strong>{candidate.title}</strong>
                      <span>{candidate.sourceName}</span>
                      {candidate.url ? <a href={candidate.url} target="_blank" rel="noreferrer">来源链接</a> : <span className="missing-link">缺少来源链接</span>}
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section className="source-code-panel panel-card">
              <div className="panel-title-row">
                <div>
                  <p className="eyebrow">公众号源码</p>
                  <h2>可复制 HTML</h2>
                </div>
                <Button icon={<Copy size={15} />} loading={copying} onClick={copySource}>{copying ? "正在复制" : "复制源码"}</Button>
              </div>
              <textarea ref={sourceTextareaRef} readOnly value={selected.sourceHtml || selected.html} />
            </section>
          </main>
        </div>
      ) : (
        <EmptyState title="还没有已生成文章" description="到行业周报或栏目页面选择素材后生成文章。" />
      )}
    </div>
  );
}
