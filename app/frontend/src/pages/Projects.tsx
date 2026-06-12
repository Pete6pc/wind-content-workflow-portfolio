import { ContentWorkspace } from "./ContentWorkspace";

export function Projects() {
  return (
    <ContentWorkspace
      column="projects"
      mode="project_brief"
      title="项目/招投标"
      subtitle="项目、招投标、装机动态必须保留来源链接；生成前核对主体、金额和公告编号。"
      collectLabel="采集项目/招投标"
      generateLabel="生成项目简报"
      titleHint="项目与招投标动态"
      requirements="所有项目类素材必须有来源链接，并将字段缺失写入审核清单。"
      highlight="project"
      strictSourceCheck
    />
  );
}
