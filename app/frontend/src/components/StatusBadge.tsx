type StatusBadgeProps = {
  value: string | boolean | undefined;
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
};

const statusText: Record<string, string> = {
  ok: "正常",
  true: "启用",
  false: "停用",
  warning: "需核对",
  failed: "待处理",
  manual_required: "人工录入",
  unknown: "未知",
  new: "未选择",
  selected: "已选择",
  ignored: "已忽略",
  used: "已使用",
  needs_review: "待处理",
  not_required: "无需处理",
  pending: "待确认",
  confirmed: "已确认",
  rejected: "已驳回",
  queued: "排队中",
  running: "运行中",
  completed: "已完成",
  cancelled: "已取消",
  low: "可直接使用",
  medium: "需核对",
  high: "人工确认"
};

function inferTone(value: string | boolean | undefined, tone?: StatusBadgeProps["tone"]): string {
  if (tone) return tone;
  const normalized = String(value);
  if (["ok", "completed", "confirmed", "low", "true"].includes(normalized)) return "success";
  if (["warning", "manual_required", "needs_review", "pending", "medium", "running", "queued"].includes(normalized)) return "warning";
  if (["failed", "rejected", "cancelled", "false"].includes(normalized)) return "danger";
  if (["high"].includes(normalized)) return "info";
  if (["selected", "used", "new"].includes(normalized)) return "info";
  return "neutral";
}

export function StatusBadge({ value, tone }: StatusBadgeProps) {
  const normalized = String(value ?? "unknown");
  return <span className={`badge badge-${inferTone(value, tone)}`}>{statusText[normalized] ?? normalized}</span>;
}
