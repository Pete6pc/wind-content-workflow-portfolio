import type { Candidate } from "../api/types";

type IntegrityCheck = {
  level: "success" | "warning" | "danger";
  title: string;
  detail: string;
};

export function analyzeIntegrity(candidates: Candidate[], minCount = 3): { checks: IntegrityCheck[]; canGenerate: boolean; hasWarning: boolean } {
  const checks: IntegrityCheck[] = [];
  const selectedCount = candidates.length;

  checks.push({
    level: selectedCount >= minCount ? "success" : "danger",
    title: "已选素材数量",
    detail: selectedCount >= minCount ? `已选择 ${selectedCount} 条，满足最低要求。` : `至少需要 ${minCount} 条，当前只有 ${selectedCount} 条。`
  });

  const missingTitle = candidates.filter((candidate) => !candidate.title.trim());
  checks.push({
    level: missingTitle.length ? "danger" : "success",
    title: "标题完整性",
    detail: missingTitle.length ? `${missingTitle.length} 条素材缺少标题。` : "每条已选素材都有标题。"
  });

  const missingLinks = candidates.filter(
    (candidate) =>
      !candidate.url &&
      (candidate.column === "policy_standard" ||
        candidate.column === "projects" ||
        candidate.sourceType === "government" ||
        candidate.sourceType === "standard_certification" ||
        candidate.sourceType === "tender_project")
  );
  checks.push({
    level: missingLinks.length ? "danger" : "success",
    title: "来源链接",
    detail: missingLinks.length ? `${missingLinks.length} 条政策/标准/项目类素材缺少来源链接。` : "政策、标准、项目类素材来源链接完整。"
  });

  const memberPending = candidates.filter((candidate) => candidate.isMemberUpdate && candidate.reviewStatus !== "confirmed");
  checks.push({
    level: memberPending.length ? "danger" : "success",
    title: "会员单位确认",
    detail: memberPending.length ? `${memberPending.length} 条会员动态还没有确认。` : "会员动态均已确认或无需确认。"
  });

  const pendingReview = candidates.filter(
    (candidate) =>
      candidate.reviewStatus === "pending" ||
      candidate.status === "needs_review" ||
      (candidate.requiresManualReview && candidate.reviewStatus !== "confirmed")
  );
  checks.push({
    level: pendingReview.length ? "danger" : "success",
    title: "审核处理",
    detail: pendingReview.length ? `${pendingReview.length} 条已选素材需要先到“审核处理”确认。` : "已选素材无需额外处理。"
  });

  const thinSummary = candidates.filter((candidate) => !candidate.summary || candidate.summary.length < 24);
  checks.push({
    level: thinSummary.length ? "warning" : "success",
    title: "摘要/正文摘录",
    detail: thinSummary.length ? `${thinSummary.length} 条素材摘要偏短，建议补充正文摘录。` : "摘要或正文摘录足够用于生成。"
  });

  const riskCount = candidates.flatMap((candidate) => candidate.riskFlags).length;
  checks.push({
    level: riskCount ? "warning" : "success",
    title: "核对提示",
    detail: riskCount ? `有 ${riskCount} 个表述建议核对，生成后会写入检查清单。` : "暂未发现需要额外确认的表述。"
  });

  const canGenerate = checks.every((check) => check.level !== "danger");
  const hasWarning = checks.some((check) => check.level === "warning");
  return { checks, canGenerate, hasWarning };
}

export function IntegrityPanel({ candidates, minCount = 3 }: { candidates: Candidate[]; minCount?: number }) {
  const { checks, canGenerate, hasWarning } = analyzeIntegrity(candidates, minCount);
  return (
    <section className={`integrity-panel ${canGenerate ? (hasWarning ? "integrity-warning" : "integrity-success") : "integrity-danger"}`}>
      <div className="panel-title-row">
        <div>
          <p className="eyebrow">生成前完整性检查</p>
          <h2>{canGenerate ? (hasWarning ? "可生成，建议核对" : "可生成") : "暂不可生成"}</h2>
        </div>
        <span className="integrity-orb">{canGenerate ? "✓" : "!"}</span>
      </div>
      <div className="check-list">
        {checks.map((check) => (
          <div className={`check-item check-${check.level}`} key={check.title}>
            <span>{check.level === "success" ? "✓" : check.level === "warning" ? "!" : "×"}</span>
            <div>
              <strong>{check.title}</strong>
              <p>{check.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
