import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle2, FileText } from "lucide-react";
import { apiClient } from "../api/client";
import type { Candidate } from "../api/types";
import { Button } from "../components/Button";
import { Drawer } from "../components/Drawer";
import { EmptyState } from "../components/EmptyState";
import { Notice } from "../components/Notice";
import { columnLabel, formatFullDateTime } from "../utils/format";

function needsReview(candidate: Candidate) {
  return candidate.reviewStatus === "pending" ||
    candidate.status === "needs_review" ||
    (candidate.requiresManualReview && candidate.reviewStatus !== "confirmed");
}

function reviewReason(candidate: Candidate) {
  if (candidate.isMemberUpdate) return "会员单位动态需要人工确认";
  if (candidate.sourceType === "tender_project" || candidate.column === "projects") return "项目或招投标信息需要核对主体、金额和公告来源";
  if (candidate.sourceType === "standard_certification" || candidate.column === "policy_standard") return "政策、标准或认证信息需要核对来源";
  if (candidate.riskFlags.length) return "存在发布前提示，需要核对表述";
  return "该素材被标记为需要人工确认";
}

function missingRequiredLink(candidate: Candidate) {
  return !candidate.url && (
    candidate.column === "policy_standard" ||
    candidate.column === "projects" ||
    candidate.sourceType === "government" ||
    candidate.sourceType === "standard_certification" ||
    candidate.sourceType === "tender_project"
  );
}

export function ReviewCenter() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<"selected" | "all">("selected");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "warning" | "danger"; title: string; message: string } | null>(null);

  const load = async () => {
    setLoading(true);
    const result = await apiClient.listCandidates();
    if (result.ok && result.data) setCandidates(result.data.candidates);
    else setNotice({ tone: "danger", title: "加载失败", message: result.error ?? "未知错误" });
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const reviewItems = useMemo(() => {
    const rows = candidates.filter((candidate) => needsReview(candidate));
    const scoped = scope === "selected" ? rows.filter((candidate) => candidate.selected) : rows;
    return scoped.sort((a, b) => Number(b.selected) - Number(a.selected) || b.score - a.score);
  }, [candidates, scope]);

  const selectedPendingCount = useMemo(
    () => candidates.filter((candidate) => candidate.selected && needsReview(candidate)).length,
    [candidates]
  );
  const selectedCount = useMemo(
    () => candidates.filter((candidate) => candidate.selected).length,
    [candidates]
  );
  const allPendingCount = useMemo(
    () => candidates.filter((candidate) => needsReview(candidate)).length,
    [candidates]
  );

  const confirm = async (candidate: Candidate) => {
    if (missingRequiredLink(candidate)) {
      setNotice({ tone: "warning", title: "还不能确认", message: "这条素材缺少来源链接。请返回栏目页面手动添加带来源链接的素材，或驳回不用。" });
      return;
    }
    setSavingId(candidate.id);
    const result = await apiClient.updateCandidate(candidate.id, {
      reviewStatus: "confirmed",
      status: candidate.selected ? "selected" : "new"
    });
    if (result.ok) {
      setNotice({ tone: "success", title: "已确认", message: candidate.title });
      await load();
    } else {
      setNotice({ tone: "danger", title: "确认失败", message: result.error ?? "未知错误" });
    }
    setSavingId(null);
  };

  const reject = async (candidate: Candidate) => {
    setSavingId(candidate.id);
    const result = await apiClient.updateCandidate(candidate.id, {
      reviewStatus: "rejected",
      selected: false,
      status: "ignored"
    });
    if (result.ok) {
      setNotice({ tone: "success", title: "已驳回", message: candidate.title });
      await load();
    } else {
      setNotice({ tone: "danger", title: "驳回失败", message: result.error ?? "未知错误" });
    }
    setSavingId(null);
  };

  return (
    <div className="page-stack review-page">
      <section className="toolbar-row">
        <div>
          <p className="eyebrow">待办处理</p>
          <h2>审核处理</h2>
          <p>这里集中处理已选素材中的待审核内容。处理完成后，回到行业周报生成成稿。</p>
        </div>
        <div className="toolbar-actions">
          <Button icon={<ArrowLeft size={17} />} onClick={() => { window.location.hash = "/weekly"; }}>返回行业周报</Button>
          <Button variant="primary" icon={<FileText size={17} />} onClick={() => { window.location.hash = "/outputs"; }}>查看成稿文件</Button>
        </div>
      </section>

      {notice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} /> : null}

      <section className={`review-next-card ${selectedCount === 0 || selectedPendingCount ? "pending" : "ready"}`}>
        <div>
          <span className="review-next-icon"><CheckCircle2 size={20} /></span>
          <div>
            <strong>{selectedCount === 0 ? "尚未选择周报素材" : selectedPendingCount ? "行业周报还有素材需要确认" : "行业周报已选素材确认完成"}</strong>
            <p>{selectedCount === 0 ? "请先返回行业周报选择素材，再到这里处理需要确认的内容。" : selectedPendingCount ? `当前已选素材中还有 ${selectedPendingCount} 条待处理。` : "可以返回行业周报页面继续生成 HTML 成稿。"}</p>
          </div>
        </div>
        <Button variant={selectedCount === 0 || selectedPendingCount ? "secondary" : "primary"} onClick={() => { window.location.hash = "/weekly"; }}>
          {selectedCount === 0 ? "返回周报选择素材" : selectedPendingCount ? "返回周报查看选题" : "返回行业周报生成成稿"}
        </Button>
      </section>

      <section className="review-summary-grid">
        <button className={scope === "selected" ? "active" : ""} onClick={() => setScope("selected")}>
          <strong>{selectedPendingCount}</strong>
          <span>当前周报待处理</span>
        </button>
        <button className={scope === "all" ? "active" : ""} onClick={() => setScope("all")}>
          <strong>{allPendingCount}</strong>
          <span>全部待处理</span>
        </button>
        <div>
          <strong>{selectedCount}</strong>
          <span>当前已选素材</span>
        </div>
      </section>

      <section className="panel-card no-padding">
        <div className="review-list-header">
          <div>
            <p className="eyebrow">待处理列表</p>
            <h2>{scope === "selected" ? "当前周报待处理素材" : "全部待处理素材"}</h2>
          </div>
          <span>{reviewItems.length} 条</span>
        </div>
        {loading ? (
          <div className="table-loading">正在加载待审核素材...</div>
        ) : reviewItems.length ? (
          <div className="review-list">
            {reviewItems.map((candidate) => (
              <article className="review-item" key={candidate.id}>
                <div>
                  <div className="review-item-title">
                    <span className="review-item-status">待处理</span>
                    <h3>{candidate.title}</h3>
                    {candidate.selected ? <span>当前周报</span> : null}
                  </div>
                  <p>{candidate.summary || "暂无摘要。"}</p>
                  <div className="candidate-meta">
                    <span>{columnLabel[candidate.column]}</span>
                    <span>{candidate.sourceName}</span>
                    {candidate.url ? <a href={candidate.url} target="_blank" rel="noreferrer">来源链接</a> : <span className="missing-link">缺少来源链接</span>}
                  </div>
                  <div className={`review-reason ${missingRequiredLink(candidate) ? "review-reason-danger" : ""}`}>
                    {missingRequiredLink(candidate) ? "缺少来源链接，建议驳回或重新手动添加" : reviewReason(candidate)}
                  </div>
                </div>
                <div className="review-actions">
                  <Button size="sm" variant="ghost" onClick={() => setSelectedCandidate(candidate)}>详情</Button>
                  <Button size="sm" loading={savingId === candidate.id} onClick={() => confirm(candidate)}>确认可用</Button>
                  <Button size="sm" variant="danger" loading={savingId === candidate.id} onClick={() => reject(candidate)}>驳回不用</Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            title="当前没有待处理素材"
            description="回到行业周报选择素材后，需要审核的内容会集中显示在这里。"
            action={<Button onClick={() => { window.location.hash = "/weekly"; }}>返回行业周报</Button>}
          />
        )}
      </section>

      <Drawer
        open={Boolean(selectedCandidate)}
        onClose={() => setSelectedCandidate(null)}
        title={selectedCandidate?.title ?? "素材详情"}
        subtitle={selectedCandidate?.sourceName}
      >
        {selectedCandidate ? (
          <div className="detail-stack">
            <dl className="compact-dl">
              <div><dt>栏目</dt><dd>{columnLabel[selectedCandidate.column]}</dd></div>
              <div><dt>来源</dt><dd>{selectedCandidate.sourceName}</dd></div>
              <div><dt>发布时间</dt><dd>{formatFullDateTime(selectedCandidate.publishedAt)}</dd></div>
              <div><dt>采集时间</dt><dd>{formatFullDateTime(selectedCandidate.collectedAt)}</dd></div>
              <div><dt>评分</dt><dd>{selectedCandidate.score}</dd></div>
            </dl>
            <section>
              <h3>需要处理的原因</h3>
              <p>{missingRequiredLink(selectedCandidate) ? "缺少来源链接，政策、标准、项目类素材不能直接生成。" : reviewReason(selectedCandidate)}</p>
            </section>
            <section>
              <h3>摘要</h3>
              <p>{selectedCandidate.summary || "暂无摘要。"}</p>
            </section>
            <section>
              <h3>正文摘录</h3>
              <p>{selectedCandidate.bodyText || "暂无正文摘录。"}</p>
            </section>
            <section>
              <h3>来源链接</h3>
              {selectedCandidate.url ? <a href={selectedCandidate.url} target="_blank" rel="noreferrer">{selectedCandidate.url}</a> : <p className="missing-link">缺少来源链接</p>}
            </section>
            <div className="drawer-actions">
              <Button onClick={() => confirm(selectedCandidate)}>确认可用</Button>
              <Button variant="danger" onClick={() => reject(selectedCandidate)}>驳回不用</Button>
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
