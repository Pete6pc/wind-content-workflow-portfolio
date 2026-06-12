import type {
  ApiResult,
  AppConfig,
  Article,
  ArticleDraft,
  ArticleTemplate,
  Candidate,
  CollectRequest,
  ContentColumn,
  Dashboard,
  ExportMaterial,
  GenerateArticleRequest,
  Health,
  ListCandidatesQuery,
  ListSourcesQuery,
  MaterialExportFormat,
  SaveConfigRequest,
  SearchKeyword,
  SearchKeywordColumn,
  Source,
  SourceType,
  Task,
  TaskStatus,
  TaskType
} from "./types";

type ApiEnvelope<T> = {
  ok: boolean;
  data?: T;
  error?: string;
};

const ok = <T,>(data: T): ApiResult<T> => ({ ok: true, data });
const fail = <T,>(error: unknown): ApiResult<T> => ({
  ok: false,
  error: error instanceof Error ? error.message : String(error || "请求失败")
});

function normalizeArticle(article: Article): Article {
  const files = article.files || {};
  const desktopArticleHtml = files.desktopFiles?.articleHtml || files.articleHtml || files.sourceHtml || "";
  return {
    ...article,
    files: {
      ...files,
      previewHtml: files.previewHtml || desktopArticleHtml,
      sourceHtml: files.sourceHtml || desktopArticleHtml,
      reviewMarkdown: files.reviewMarkdown || "当前版本只输出一篇 HTML 文件。",
      sourcesMarkdown: files.sourcesMarkdown || "来源已写入 HTML 正文。"
    }
  };
}

async function requestData<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...(options.headers || {})
    }
  });
  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok || !payload.ok) {
    throw new Error(payload.error || `请求失败：HTTP ${response.status}`);
  }
  return payload.data as T;
}

async function requestResult<T>(path: string, options: RequestInit = {}): Promise<ApiResult<T>> {
  try {
    return ok(await requestData<T>(path, options));
  } catch (error) {
    return fail(error);
  }
}

function queryString(params: Record<string, unknown>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "" || value === "all") continue;
    query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

export const apiClient = {
  async getHealth(): Promise<Health> {
    const response = await fetch("/api/health", { headers: { "Cache-Control": "no-store" } });
    if (!response.ok) throw new Error(`健康检查失败：HTTP ${response.status}`);
    return response.json();
  },

  getDashboard(): Promise<ApiResult<Dashboard>> {
    return requestResult<Dashboard>("/api/dashboard");
  },

  getConfig(): Promise<ApiResult<AppConfig>> {
    return requestResult<AppConfig>("/api/config");
  },

  saveConfig(input: SaveConfigRequest): Promise<ApiResult<{ saved: boolean; config: AppConfig }>> {
    return requestResult<{ saved: boolean; config: AppConfig }>("/api/config", {
      method: "PUT",
      body: JSON.stringify(input)
    });
  },

  testModel(input: { apiBase?: string; model?: string; apiKey?: string }): Promise<ApiResult<{ connected: boolean; model: string; message: string }>> {
    return requestResult<{ connected: boolean; model: string; message: string }>("/api/model/test", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },

  testTavily(input: { tavilyApiKey?: string; tavilyEnabled?: boolean; tavilySearchDepth?: "basic" | "advanced"; tavilyMaxResults?: number }): Promise<ApiResult<{ connected: boolean; resultCount: number; message: string }>> {
    return requestResult<{ connected: boolean; resultCount: number; message: string }>("/api/research/tavily/test", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },

  openOutputFolder(): Promise<ApiResult<{ dir: string }>> {
    return requestResult<{ dir: string }>("/api/output/open-folder", { method: "POST" });
  },

  listSources(query: ListSourcesQuery = {}): Promise<ApiResult<{ sources: Source[] }>> {
    return requestResult<{ sources: Source[] }>(`/api/sources${queryString(query)}`);
  },

  listTemplates(): Promise<ApiResult<{ templates: ArticleTemplate[] }>> {
    return requestResult<{ templates: ArticleTemplate[] }>("/api/templates");
  },

  updateTemplate(id: string, patch: Partial<ArticleTemplate>): Promise<ApiResult<{ template: ArticleTemplate }>> {
    return requestResult<{ template: ArticleTemplate }>(`/api/templates/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch)
    });
  },

  createSource(input: Omit<Source, "id" | "lastStatus"> & { lastStatus?: Source["lastStatus"] }): Promise<ApiResult<{ source: Source }>> {
    return requestResult<{ source: Source }>("/api/sources", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },

  updateSource(id: string, patch: Partial<Source>): Promise<ApiResult<{ source: Source }>> {
    return requestResult<{ source: Source }>(`/api/sources/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch)
    });
  },

  async deleteSource(id: string): Promise<ApiResult<{ source?: Source }>> {
    return requestResult<{ source?: Source }>(`/api/sources/${encodeURIComponent(id)}`, { method: "DELETE" });
  },

  checkSource(id: string): Promise<ApiResult<{ source: Source; task: Task }>> {
    return requestResult<{ source: Source; task: Task }>(`/api/sources/${encodeURIComponent(id)}/check`, { method: "POST" });
  },

  checkAllSources(): Promise<ApiResult<{ task: Task; results: Source[] }>> {
    return requestResult<{ task: Task; results: Source[] }>("/api/sources/check-all", { method: "POST" });
  },

  listSearchKeywords(): Promise<ApiResult<{ keywords: SearchKeyword[]; columns: SearchKeywordColumn[] }>> {
    return requestResult<{ keywords: SearchKeyword[]; columns: SearchKeywordColumn[] }>("/api/search-keywords");
  },

  createSearchKeyword(input: Omit<SearchKeyword, "id">): Promise<ApiResult<{ keyword: SearchKeyword }>> {
    return requestResult<{ keyword: SearchKeyword }>("/api/search-keywords", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },

  updateSearchKeyword(id: string, patch: Partial<SearchKeyword>): Promise<ApiResult<{ keyword: SearchKeyword }>> {
    return requestResult<{ keyword: SearchKeyword }>(`/api/search-keywords/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch)
    });
  },

  deleteSearchKeyword(id: string): Promise<ApiResult<{ deleted: boolean }>> {
    return requestResult<{ deleted: boolean }>(`/api/search-keywords/${encodeURIComponent(id)}`, { method: "DELETE" });
  },

  resetSearchKeywords(): Promise<ApiResult<{ keywords: SearchKeyword[] }>> {
    return requestResult<{ keywords: SearchKeyword[] }>("/api/search-keywords/reset", { method: "POST" });
  },

  listCandidates(query: ListCandidatesQuery = {}): Promise<ApiResult<{ candidates: Candidate[] }>> {
    return requestResult<{ candidates: Candidate[] }>(`/api/candidates${queryString(query)}`);
  },

  previewMaterialExport(query: { days?: number; startDate?: string; endDate?: string; limit?: number }): Promise<ApiResult<{ materials: ExportMaterial[]; count: number }>> {
    return requestResult<{ materials: ExportMaterial[]; count: number }>(`/api/material-exports/preview${queryString(query)}`);
  },

  exportMaterials(input: { format: MaterialExportFormat; days?: number; startDate?: string; endDate?: string; limit?: number }): Promise<ApiResult<{ fileName: string; filePath: string; count: number; materials: ExportMaterial[] }>> {
    return requestResult<{ fileName: string; filePath: string; count: number; materials: ExportMaterial[] }>("/api/material-exports", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },

  createManualCandidate(input: Partial<Candidate> & { title: string; sourceName: string; autoFetchUrl?: boolean }): Promise<ApiResult<{ candidate: Candidate }>> {
    return requestResult<{ candidate: Candidate }>("/api/candidates/manual", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },

  fetchCandidateFromUrl(input: { url: string; sourceName?: string; sourceType?: string; column?: string }): Promise<ApiResult<{ material: Partial<Candidate> }>> {
    return requestResult<{ material: Partial<Candidate> }>("/api/candidates/fetch-url", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },

  createCandidateFromUrl(input: { url: string; sourceType?: SourceType; column?: ContentColumn; selected?: boolean }): Promise<ApiResult<{ candidate: Candidate }>> {
    return requestResult<{ candidate: Candidate }>("/api/candidates/import-url", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },

  updateCandidate(id: string, patch: Partial<Candidate>): Promise<ApiResult<{ candidate: Candidate }>> {
    return requestResult<{ candidate: Candidate }>(`/api/candidates/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch)
    });
  },

  bulkUpdateCandidates(ids: string[], patch: Partial<Candidate>): Promise<ApiResult<{ updated: Candidate[] }>> {
    return requestResult<{ updated: Candidate[] }>("/api/candidates/bulk-update", {
      method: "POST",
      body: JSON.stringify({ ids, patch })
    });
  },

  async collectCandidates(input: CollectRequest): Promise<ApiResult<{ task: Task; added: number; updated: number; failedSources: Source[]; alreadyRunning?: boolean }>> {
    const result = await requestResult<{
      task: Task;
      added: number;
      updated: number;
      failedSources: Array<{ sourceName?: string; name?: string; message?: string }>;
      manualSources?: Array<{ sourceName?: string; name?: string; message?: string }>;
      fallbackSources?: Array<{ sourceName?: string; name?: string; message?: string }>;
      tavilyCandidateCount?: number;
      alreadyRunning?: boolean;
    }>("/api/tasks/collect", {
      method: "POST",
      body: JSON.stringify(input)
    });
    if (!result.ok || !result.data) return result as ApiResult<{ task: Task; added: number; updated: number; failedSources: Source[]; alreadyRunning?: boolean }>;
    const failedSources = [...(result.data.failedSources || []), ...(result.data.manualSources || [])].map((source, index) => ({
      id: `collect_issue_${index}`,
      name: source.name || source.sourceName || "需处理信源",
      url: "",
      type: "manual",
      defaultColumn: input.column,
      crawlMethod: "manual",
      riskLevel: "medium",
      enabled: true,
      lastStatus: "manual_required",
      lastMessage: source.message
    })) as Source[];
    return ok({ task: result.data.task, added: result.data.added, updated: result.data.updated, failedSources, alreadyRunning: result.data.alreadyRunning });
  },

  listTasks(query: { type?: TaskType | "all"; status?: TaskStatus | "all"; limit?: number } = {}): Promise<ApiResult<{ tasks: Task[] }>> {
    return requestResult<{ tasks: Task[] }>(`/api/tasks${queryString(query)}`);
  },

  retryTask(id: string): Promise<ApiResult<{ task: Task }>> {
    return requestResult<{ task: Task }>(`/api/tasks/${encodeURIComponent(id)}/retry`, { method: "POST" });
  },

  async generateArticle(input: GenerateArticleRequest): Promise<ApiResult<{ article: Article }>> {
    const result = await requestResult<{ article: Article }>("/api/articles/generate", {
      method: "POST",
      body: JSON.stringify(input)
    });
    if (result.ok && result.data) return ok({ article: normalizeArticle(result.data.article) });
    return result;
  },

  listDrafts(query: { mode?: string } = {}): Promise<ApiResult<{ drafts: ArticleDraft[] }>> {
    return requestResult<{ drafts: ArticleDraft[] }>(`/api/drafts${queryString(query)}`);
  },

  createArticleSkeleton(input: GenerateArticleRequest): Promise<ApiResult<{ draft: ArticleDraft }>> {
    return requestResult<{ draft: ArticleDraft }>("/api/drafts/skeleton", {
      method: "POST",
      body: JSON.stringify(input)
    });
  },

  updateArticleDraft(id: string, patch: Partial<ArticleDraft>): Promise<ApiResult<{ draft: ArticleDraft }>> {
    return requestResult<{ draft: ArticleDraft }>(`/api/drafts/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch)
    });
  },

  addDraftSection(id: string, input: { title: string; column: string; type?: string; content?: string; candidateIds?: string[] }): Promise<ApiResult<{ draft: ArticleDraft }>> {
    return requestResult<{ draft: ArticleDraft }>(`/api/drafts/${encodeURIComponent(id)}/sections`, {
      method: "POST",
      body: JSON.stringify(input)
    });
  },

  updateDraftSection(id: string, sectionId: string, patch: Record<string, unknown>): Promise<ApiResult<{ draft: ArticleDraft }>> {
    return requestResult<{ draft: ArticleDraft }>(`/api/drafts/${encodeURIComponent(id)}/sections/${encodeURIComponent(sectionId)}`, {
      method: "PATCH",
      body: JSON.stringify(patch)
    });
  },

  deleteDraftSection(id: string, sectionId: string): Promise<ApiResult<{ draft: ArticleDraft }>> {
    return requestResult<{ draft: ArticleDraft }>(`/api/drafts/${encodeURIComponent(id)}/sections/${encodeURIComponent(sectionId)}`, {
      method: "DELETE"
    });
  },

  generateDraftSection(id: string, sectionId: string, input: { fallbackMode?: "local_fallback" | "strict" } = {}): Promise<ApiResult<{ draft: ArticleDraft }>> {
    return requestResult<{ draft: ArticleDraft }>(`/api/drafts/${encodeURIComponent(id)}/sections/${encodeURIComponent(sectionId)}/generate`, {
      method: "POST",
      body: JSON.stringify(input)
    });
  },

  async exportDraft(id: string): Promise<ApiResult<{ article: Article }>> {
    const result = await requestResult<{ article: Article }>(`/api/drafts/${encodeURIComponent(id)}/export`, {
      method: "POST"
    });
    if (result.ok && result.data) return ok({ article: normalizeArticle(result.data.article) });
    return result;
  },

  async fixArticle(id: string, reason?: string): Promise<ApiResult<{ article: Article; fixed: boolean; message: string }>> {
    const result = await requestResult<{ article: Article; fixed: boolean; message: string }>(`/api/articles/${encodeURIComponent(id)}/fix`, {
      method: "POST",
      body: JSON.stringify({ reason })
    });
    if (result.ok && result.data) return ok({ ...result.data, article: normalizeArticle(result.data.article) });
    return result;
  },

  async listArticles(): Promise<ApiResult<{ articles: Article[] }>> {
    const result = await requestResult<{ articles: Article[] }>("/api/articles");
    if (result.ok && result.data) return ok({ articles: result.data.articles.map(normalizeArticle) });
    return result;
  },

  async getLatestOutput(): Promise<ApiResult<{ article: Article; files: Article["files"] }>> {
    const result = await requestResult<{ article: Article | null; files: Article["files"] | null }>("/api/outputs/latest");
    if (!result.ok || !result.data) return result as ApiResult<{ article: Article; files: Article["files"] }>;
    if (!result.data.article) return fail("还没有生成文章。");
    const article = normalizeArticle(result.data.article);
    return ok({ article, files: article.files });
  }
};
