import { ContentWorkspace } from "./ContentWorkspace";

export function Reports() {
  return (
    <ContentWorkspace
      column="reports"
      mode="report_digest"
      title="技术报告"
      subtitle="技术论文、报告、白皮书、专家观点和课题成果需要显示摘要、正文摘录与可公开引用状态。"
      collectLabel="采集技术报告"
      generateLabel="生成报告速览"
      titleHint="技术报告速览"
      requirements="优先使用可公开引用摘要，全文引用需在审核清单中提示。"
      highlight="report"
      strictSourceCheck={false}
    />
  );
}
