import { hasUsableModel, runJsonAgent } from "./agentRunner.js";

const SCORE_TIMEOUT_MS = 12000;
const SCORE_TOTAL_BUDGET_MS = 25000;
const SCORE_CHUNK_SIZE = 10;
const SCORE_LIMIT = 40;

const VALID_COLUMNS = new Set([
  "weekly",
  "member_updates",
  "policy_standard",
  "projects",
  "reports",
  "events",
  "industry_chain",
  "international"
]);

export async function scoreCandidatesWithAgent(config, candidates, context = {}) {
  const rows = Array.isArray(candidates) ? candidates : [];
  if (!rows.length || !hasUsableModel(config)) {
    return { used: false, scoredCount: 0, candidates: rows, notes: [] };
  }

  const scored = [...rows];
  const targetIndexes = rows
    .map((candidate, index) => ({ candidate, index }))
    .filter(({ candidate }) => candidate.status !== "ignored")
    .sort((a, b) => Number(b.candidate.score || 0) - Number(a.candidate.score || 0))
    .slice(0, SCORE_LIMIT)
    .map(({ index }) => index);

  const notes = [];
  let scoredCount = 0;
  const totalBudgetMs = Number(context.timeBudgetMs || SCORE_TOTAL_BUDGET_MS);
  const deadline = Date.now() + Math.max(5000, totalBudgetMs);
  for (let offset = 0; offset < targetIndexes.length; offset += SCORE_CHUNK_SIZE) {
    const remainingMs = deadline - Date.now();
    if (remainingMs < 3000) {
      notes.push({ level: "warning", title: "素材评分 Agent 已限时跳过", detail: "采集已优先完成，部分素材保留本地评分。" });
      break;
    }
    const indexes = targetIndexes.slice(offset, offset + SCORE_CHUNK_SIZE);
    const chunk = indexes.map((index) => scored[index]);
    try {
      const result = await scoreChunk(config, chunk, context, Math.min(SCORE_TIMEOUT_MS, remainingMs));
      const assessments = Array.isArray(result) ? result : result.items;
      if (!Array.isArray(assessments)) throw new Error("评分结果缺少 items 数组。");
      for (const assessment of assessments) {
        const localIndex = Number(assessment.index) - 1;
        const globalIndex = indexes[localIndex];
        if (!Number.isInteger(globalIndex) || !scored[globalIndex]) continue;
        scored[globalIndex] = applyAssessment(scored[globalIndex], assessment);
        scoredCount += 1;
      }
    } catch (error) {
      notes.push({ level: "warning", title: "素材评分 Agent 失败", detail: error.message });
    }
  }

  return { used: scoredCount > 0, scoredCount, candidates: scored, notes };
}

async function scoreChunk(config, candidates, context, timeoutMs) {
  return runJsonAgent({
    modelConfig: config.model,
    timeoutMs,
    temperature: 0.1,
    messages: [
      {
        role: "system",
        content: [
          "你是风能装备公众号工作流的素材评分 Agent。",
          "你只评估素材是否适合风能装备行业公众号，不写正文，不扩展事实。",
          "优先保留风电装备、整机、零部件、运维、海上风电、政策标准、会员单位、项目招投标、技术报告相关内容。",
          "明显偏离风能装备行业的内容应给低分。",
          "政府政策、标准认证、项目招投标、会员单位动态、缺少原文链接的素材需要人工核对。",
          "只返回 JSON，不要返回解释文字。"
        ].join("\n")
      },
      {
        role: "user",
        content: JSON.stringify({
          task: "score_candidates",
          outputSchema: {
            items: [
              {
                index: "输入数组中的 1-based 序号",
                score: "0-100 整数",
                column: "weekly | member_updates | policy_standard | projects | reports | events | industry_chain | international",
                usable: "boolean",
                needsReview: "boolean",
                reason: "40 字以内，说明评分或核对原因"
              }
            ]
          },
          context: {
            targetColumn: context.column || "weekly",
            accountName: config.accountName,
            organizationName: config.organizationName
          },
          candidates: candidates.map((candidate, index) => ({
            index: index + 1,
            title: candidate.title,
            sourceName: candidate.sourceName,
            sourceType: candidate.sourceType,
            currentColumn: candidate.column,
            currentScore: candidate.score,
            hasUrl: Boolean(candidate.url),
            summary: candidate.summary,
            bodyText: String(candidate.bodyText || "").slice(0, 600)
          }))
        }, null, 2)
      }
    ]
  });
}

function applyAssessment(candidate, assessment) {
  const rawScore = clamp(Number(assessment.score), 0, 100, candidate.score || 50);
  const usable = assessment.usable !== false;
  const score = usable
    ? clamp(Math.round(rawScore * 0.75 + Number(candidate.score || 50) * 0.25), 0, 100, rawScore)
    : Math.min(rawScore, 35);
  const column = VALID_COLUMNS.has(assessment.column) ? assessment.column : candidate.column;
  const needsReview = Boolean(
    assessment.needsReview ||
    candidate.requiresManualReview ||
    candidate.isMemberUpdate ||
    !candidate.url && /policy_standard|projects/.test(column)
  );
  const reviewStatus = candidate.reviewStatus === "confirmed"
    ? "confirmed"
    : needsReview ? "pending" : candidate.reviewStatus || "not_required";
  const status = usable ? candidate.status : "ignored";
  return {
    ...candidate,
    score,
    column,
    status,
    reviewStatus,
    requiresManualReview: needsReview,
    tags: [...new Set([...(candidate.tags || []), "agent_scored"])],
    fetchMessage: assessment.reason ? `AI评分：${String(assessment.reason).slice(0, 80)}` : candidate.fetchMessage
  };
}

function clamp(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}
