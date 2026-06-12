import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, FilePenLine, RefreshCw } from "lucide-react";
import { apiClient } from "../api/client";
import type { Candidate } from "../api/types";
import { Button } from "../components/Button";
import { DraftComposer } from "../components/DraftComposer";
import { Notice } from "../components/Notice";

type NoticePayload = {
  tone: "success" | "warning" | "danger" | "info";
  title: string;
  message: string;
};

const minCount = 3;

export function WeeklyDraft() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<NoticePayload | null>(null);

  const load = async () => {
    setLoading(true);
    const result = await apiClient.listCandidates({ column: "weekly" });
    if (result.ok && result.data) {
      setCandidates(result.data.candidates);
    } else {
      setNotice({ tone: "danger", title: "加载失败", message: result.error ?? "无法读取已选素材。" });
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const selected = useMemo(() => candidates.filter((candidate) => candidate.selected), [candidates]);
  const needsReview = useMemo(
    () =>
      selected.filter(
        (candidate) =>
          candidate.reviewStatus === "pending" ||
          candidate.status === "needs_review" ||
          (candidate.requiresManualReview && candidate.reviewStatus !== "confirmed")
      ),
    [selected]
  );
  const missingLinks = useMemo(() => selected.filter((candidate) => !candidate.url), [selected]);
  const canStart = selected.length >= minCount;

  const readinessTitle = (() => {
    if (!canStart) return "素材数量不足";
    if (needsReview.length) return "有素材待确认";
    if (missingLinks.length) return "有素材缺少链接";
    return "可以开始成稿";
  })();

  const readinessMessage = (() => {
    if (!canStart) return `当前已选 ${selected.length} 条，至少需要 ${minCount} 条后再生成骨架。`;
    if (needsReview.length) return `有 ${needsReview.length} 条素材需要先到“审核处理”确认。`;
    if (missingLinks.length) return `有 ${missingLinks.length} 条素材缺少来源链接，生成前建议补齐。`;
    return "已选素材满足生成条件，可以生成文章骨架并逐段编辑。";
  })();

  return (
    <div className="page-stack weekly-draft-page">
      {notice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} /> : null}

      <section className="toolbar-row weekly-draft-hero">
        <div>
          <p className="eyebrow">行业周报</p>
          <h2>周报成稿</h2>
          <p>先生成文章骨架，再逐段完善导语、本周重点和各栏目内容。编辑完成后导出 HTML 文件。</p>
        </div>
        <div className="toolbar-actions">
          <Button variant="soft" onClick={() => { window.location.hash = "/weekly"; }}>返回选题</Button>
          <Button variant="soft" onClick={() => { window.location.hash = "/weekly-template"; }}>更换模板</Button>
          <Button variant="soft" onClick={() => { window.location.hash = "/review"; }}>审核处理</Button>
          <Button icon={<RefreshCw size={15} />} loading={loading} onClick={load}>{loading ? "正在刷新" : "刷新素材"}</Button>
        </div>
      </section>

      <section className="weekly-draft-summary">
        <div className="weekly-draft-metric">
          <span>已选素材</span>
          <strong>{selected.length}</strong>
          <small>建议 8-20 条重点素材</small>
        </div>
        <div className="weekly-draft-metric">
          <span>待确认</span>
          <strong>{needsReview.length}</strong>
          <small>确认后再生成更稳妥</small>
        </div>
        <div className="weekly-draft-metric">
          <span>缺少链接</span>
          <strong>{missingLinks.length}</strong>
          <small>政策、项目类建议保留原文链接</small>
        </div>
      </section>

      <section className={`panel-card weekly-draft-check ${canStart && !needsReview.length ? "ready" : "attention"}`}>
        <div className="weekly-draft-check-icon">
          {canStart && !needsReview.length ? <CheckCircle2 size={20} /> : <AlertTriangle size={20} />}
        </div>
        <div>
          <h2>{readinessTitle}</h2>
          <p>{readinessMessage}</p>
        </div>
        {needsReview.length ? (
          <Button variant="primary" icon={<ClipboardCheck size={15} />} onClick={() => { window.location.hash = "/review"; }}>
            去确认素材
          </Button>
        ) : (
          <Button variant="soft" icon={<FilePenLine size={15} />} onClick={() => setNotice({ tone: "info", title: "操作提示", message: "在下方点击“生成文章骨架”，再逐段生成或编辑内容。" })}>
            查看提示
          </Button>
        )}
      </section>

      <section className="panel-card weekly-draft-editor-card">
        <DraftComposer
          column="weekly"
          mode="weekly"
          titleHint="风能装备行业周报"
          requirements="重点覆盖政策标准、会员动态、产业链项目和技术报告。"
          strictSourceCheck
          selected={selected}
          minCount={minCount}
          onNotice={setNotice}
          onGenerated={load}
        />
      </section>
    </div>
  );
}
