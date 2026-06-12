import { useEffect, useMemo, useState } from "react";
import { FileDown, LayoutTemplate, Plus, RefreshCw, Save, Trash2, WandSparkles } from "lucide-react";
import { apiClient } from "../api/client";
import type { ArticleDraft, ArticleMode, ArticleTemplate, Candidate, ContentColumn, DraftSection } from "../api/types";
import { Button } from "./Button";

type NoticePayload = {
  tone: "success" | "warning" | "danger" | "info";
  title: string;
  message: string;
};

type SectionFallbackMode = "local_fallback" | "strict";

type DraftComposerProps = {
  column: ContentColumn;
  mode: ArticleMode;
  titleHint: string;
  requirements: string;
  strictSourceCheck: boolean;
  selected: Candidate[];
  minCount: number;
  onNotice: (notice: NoticePayload) => void;
  onGenerated: () => Promise<void> | void;
};

const columnOptions: Array<{ value: ContentColumn; label: string }> = [
  { value: "weekly", label: "行业综合" },
  { value: "policy_standard", label: "政策标准" },
  { value: "member_updates", label: "会员动态" },
  { value: "industry_chain", label: "产业链" },
  { value: "projects", label: "项目招投标" },
  { value: "reports", label: "技术报告" },
  { value: "events", label: "会议活动" },
  { value: "international", label: "国际动态" }
];

const weeklyTemplateStorageKey = "wind-v3-weekly-template-id";

export function DraftComposer({
  column,
  mode,
  titleHint,
  requirements,
  strictSourceCheck,
  selected,
  minCount,
  onNotice,
  onGenerated
}: DraftComposerProps) {
  const [templates, setTemplates] = useState<ArticleTemplate[]>([]);
  const [templateId, setTemplateId] = useState("tpl_blue_brief");
  const [draft, setDraft] = useState<ArticleDraft | null>(null);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [creating, setCreating] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [sectionLoading, setSectionLoading] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [newSectionColumn, setNewSectionColumn] = useState<ContentColumn>("weekly");
  const [sectionFallbackMode, setSectionFallbackMode] = useState<SectionFallbackMode>("local_fallback");

  const selectedIds = useMemo(() => selected.map((candidate) => candidate.id), [selected]);
  const canCreateSkeleton = selected.length >= minCount;
  const selectedTemplate = templates.find((template) => template.id === templateId);

  useEffect(() => {
    const load = async () => {
      setLoadingTemplates(true);
      const [templateResult, draftResult] = await Promise.all([
        apiClient.listTemplates(),
        apiClient.listDrafts({ mode })
      ]);
      if (templateResult.ok && templateResult.data) {
        setTemplates(templateResult.data.templates);
        const first = templateResult.data.templates[0];
        const savedTemplateId = window.localStorage.getItem(weeklyTemplateStorageKey);
        const savedTemplate = templateResult.data.templates.find((template) => template.id === savedTemplateId);
        if (savedTemplate) setTemplateId(savedTemplate.id);
        else if (first) setTemplateId(first.id);
      }
      if (draftResult.ok && draftResult.data) {
        const latest = draftResult.data.drafts[0];
        if (latest) {
          setDraft(latest);
          setTemplateId(latest.templateId);
        }
      }
      setLoadingTemplates(false);
    };
    void load();
  }, [mode]);

  const createSkeleton = async () => {
    setCreating(true);
    onNotice({ tone: "info", title: "正在生成文章骨架", message: "系统会先生成导语、本周重点和栏目结构。" });
    const result = await apiClient.createArticleSkeleton({
      mode,
      titleHint,
      candidateIds: selectedIds,
      requirements,
      strictSourceCheck,
      templateId
    });
    if (result.ok && result.data) {
      setDraft(result.data.draft);
      setTemplateId(result.data.draft.templateId);
      onNotice({ tone: "success", title: "文章骨架已生成", message: "可以逐段生成、编辑或删除内容。" });
    } else {
      onNotice({ tone: "danger", title: "骨架生成失败", message: result.error ?? "未知错误" });
    }
    setCreating(false);
  };

  const updateDraft = async (patch: Partial<ArticleDraft>) => {
    if (!draft) return;
    setSavingDraft(true);
    const result = await apiClient.updateArticleDraft(draft.id, patch);
    if (result.ok && result.data) {
      setDraft(result.data.draft);
      onNotice({ tone: "success", title: "草稿已保存", message: result.data.draft.title });
    } else {
      onNotice({ tone: "danger", title: "保存失败", message: result.error ?? "未知错误" });
    }
    setSavingDraft(false);
  };

  const updateSection = async (section: DraftSection, patch: Partial<DraftSection>) => {
    if (!draft) return;
    setSectionLoading(section.id);
    const result = await apiClient.updateDraftSection(draft.id, section.id, patch);
    if (result.ok && result.data) {
      setDraft(result.data.draft);
      onNotice({ tone: "success", title: "段落已保存", message: section.title });
    } else {
      onNotice({ tone: "danger", title: "段落保存失败", message: result.error ?? "未知错误" });
    }
    setSectionLoading(null);
  };

  const generateSection = async (section: DraftSection) => {
    if (!draft) return;
    setSectionLoading(section.id);
    const result = await apiClient.generateDraftSection(draft.id, section.id, { fallbackMode: sectionFallbackMode });
    if (result.ok && result.data) {
      const nextDraft = result.data.draft;
      const nextSection = nextDraft.sections.find((item) => item.id === section.id);
      setDraft(nextDraft);
      if (nextSection?.status === "fallback" || nextSection?.generationMode === "local_fallback") {
        onNotice({
          tone: "warning",
          title: "已使用本地兜底",
          message: `${section.title}：DeepSeek 未完成，本段已用本地兜底。${nextSection.generationError || ""}`
        });
      } else if (nextSection?.status === "failed" || nextSection?.generationMode === "failed") {
        onNotice({
          tone: "danger",
          title: "DeepSeek 生成失败",
          message: nextSection.generationError || "请检查模型配置、额度或网络后重试。"
        });
      } else {
        onNotice({ tone: "success", title: "段落已生成", message: section.title });
      }
    } else {
      onNotice({ tone: "danger", title: "段落生成失败", message: result.error ?? "未知错误" });
    }
    setSectionLoading(null);
  };

  const deleteSection = async (section: DraftSection) => {
    if (!draft) return;
    setSectionLoading(section.id);
    const result = await apiClient.deleteDraftSection(draft.id, section.id);
    if (result.ok && result.data) {
      setDraft(result.data.draft);
      onNotice({ tone: "success", title: "段落已删除", message: section.title });
    } else {
      onNotice({ tone: "danger", title: "删除失败", message: result.error ?? "未知错误" });
    }
    setSectionLoading(null);
  };

  const addSection = async () => {
    if (!draft) return;
    setSectionLoading("new");
    const option = columnOptions.find((item) => item.value === newSectionColumn);
    const result = await apiClient.addDraftSection(draft.id, {
      column: newSectionColumn,
      title: option?.label || "新增栏目",
      type: "column"
    });
    if (result.ok && result.data) {
      setDraft(result.data.draft);
      onNotice({ tone: "success", title: "已添加新栏目", message: option?.label || "新增栏目" });
    } else {
      onNotice({ tone: "danger", title: "添加失败", message: result.error ?? "未知错误" });
    }
    setSectionLoading(null);
  };

  const exportDraft = async () => {
    if (!draft) return;
    setExporting(true);
    onNotice({ tone: "info", title: "正在导出 HTML", message: "系统会把当前草稿、模板和封面一起输出到桌面文件夹。" });
    const result = await apiClient.exportDraft(draft.id);
    if (result.ok && result.data) {
      onNotice({
        tone: "success",
        title: "已导出桌面文件",
        message: result.data.article.files.desktopFiles?.coverPng
          ? "正文 HTML 和封面图已生成。"
          : "正文 HTML 已生成，封面 SVG 已生成。"
      });
      await onGenerated();
    } else {
      onNotice({ tone: "danger", title: "导出失败", message: result.error ?? "未知错误" });
    }
    setExporting(false);
  };

  return (
    <section className="draft-composer">
      <div className="draft-composer-head">
        <div>
          <p className="eyebrow">分段成稿</p>
          <h3>先生成骨架，再逐段完善</h3>
          <p>适合正式发布前多次调整：每段都可以重新生成、编辑和删除。</p>
        </div>
        <Button
          icon={<WandSparkles size={15} />}
          loading={creating}
          disabled={!canCreateSkeleton || loadingTemplates}
          onClick={createSkeleton}
        >
          {creating ? "正在生成骨架" : "生成文章骨架"}
        </Button>
      </div>

      <div className="template-current-card">
        {selectedTemplate ? (
          <div className="template-current-copy">
            <LayoutTemplate size={16} />
            <span className="template-current-swatch" style={{ backgroundColor: selectedTemplate.accentColor }} />
            <div>
              <strong>当前模板：{selectedTemplate.name}</strong>
              <small>{selectedTemplate.description}</small>
            </div>
          </div>
        ) : null}
        <Button variant="soft" onClick={() => { window.location.hash = "/weekly-template"; }}>更换模板</Button>
      </div>

      <div className="draft-mode-row">
        <div>
          <strong>段落生成方式</strong>
          <span>选择 DeepSeek 未完成时的处理方式。</span>
        </div>
        <select value={sectionFallbackMode} onChange={(event) => setSectionFallbackMode(event.target.value as SectionFallbackMode)}>
          <option value="local_fallback">失败时使用本地兜底</option>
          <option value="strict">仅 DeepSeek 生成</option>
        </select>
      </div>

      {!canCreateSkeleton ? (
        <p className="draft-warning">至少选择 {minCount} 条素材后，才能生成文章骨架。</p>
      ) : null}

      {draft ? (
        <div className="draft-editor">
          <div className="draft-cover-card">
            <div>
              <p className="eyebrow">封面</p>
              <h3>封面文案</h3>
            </div>
            <label><span>标题</span><input value={draft.coverTitle} onChange={(event) => setDraft({ ...draft, coverTitle: event.target.value })} /></label>
            <label><span>副标题</span><input value={draft.coverSubtitle} onChange={(event) => setDraft({ ...draft, coverSubtitle: event.target.value })} /></label>
            <label><span>日期/备注</span><input value={draft.coverNote} onChange={(event) => setDraft({ ...draft, coverNote: event.target.value })} /></label>
            <Button size="sm" icon={<Save size={14} />} loading={savingDraft} onClick={() => updateDraft({
              coverTitle: draft.coverTitle,
              coverSubtitle: draft.coverSubtitle,
              coverNote: draft.coverNote,
              templateId
            })}>
              保存封面
            </Button>
          </div>

          <div className="draft-section-list">
            {draft.sections.map((section) => (
              <DraftSectionEditor
                key={section.id}
                section={section}
                loading={sectionLoading === section.id}
                onLocalChange={(next) => setDraft({
                  ...draft,
                  sections: draft.sections.map((item) => item.id === section.id ? next : item)
                })}
                onSave={(next) => updateSection(section, next)}
                onGenerate={() => generateSection(section)}
                onDelete={() => deleteSection(section)}
              />
            ))}
          </div>

          <div className="draft-add-row">
            <select value={newSectionColumn} onChange={(event) => setNewSectionColumn(event.target.value as ContentColumn)}>
              {columnOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <Button icon={<Plus size={14} />} loading={sectionLoading === "new"} onClick={addSection}>添加栏目</Button>
            <Button icon={<FileDown size={15} />} variant="primary" loading={exporting} onClick={exportDraft}>
              {exporting ? "正在导出" : "生成 HTML 和封面"}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function DraftSectionEditor({
  section,
  loading,
  onLocalChange,
  onSave,
  onGenerate,
  onDelete
}: {
  section: DraftSection;
  loading: boolean;
  onLocalChange: (section: DraftSection) => void;
  onSave: (patch: Partial<DraftSection>) => void;
  onGenerate: () => void;
  onDelete: () => void;
}) {
  const status = draftSectionStatus(section);
  const alert = draftSectionAlert(section);
  return (
    <article className="draft-section-card">
      <div className="draft-section-title">
        <input
          value={section.title}
          onChange={(event) => onLocalChange({ ...section, title: event.target.value })}
          onBlur={() => onSave({ title: section.title })}
        />
        <span className={`section-status-pill ${status.tone}`}>{status.label}</span>
      </div>
      <textarea
        value={section.content}
        rows={section.type === "intro" ? 4 : 8}
        placeholder="可以直接编辑文字，也可以点击“生成/重新生成”。"
        onChange={(event) => onLocalChange({ ...section, content: event.target.value })}
        onBlur={() => onSave(section.content.trim()
          ? { content: section.content }
          : { content: section.content, generationMode: "", generationMessage: "", generationError: "", generatedAt: "" }
        )}
      />
      {alert ? (
        <div className={`section-alert ${alert.tone}`}>
          <strong>{alert.title}</strong>
          <span>{alert.message}</span>
        </div>
      ) : null}
      <div className="draft-section-actions">
        <Button size="sm" icon={<RefreshCw size={14} />} loading={loading} onClick={onGenerate}>
          {section.status === "fallback" || section.status === "failed" ? "重新调用 DeepSeek" : section.content ? "重新生成" : "生成段落"}
        </Button>
        <Button size="sm" icon={<Save size={14} />} loading={loading} onClick={() => onSave({
          title: section.title,
          content: section.content,
          status: section.content.trim() ? "drafted" : "empty",
          generationMode: section.content.trim() ? "manual" : "",
          generationMessage: section.content.trim() ? "运营人员已手动编辑。" : "",
          generationError: "",
          generatedAt: section.content.trim() ? new Date().toISOString() : ""
        })}>
          保存
        </Button>
        <Button size="sm" variant="danger" icon={<Trash2 size={14} />} loading={loading} onClick={onDelete}>
          删除
        </Button>
      </div>
    </article>
  );
}

function draftSectionStatus(section: DraftSection): { label: string; tone: "ready" | "fallback" | "failed" | "manual" | "empty" } {
  if (section.status === "failed" || section.generationMode === "failed") return { label: "生成失败", tone: "failed" };
  if (section.status === "fallback" || section.generationMode === "local_fallback") return { label: "本地兜底", tone: "fallback" };
  if (section.generationMode === "deepseek") return { label: "DeepSeek 生成", tone: "ready" };
  if (section.generationMode === "manual") return { label: "人工编辑", tone: "manual" };
  if (section.status === "drafted") return { label: "已有内容", tone: "ready" };
  return { label: "待生成", tone: "empty" };
}

function draftSectionAlert(section: DraftSection): { title: string; message: string; tone: "warning" | "danger" } | null {
  if (section.status === "fallback" || section.generationMode === "local_fallback") {
    const reason = section.generationError ? `原因：${section.generationError}` : "原因：DeepSeek 本次未完成。";
    return {
      title: "本段使用了本地兜底",
      message: `这不是 DeepSeek 生成内容，质量可能低于正常生成。${reason} 如需提高质量，请点击“重新调用 DeepSeek”。`,
      tone: "warning"
    };
  }
  if (section.status === "failed" || section.generationMode === "failed") {
    const reason = section.generationError || "请检查模型配置、额度或网络后重试。";
    return {
      title: "DeepSeek 生成失败",
      message: `${reason} 可稍后重新调用 DeepSeek，或将生成方式切换为“失败时使用本地兜底”。`,
      tone: "danger"
    };
  }
  return null;
}
