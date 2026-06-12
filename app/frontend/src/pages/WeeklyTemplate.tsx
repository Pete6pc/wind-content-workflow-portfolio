import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, LayoutTemplate, MonitorUp, Palette, RefreshCw } from "lucide-react";
import { apiClient } from "../api/client";
import type { ArticleDraft, ArticleTemplate, Candidate } from "../api/types";
import { Button } from "../components/Button";
import { Notice } from "../components/Notice";

type NoticePayload = {
  tone: "success" | "warning" | "danger" | "info";
  title: string;
  message: string;
};

type ColorDraft = Pick<ArticleTemplate, "accentColor" | "borderColor" | "backgroundColor" | "headingColor">;

const weeklyTemplateStorageKey = "wind-v3-weekly-template-id";
const minCount = 3;

const layoutLabels: Record<ArticleTemplate["layoutKey"], string> = {
  brief: "简报型",
  report: "报告型",
  news: "资讯型",
  cards: "卡片型"
};

export function WeeklyTemplate() {
  const [templates, setTemplates] = useState<ArticleTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("tpl_blue_brief");
  const [colorDraft, setColorDraft] = useState<ColorDraft | null>(null);
  const [draft, setDraft] = useState<ArticleDraft | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingColors, setSavingColors] = useState(false);
  const [notice, setNotice] = useState<NoticePayload | null>(null);

  const selectedTemplate = useMemo(
    () => templates.find((template) => template.id === selectedTemplateId) || templates[0],
    [selectedTemplateId, templates]
  );
  const selectedCandidates = useMemo(() => candidates.filter((candidate) => candidate.selected), [candidates]);
  const canDraft = selectedCandidates.length >= minCount;

  const load = async () => {
    setLoading(true);
    const [templateResult, draftResult, candidateResult] = await Promise.all([
      apiClient.listTemplates(),
      apiClient.listDrafts({ mode: "weekly" }),
      apiClient.listCandidates({ column: "weekly" })
    ]);

    if (templateResult.ok && templateResult.data) {
      const rows = templateResult.data.templates.filter((template) => template.enabled);
      setTemplates(rows);
      const latestDraft = draftResult.ok && draftResult.data ? draftResult.data.drafts[0] : null;
      const savedTemplateId = window.localStorage.getItem(weeklyTemplateStorageKey);
      const nextId = latestDraft?.templateId || savedTemplateId || rows[0]?.id || "tpl_blue_brief";
      setSelectedTemplateId(nextId);
      const nextTemplate = rows.find((template) => template.id === nextId) || rows[0];
      if (nextTemplate) setColorDraft(colorsFromTemplate(nextTemplate));
    } else {
      setNotice({ tone: "danger", title: "模板加载失败", message: templateResult.error ?? "无法读取模板列表。" });
    }

    if (draftResult.ok && draftResult.data) setDraft(draftResult.data.drafts[0] || null);
    if (candidateResult.ok && candidateResult.data) setCandidates(candidateResult.data.candidates);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (selectedTemplate) setColorDraft(colorsFromTemplate(selectedTemplate));
  }, [selectedTemplate?.id]);

  const selectTemplate = (template: ArticleTemplate) => {
    setSelectedTemplateId(template.id);
    setColorDraft(colorsFromTemplate(template));
    window.localStorage.setItem(weeklyTemplateStorageKey, template.id);
  };

  const saveColors = async () => {
    if (!selectedTemplate || !colorDraft) return;
    setSavingColors(true);
    const result = await apiClient.updateTemplate(selectedTemplate.id, colorDraft);
    if (result.ok && result.data) {
      setTemplates((current) => current.map((template) => template.id === result.data!.template.id ? result.data!.template : template));
      setNotice({ tone: "success", title: "模板已保存", message: `${result.data.template.name} 的颜色已更新。` });
    } else {
      setNotice({ tone: "danger", title: "模板保存失败", message: result.error ?? "未知错误" });
    }
    setSavingColors(false);
  };

  const continueToDraft = async () => {
    if (!selectedTemplate) return;
    if (!canDraft) {
      setNotice({ tone: "warning", title: "素材数量不足", message: `请先在行业周报中至少选择 ${minCount} 条素材，再进入周报成稿。` });
      return;
    }
    setSaving(true);
    window.localStorage.setItem(weeklyTemplateStorageKey, selectedTemplate.id);
    if (draft) {
      const result = await apiClient.updateArticleDraft(draft.id, { templateId: selectedTemplate.id });
      if (!result.ok) {
        setNotice({ tone: "danger", title: "模板保存失败", message: result.error ?? "无法同步到当前草稿。" });
        setSaving(false);
        return;
      }
    }
    setSaving(false);
    window.location.hash = "/weekly-draft";
  };

  if (loading) return <div className="hero-skeleton" />;

  return (
    <div className="page-stack weekly-template-page">
      {notice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} /> : null}

      <section className="toolbar-row weekly-template-hero">
        <div>
          <p className="eyebrow">行业周报</p>
          <h2>模板选择</h2>
          <p>选择本次公众号 HTML 成稿的版式。保存后进入周报成稿，导出时会按这里选定的模板生成正文和封面。</p>
        </div>
        <div className="toolbar-actions">
          <Button variant="soft" icon={<RefreshCw size={15} />} onClick={load}>刷新模板</Button>
          <Button variant="primary" icon={<ArrowRight size={15} />} loading={saving} disabled={!canDraft || !selectedTemplate} onClick={continueToDraft}>
            使用此模板，进入周报成稿
          </Button>
        </div>
      </section>

      <section className="weekly-template-status">
        <div className={`template-status-card ${canDraft ? "ready" : "attention"}`}>
          <CheckCircle2 size={18} />
          <div>
            <strong>{canDraft ? "素材数量满足成稿条件" : "请先选择至少 3 条素材"}</strong>
            <span>当前已选 {selectedCandidates.length} 条。建议每期周报保留 8-20 条重点素材。</span>
          </div>
        </div>
        <div className="template-status-card">
          <LayoutTemplate size={18} />
          <div>
            <strong>{selectedTemplate ? `当前模板：${selectedTemplate.name}` : "尚未选择模板"}</strong>
            <span>{selectedTemplate?.description || "请选择一套模板后继续。"}</span>
          </div>
        </div>
      </section>

      <section className="template-workbench">
        <div className="template-grid">
          {templates.map((template) => (
            <button
              type="button"
              key={template.id}
              className={`template-choice-card ${selectedTemplateId === template.id ? "active" : ""}`}
              onClick={() => selectTemplate(template)}
            >
              <div className="template-choice-top">
                <span className="template-layout-icon" style={{ borderColor: template.borderColor, color: template.accentColor }}>
                  <Palette size={17} />
                </span>
                <span className="template-choice-kind">{layoutLabels[template.layoutKey]}</span>
              </div>
              <h3>{template.name}</h3>
              <p>{template.description}</p>
              <TemplateMiniPreview template={template} />
              <div className="template-color-dots" aria-label={`${template.name} 颜色`}>
                <span style={{ backgroundColor: template.accentColor }} />
                <span style={{ backgroundColor: template.borderColor }} />
                <span style={{ backgroundColor: template.backgroundColor }} />
                <span style={{ backgroundColor: template.headingColor }} />
              </div>
            </button>
          ))}
        </div>

        <aside className="template-side-stack">
          <section className="panel-card template-edit-panel">
            <div className="panel-title-row">
              <div>
                <p className="eyebrow">模板细调</p>
                <h2>{selectedTemplate?.name || "当前模板"}</h2>
              </div>
            </div>
            <p className="muted-text">如需和客户品牌色更贴近，可以只调整颜色；版式类型保持不变，避免影响公众号复制效果。</p>
            {colorDraft ? (
              <div className="template-color-form">
                <ColorField label="主色" value={colorDraft.accentColor} onChange={(accentColor) => setColorDraft({ ...colorDraft, accentColor })} />
                <ColorField label="边框" value={colorDraft.borderColor} onChange={(borderColor) => setColorDraft({ ...colorDraft, borderColor })} />
                <ColorField label="背景" value={colorDraft.backgroundColor} onChange={(backgroundColor) => setColorDraft({ ...colorDraft, backgroundColor })} />
                <ColorField label="标题" value={colorDraft.headingColor} onChange={(headingColor) => setColorDraft({ ...colorDraft, headingColor })} />
                <Button loading={savingColors} onClick={saveColors}>{savingColors ? "正在保存" : "保存颜色调整"}</Button>
              </div>
            ) : null}
          </section>

          <section className="panel-card lan-use-card">
            <div className="lan-use-icon"><MonitorUp size={18} /></div>
            <h2>局域网使用</h2>
            <p>同一办公室网络内的电脑可以访问这台主机上的工作流。进入系统配置，打开“允许局域网电脑访问”，保存后重启服务，再让其他电脑访问：</p>
            <code>http://主机局域网IP:8773</code>
            <Button variant="soft" onClick={() => { window.location.hash = "/settings"; }}>去系统配置</Button>
          </section>
        </aside>
      </section>
    </div>
  );
}

function colorsFromTemplate(template: ArticleTemplate): ColorDraft {
  return {
    accentColor: template.accentColor,
    borderColor: template.borderColor,
    backgroundColor: template.backgroundColor,
    headingColor: template.headingColor
  };
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label>
      <span>{label}</span>
      <input type="color" value={value} onChange={(event) => onChange(event.target.value)} />
      <strong>{value}</strong>
    </label>
  );
}

function TemplateMiniPreview({ template }: { template: ArticleTemplate }) {
  if (template.layoutKey === "cards") {
    return (
      <div className="template-mini cards" style={{ backgroundColor: template.backgroundColor, borderColor: template.borderColor }}>
        <div style={{ backgroundColor: template.headingColor }}>
          <span style={{ backgroundColor: template.accentColor }} />
        </div>
        <i style={{ borderColor: template.accentColor }} />
        <i />
      </div>
    );
  }
  if (template.layoutKey === "report") {
    return (
      <div className="template-mini report" style={{ backgroundColor: template.backgroundColor, borderColor: template.borderColor }}>
        <b style={{ backgroundColor: template.accentColor }} />
        <i />
        <i />
      </div>
    );
  }
  if (template.layoutKey === "news") {
    return (
      <div className="template-mini news" style={{ backgroundColor: "#ffffff", borderColor: template.borderColor }}>
        <b style={{ backgroundColor: template.backgroundColor, borderColor: template.borderColor, color: template.accentColor }} />
        <i />
        <i />
      </div>
    );
  }
  return (
    <div className="template-mini brief" style={{ backgroundColor: template.backgroundColor, borderColor: template.borderColor }}>
      <b style={{ backgroundColor: template.accentColor }} />
      <i style={{ borderColor: template.accentColor }} />
      <i />
    </div>
  );
}
