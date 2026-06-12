import { ContentWorkspace } from "./ContentWorkspace";

export function Weekly() {
  return (
    <ContentWorkspace
      column="weekly"
      mode="weekly"
      title="行业周报"
      subtitle="汇总一周政策、标准、会员动态、产业链、项目、会议和技术内容；确认素材后生成公众号 HTML。"
      collectLabel="采集公开信息"
      generateLabel="生成行业周报"
      titleHint="风能装备行业周报"
      requirements="重点覆盖政策标准、会员动态、产业链项目和技术报告。"
      highlight="weekly"
      strictSourceCheck
    />
  );
}
