import { ContentWorkspace } from "./ContentWorkspace";

export function MemberUpdates() {
  return (
    <ContentWorkspace
      column="member_updates"
      mode="member_update"
      title="会员单位动态"
      subtitle="会员单位公开动态必须显示待确认、已确认、已驳回，并支持人工确认后加入周报。"
      collectLabel="采集会员单位公开动态"
      generateLabel="生成会员动态稿"
      titleHint="会员单位动态"
      requirements="仅使用已确认会员动态，避免宣传化表达。"
      highlight="member"
      strictSourceCheck={false}
    />
  );
}
