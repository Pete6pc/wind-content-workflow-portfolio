import { runTextAgent } from "./agentRunner.js";

const WRITE_TIMEOUT_MS = 180000;

const COLUMN_LABELS = {
  policy_standard: "政策、标准和认证动态",
  member_updates: "会员单位公开动态",
  projects: "项目、招投标和装机动态",
  reports: "技术论文和报告速览",
  events: "会议、培训和活动信息",
  industry_chain: "风能装备产业链动态",
  international: "国际风能装备动态",
  weekly: "行业综合动态"
};

export async function writeArticleWithAgent(config, candidates, body = {}) {
  const titleHint = body.titleHint || "风能装备行业周报";
  return runTextAgent({
    modelConfig: config.model,
    timeoutMs: WRITE_TIMEOUT_MS,
    temperature: Number(config.model?.temperature ?? 0.2),
    messages: [
      {
        role: "system",
        content: [
          "你是某行业协会内容运营部公众号工作流的受控写作 Agent。",
          "任务是把已确认素材整理成公众号可读的行业周报初稿。",
          "只能基于输入素材写作，不得编造公司、数据、时间、项目规模、政策结论。",
          "不得写协会推荐、官方推荐、权威认证、商业背书、采购建议。",
          "不得出现内部流程话术，例如：候选池、人工复核、发布前复核、工作流、素材不足。",
          "用专业、克制、清晰的表达。每条内容要说明与风能装备行业的关系。",
          "必须覆盖全部输入素材。除完全重复的标题或链接外，每条素材都要单独写成一个 ### 小标题，不得合并、不得省略。",
          "如果两条素材内容重复，可以只写一条正文，但要在来源中说明合并了同题材来源。",
          "必须输出 Markdown。不要使用 Markdown 引用符号 >。"
        ].join("\n")
      },
      {
        role: "user",
        content: JSON.stringify({
          task: "write_wechat_weekly_article",
          requiredStructure: [
            `# ${titleHint}`,
            "导语：1 段，说明本期关注重点。",
            "## 本周重点：3-5 条要点，每条不超过 45 字。",
            "按素材栏目生成若干 ## 二级栏目。",
            `每条非重复素材使用 ### 标题，并写 1-2 段正文。当前输入 ${candidates.length} 条素材，正文覆盖数量必须与非重复素材数量一致。`,
            "每条素材正文后保留：来源：来源名称（如有链接可写链接）。",
            "## 来源列表",
            "免责声明：本文仅基于公开信息整理，不构成任何推荐、认证或商业背书。"
          ],
          accountName: config.accountName,
          organizationName: config.organizationName,
          requirements: body.requirements || "",
          columnLabels: COLUMN_LABELS,
          candidates: candidates.map((candidate, index) => ({
            index: index + 1,
            title: candidate.title,
            sourceName: candidate.sourceName,
            url: candidate.url,
            column: candidate.column,
            columnLabel: COLUMN_LABELS[candidate.column] || candidate.column,
            summary: candidate.summary,
            bodyText: String(candidate.bodyText || "").slice(0, 1600)
          }))
        }, null, 2)
      }
    ]
  });
}
