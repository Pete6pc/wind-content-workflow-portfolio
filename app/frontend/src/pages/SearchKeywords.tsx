import { useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, RotateCcw, Save, Search, Trash2 } from "lucide-react";
import { apiClient } from "../api/client";
import type { ContentColumn, SearchKeyword, SearchKeywordColumn } from "../api/types";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Notice } from "../components/Notice";

type NoticeState = { tone: "success" | "danger" | "warning" | "info"; title: string; message: string } | null;

const emptyForm = {
  label: "",
  column: "weekly" as ContentColumn,
  query: "",
  domains: "",
  enabled: true
};

function domainsToText(domains: string[]) {
  return (domains || []).join("\n");
}

function textToDomains(value: string) {
  return value.split(/[\n,，;；\s]+/).map((item) => item.trim()).filter(Boolean);
}

export function SearchKeywords() {
  const [keywords, setKeywords] = useState<SearchKeyword[]>([]);
  const [columns, setColumns] = useState<SearchKeywordColumn[]>([]);
  const [drafts, setDrafts] = useState<Record<string, SearchKeyword & { domainsText: string }>>({});
  const [form, setForm] = useState(emptyForm);
  const [columnFilter, setColumnFilter] = useState<ContentColumn | "all">("all");
  const [notice, setNotice] = useState<NoticeState>(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState(false);

  const load = async () => {
    setLoading(true);
    const result = await apiClient.listSearchKeywords();
    if (result.ok && result.data) {
      setKeywords(result.data.keywords);
      setColumns(result.data.columns);
      setDrafts(Object.fromEntries(result.data.keywords.map((keyword) => [
        keyword.id,
        { ...keyword, domainsText: domainsToText(keyword.domains) }
      ])));
    } else {
      setNotice({ tone: "danger", title: "读取失败", message: result.error ?? "无法读取搜索关键词" });
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    return columnFilter === "all" ? keywords : keywords.filter((item) => item.column === columnFilter);
  }, [keywords, columnFilter]);

  const summary = useMemo(() => ({
    total: keywords.length,
    enabled: keywords.filter((item) => item.enabled).length,
    columns: new Set(keywords.map((item) => item.column)).size
  }), [keywords]);

  const create = async () => {
    setCreating(true);
    const result = await apiClient.createSearchKeyword({
      label: form.label,
      column: form.column,
      query: form.query,
      domains: textToDomains(form.domains),
      enabled: form.enabled
    });
    if (result.ok) {
      setNotice({ tone: "success", title: "已新增关键词", message: form.label || form.query });
      setForm(emptyForm);
      await load();
    } else {
      setNotice({ tone: "danger", title: "新增失败", message: result.error ?? "请检查关键词内容" });
    }
    setCreating(false);
  };

  const save = async (keywordId: string) => {
    const draft = drafts[keywordId];
    if (!draft) return;
    setSavingId(keywordId);
    const result = await apiClient.updateSearchKeyword(keywordId, {
      label: draft.label,
      column: draft.column,
      query: draft.query,
      domains: textToDomains(draft.domainsText),
      enabled: draft.enabled
    });
    if (result.ok) {
      setNotice({ tone: "success", title: "已保存关键词", message: draft.label });
      await load();
    } else {
      setNotice({ tone: "danger", title: "保存失败", message: result.error ?? "请检查输入内容" });
    }
    setSavingId(null);
  };

  const remove = async (keywordId: string) => {
    const target = keywords.find((item) => item.id === keywordId);
    if (!target) return;
    if (!window.confirm(`确定删除“${target.label}”吗？`)) return;
    setSavingId(keywordId);
    const result = await apiClient.deleteSearchKeyword(keywordId);
    if (result.ok) {
      setNotice({ tone: "success", title: "已删除关键词", message: target.label });
      await load();
    } else {
      setNotice({ tone: "danger", title: "删除失败", message: result.error ?? "无法删除该关键词" });
    }
    setSavingId(null);
  };

  const reset = async () => {
    if (!window.confirm("确定恢复默认搜索关键词吗？当前自定义关键词会被默认版本覆盖。")) return;
    setResetting(true);
    const result = await apiClient.resetSearchKeywords();
    if (result.ok) {
      setNotice({ tone: "success", title: "已恢复默认关键词", message: "下次采集公开信息时生效。" });
      await load();
    } else {
      setNotice({ tone: "danger", title: "恢复失败", message: result.error ?? "无法恢复默认关键词" });
    }
    setResetting(false);
  };

  const updateDraft = (keywordId: string, patch: Partial<SearchKeyword & { domainsText: string }>) => {
    setDrafts((current) => ({ ...current, [keywordId]: { ...current[keywordId], ...patch } }));
  };

  return (
    <div className="page-stack keywords-page">
      <section className="toolbar-row">
        <div>
          <p className="eyebrow">Search keywords</p>
          <h2>搜索关键词</h2>
          <p>维护公开搜索使用的关键词组。保存后，下次点击“采集公开信息”会直接使用新的关键词。</p>
        </div>
        <div className="toolbar-actions">
          <Button icon={<RefreshCw size={15} />} loading={loading} onClick={load}>{loading ? "正在刷新" : "刷新"}</Button>
          <Button icon={<RotateCcw size={15} />} variant="soft" loading={resetting} onClick={reset}>{resetting ? "正在恢复" : "恢复默认"}</Button>
        </div>
      </section>

      {notice ? <Notice tone={notice.tone} title={notice.title} message={notice.message} /> : null}

      <section className="keyword-summary-grid">
        <div><strong>{summary.total}</strong><span>关键词组</span></div>
        <div><strong>{summary.enabled}</strong><span>已启用</span></div>
        <div><strong>{summary.columns}</strong><span>覆盖栏目</span></div>
      </section>

      <section className="panel-card keyword-create-card">
        <div className="panel-title-row">
          <div>
            <p className="eyebrow">新增关键词</p>
            <h2>新增一组搜索关键词</h2>
          </div>
          <Button icon={<Plus size={15} />} variant="primary" loading={creating} onClick={create}>{creating ? "正在新增" : "新增关键词"}</Button>
        </div>
        <div className="keyword-form-grid">
          <label className="form-field"><span>名称</span><input value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} placeholder="例如：风电后市场" /></label>
          <label className="form-field"><span>栏目</span><select value={form.column} onChange={(event) => setForm({ ...form, column: event.target.value as ContentColumn })}>{columns.map((column) => <option key={column.value} value={column.value}>{column.label}</option>)}</select></label>
          <label className="form-field keyword-query-field"><span>搜索关键词</span><textarea value={form.query} onChange={(event) => setForm({ ...form, query: event.target.value })} placeholder="输入关键词，建议用空格分隔" /></label>
          <label className="form-field"><span>限定网站（可选）</span><textarea value={form.domains} onChange={(event) => setForm({ ...form, domains: event.target.value })} placeholder="每行一个域名，例如 cweea.com.cn" /></label>
          <label className="switch-line"><input type="checkbox" checked={form.enabled} onChange={(event) => setForm({ ...form, enabled: event.target.checked })} /><span>启用这组关键词</span></label>
        </div>
      </section>

      <section className="panel-card keyword-list-card">
        <div className="panel-title-row">
          <div>
            <p className="eyebrow">当前关键词</p>
            <h2>{filtered.length} 组</h2>
          </div>
          <label className="compact-filter"><Search size={15} /><select value={columnFilter} onChange={(event) => setColumnFilter(event.target.value as ContentColumn | "all")}>
            <option value="all">全部栏目</option>
            {columns.map((column) => <option key={column.value} value={column.value}>{column.label}</option>)}
          </select></label>
        </div>

        {loading ? <div className="hero-skeleton" /> : filtered.length ? (
          <div className="keyword-list">
            {filtered.map((keyword) => {
              const draft = drafts[keyword.id];
              if (!draft) return null;
              return (
                <article className={`keyword-row ${draft.enabled ? "" : "disabled"}`} key={keyword.id}>
                  <div className="keyword-row-head">
                    <label className="switch-line"><input type="checkbox" checked={draft.enabled} onChange={(event) => updateDraft(keyword.id, { enabled: event.target.checked })} /><span>{draft.enabled ? "已启用" : "已停用"}</span></label>
                    <div className="keyword-row-actions">
                      <Button size="sm" icon={<Save size={14} />} loading={savingId === keyword.id} onClick={() => save(keyword.id)}>保存</Button>
                      <Button size="sm" variant="danger" icon={<Trash2 size={14} />} loading={savingId === keyword.id} onClick={() => remove(keyword.id)}>删除</Button>
                    </div>
                  </div>
                  <div className="keyword-edit-grid">
                    <label className="form-field"><span>名称</span><input value={draft.label} onChange={(event) => updateDraft(keyword.id, { label: event.target.value })} /></label>
                    <label className="form-field"><span>栏目</span><select value={draft.column} onChange={(event) => updateDraft(keyword.id, { column: event.target.value as ContentColumn })}>{columns.map((column) => <option key={column.value} value={column.value}>{column.label}</option>)}</select></label>
                    <label className="form-field keyword-query-field"><span>搜索关键词</span><textarea value={draft.query} onChange={(event) => updateDraft(keyword.id, { query: event.target.value })} /></label>
                    <label className="form-field"><span>限定网站</span><textarea value={draft.domainsText} onChange={(event) => updateDraft(keyword.id, { domainsText: event.target.value })} placeholder="可为空；每行一个域名" /></label>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState title="暂无关键词" description="可以先新增一组关键词，或恢复默认关键词。" />
        )}
      </section>
    </div>
  );
}
