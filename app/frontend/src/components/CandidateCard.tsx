import type { Candidate } from "../api/types";
import { formatDateTime } from "../utils/format";
import { Button } from "./Button";

const sourceTypeLabel: Record<string, string> = {
  government: "政府",
  association: "协会",
  industry_media: "行业媒体",
  member_company: "会员单位",
  standard_certification: "标准认证",
  tender_project: "项目招投标",
  research_report: "技术报告",
  wechat: "微信",
  overseas: "海外",
  manual: "人工"
};

function candidateReviewNote(candidate: Candidate) {
  if (candidate.reviewStatus === "pending" || candidate.status === "needs_review" || (candidate.requiresManualReview && candidate.reviewStatus !== "confirmed")) {
    return "需要先到“审核处理”确认";
  }
  if (!candidate.url && (
    candidate.sourceType === "government" ||
    candidate.sourceType === "standard_certification" ||
    candidate.sourceType === "tender_project" ||
    candidate.column === "policy_standard" ||
    candidate.column === "projects"
  )) {
    return "缺少来源链接，生成前需要补充";
  }
  if (candidate.riskFlags.length) {
    return "生成前建议核对";
  }
  return "";
}

type CandidateCardProps = {
  candidate: Candidate;
  onToggleSelected: (candidate: Candidate) => void;
  onOpen: (candidate: Candidate) => void;
  onConfirm?: (candidate: Candidate) => void;
  onReject?: (candidate: Candidate) => void;
  onNeedsReview?: (candidate: Candidate) => void;
  onIgnore?: (candidate: Candidate) => void;
  dense?: boolean;
};

export function CandidateCard({ candidate, onToggleSelected, onOpen, onIgnore, dense = false }: CandidateCardProps) {
  const reviewNote = candidateReviewNote(candidate);

  return (
    <article className={`candidate-card ${candidate.selected ? "candidate-selected" : ""} ${dense ? "candidate-dense" : ""}`}>
      <div className="candidate-select">
        <button
          className={`check-dot ${candidate.selected ? "checked" : ""}`}
          aria-label={candidate.selected ? "取消选择" : "选择素材"}
          onClick={() => onToggleSelected(candidate)}
        >
          {candidate.selected ? "✓" : ""}
        </button>
      </div>
      <div className="candidate-main">
        <div className="candidate-title-row">
          <h3>{candidate.title}</h3>
          <span className="score" title="系统推荐分">{candidate.score} 分</span>
        </div>
        <p className="candidate-summary">{candidate.summary}</p>
        <div className="candidate-meta">
          <span>{candidate.publishedAt ? `发布 ${formatDateTime(candidate.publishedAt)}` : `采集 ${formatDateTime(candidate.collectedAt)}`}</span>
          <span>{sourceTypeLabel[candidate.sourceType] ?? candidate.sourceType}</span>
          <span>{candidate.sourceName}</span>
          {candidate.memberName ? <span>{candidate.memberName}</span> : null}
          {candidate.url ? <a href={candidate.url} target="_blank" rel="noreferrer">来源链接</a> : <span className="missing-link">缺少来源链接</span>}
        </div>
        {reviewNote ? <p className="candidate-review-note">{reviewNote}</p> : null}
      </div>
      <div className="candidate-actions">
        <Button variant="ghost" size="sm" onClick={() => onOpen(candidate)}>查看</Button>
        <Button variant={candidate.selected ? "secondary" : "primary"} size="sm" onClick={() => onToggleSelected(candidate)}>
          {candidate.selected ? "取消" : "加入"}
        </Button>
        {onIgnore ? <Button variant="ghost" size="sm" onClick={() => onIgnore(candidate)}>忽略</Button> : null}
      </div>
    </article>
  );
}
