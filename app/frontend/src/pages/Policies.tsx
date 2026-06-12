import { ContentWorkspace } from "./ContentWorkspace";

export function Policies() {
  return (
    <ContentWorkspace
      column="policy_standard"
      mode="policy_brief"
      title="政策标准"
      subtitle="政策速递、标准和认证动态必须突出来源链接完整性，缺少来源链接时不可生成。"
      collectLabel="采集政策标准"
      generateLabel="生成政策速递"
      titleHint="政策标准速递"
      requirements="保留政策、标准、认证类原始来源链接，并提示人工核对标准编号。"
      highlight="policy"
      strictSourceCheck
    />
  );
}
