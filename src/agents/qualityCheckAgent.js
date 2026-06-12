import { runJsonAgent } from "./agentRunner.js";

const QA_TIMEOUT_MS = 90000;

export async function qualityCheckArticleWithAgent(config, markdown, candidates, body = {}) {
  return runJsonAgent({
    modelConfig: config.model,
    timeoutMs: QA_TIMEOUT_MS,
    temperature: 0,
    messages: [
      {
        role: "system",
        content: [
          "你是公众号成稿质检 Agent。",
          "你只检查文章是否可发布，不改写正文。",
          "重点检查：是否空洞、是否脱离素材、是否有编造事实、是否有商业背书、是否缺来源、是否出现内部流程话术、栏目是否清楚。",
          "只返回 JSON，不要返回解释文字。"
        ].join("\n")
      },
      {
        role: "user",
        content: JSON.stringify({
          task: "quality_check_article",
          outputSchema: {
            passed: "boolean",
            score: "0-100 整数",
            checks: [
              {
                level: "info | warning | error",
                title: "短标题",
                detail: "具体问题或通过说明"
              }
            ]
          },
          mode: body.mode || "weekly",
          titleHint: body.titleHint || "",
          candidates: candidates.map((candidate, index) => ({
            index: index + 1,
            title: candidate.title,
            sourceName: candidate.sourceName,
            url: candidate.url,
            column: candidate.column,
            summary: candidate.summary
          })),
          markdown
        }, null, 2)
      }
    ]
  });
}
