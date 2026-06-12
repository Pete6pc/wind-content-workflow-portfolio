export function formatDateTime(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

export function formatFullDateTime(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(date);
}

export const columnLabel: Record<string, string> = {
  weekly: "行业周报",
  member_updates: "会员单位动态",
  policy_standard: "政策标准",
  projects: "项目/招投标",
  reports: "技术报告",
  events: "会议活动",
  industry_chain: "产业链",
  international: "国际动态"
};

export const taskTypeLabel: Record<string, string> = {
  source_check: "信源检测",
  collect: "采集",
  classify: "分类",
  generate: "生成",
  qa: "质检",
  export: "导出",
  model_test: "模型测试"
};
