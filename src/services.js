import fs from "node:fs/promises";
import path from "node:path";
import net from "node:net";
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { scoreCandidatesWithAgent } from "./agents/candidateScoringAgent.js";
import { writeArticleWithAgent } from "./agents/articleWriterAgent.js";
import { qualityCheckArticleWithAgent } from "./agents/qualityCheckAgent.js";
import { DEFAULT_SEARCH_KEYWORDS_PATH, EXPORTS_DIR, ROOT, SEARCH_KEYWORDS_PATH, desktopOutputDir } from "./paths.js";
import { loadConfig, publicConfig, saveConfig } from "./config.js";
import {
  articleDraftFromRow,
  articleFromRow,
  articleTemplateFromRow,
  bool,
  candidateFromRow,
  counts,
  finishTask,
  getDb,
  insertTask,
  sourceFromRow,
  taskFromRow,
  toJson,
  updateTaskProgress
} from "./db.js";
import {
  escapeHtml,
  fromJson,
  id,
  normalizeTitle,
  nowIso,
  ok,
  safeFileName,
  stamp,
  stripHtml,
  todaySlug
} from "./utils.js";

const SOURCE_EXCERPT_LIMIT = 3000;
const MODEL_TIMEOUT_MS = 180000;
const TAVILY_TIMEOUT_MS = 45000;
const TAVILY_API_URL = "https://api.tavily.com/search";
const MAX_FETCH_BYTES = 3 * 1024 * 1024;
const WEEKLY_WINDOW_DAYS = 7;
const WEEKLY_WINDOW_MS = WEEKLY_WINDOW_DAYS * 24 * 60 * 60 * 1000;
const DETAIL_ENRICH_LIMIT = 8;
const TRUSTED_TAVILY_DOMAINS = [
  "nea.gov.cn",
  "ndrc.gov.cn",
  "cweea.com.cn",
  "cnenergynews.cn",
  "fd.bjx.com.cn",
  "mwind.in-en.com",
  "ggzy.gov.cn",
  "cebpubservice.com",
  "std.samr.gov.cn",
  "openstd.samr.gov.cn",
  "samr.gov.cn",
  "miit.gov.cn"
];

const CONTENT_COLUMNS = [
  "weekly",
  "member_updates",
  "policy_standard",
  "projects",
  "reports",
  "events",
  "industry_chain",
  "international"
];

const COLUMN_LABELS = {
  weekly: "行业周报",
  member_updates: "会员单位动态",
  policy_standard: "政策标准",
  projects: "项目招投标",
  reports: "技术报告",
  events: "会议活动",
  industry_chain: "产业链动态",
  international: "国际动态"
};

let activeCollectTaskId = null;
const MODEL_API_HOST_ALLOWLIST = [
  "api.deepseek.com",
  "api.openai.com"
];

function appError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function normalizeKeywordDomain(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    return new URL(raw.includes("://") ? raw : `https://${raw}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return raw.replace(/^https?:\/\//i, "").replace(/^www\./, "").split("/")[0].toLowerCase();
  }
}

function normalizeSearchKeyword(input = {}, index = 0) {
  const column = CONTENT_COLUMNS.includes(input.column) ? input.column : "weekly";
  const query = String(input.query || "").trim().replace(/\s+/g, " ");
  if (!query) throw appError("搜索关键词不能为空。");
  const label = String(input.label || "").trim() || `${COLUMN_LABELS[column] || "搜索"} ${index + 1}`;
  const domains = Array.isArray(input.domains)
    ? input.domains.map(normalizeKeywordDomain).filter(Boolean)
    : String(input.domains || "").split(/[\n,，;；\s]+/).map(normalizeKeywordDomain).filter(Boolean);
  return {
    id: String(input.id || id("kw")).trim(),
    label,
    query,
    domains: [...new Set(domains)].slice(0, 40),
    column,
    enabled: input.enabled !== false
  };
}

async function readJsonFile(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

async function defaultSearchKeywords() {
  const fromFile = await readJsonFile(DEFAULT_SEARCH_KEYWORDS_PATH, null);
  if (Array.isArray(fromFile) && fromFile.length) {
    return fromFile.map((item, index) => normalizeSearchKeyword(item, index));
  }
  return [
    normalizeSearchKeyword({
      id: "weekly_overview",
      label: "周报综合",
      query: "本周 风电装备 风电机组 风电叶片 齿轮箱 变流器 主轴轴承 政策 标准 项目 招标",
      domains: TRUSTED_TAVILY_DOMAINS,
      column: "weekly"
    })
  ];
}

async function loadSearchKeywords() {
  const fallback = await defaultSearchKeywords();
  const saved = await readJsonFile(SEARCH_KEYWORDS_PATH, null);
  const source = Array.isArray(saved) && saved.length ? saved : fallback;
  const normalized = source.map((item, index) => normalizeSearchKeyword(item, index));
  if (!Array.isArray(saved) || !saved.length) await saveSearchKeywords(normalized);
  return normalized;
}

async function saveSearchKeywords(keywords) {
  await fs.mkdir(path.dirname(SEARCH_KEYWORDS_PATH), { recursive: true });
  await fs.writeFile(SEARCH_KEYWORDS_PATH, `${JSON.stringify(keywords, null, 2)}\n`, "utf8");
}

export async function listSearchKeywords() {
  const keywords = await loadSearchKeywords();
  return {
    keywords,
    columns: CONTENT_COLUMNS.map((value) => ({ value, label: COLUMN_LABELS[value] || value }))
  };
}

export async function createSearchKeyword(body = {}) {
  const keywords = await loadSearchKeywords();
  const keyword = normalizeSearchKeyword({ ...body, id: id("kw") }, keywords.length);
  keywords.push(keyword);
  await saveSearchKeywords(keywords);
  return keyword;
}

export async function patchSearchKeyword(keywordId, patch = {}) {
  const keywords = await loadSearchKeywords();
  const index = keywords.findIndex((item) => item.id === keywordId);
  if (index < 0) throw appError("搜索关键词不存在。", 404);
  keywords[index] = normalizeSearchKeyword({ ...keywords[index], ...patch, id: keywordId }, index);
  await saveSearchKeywords(keywords);
  return keywords[index];
}

export async function deleteSearchKeyword(keywordId) {
  const keywords = await loadSearchKeywords();
  const next = keywords.filter((item) => item.id !== keywordId);
  if (next.length === keywords.length) throw appError("搜索关键词不存在。", 404);
  await saveSearchKeywords(next);
  return { deleted: true };
}

export async function resetSearchKeywords() {
  const keywords = await defaultSearchKeywords();
  await saveSearchKeywords(keywords);
  return { keywords };
}

function assertAllowedModelApiBase(value) {
  let parsed;
  try {
    parsed = new URL(String(value || "").trim());
  } catch {
    throw appError("API Base 格式无效，请填写 https://api.deepseek.com/v1 这类地址。");
  }
  if (parsed.protocol !== "https:") {
    throw appError("API Base 必须使用 https。");
  }
  const host = parsed.hostname.toLowerCase();
  if (!MODEL_API_HOST_ALLOWLIST.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
    throw appError("当前版本仅允许 DeepSeek 或 OpenAI 官方兼容接口地址。");
  }
}

function validateSourceUrl(value, crawlMethod = "fetch") {
  const raw = String(value || "").trim();
  if (!raw) throw appError("信源名称和 URL 不能为空。");
  if (raw === "about:manual") return raw;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw appError("信源 URL 格式无效，请填写完整的 http/https 地址。");
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw appError("信源 URL 只支持 http 或 https。");
  }
  if (isPrivateHost(parsed.hostname)) {
    throw appError("信源 URL 不能指向本机、内网或保留地址。");
  }
  if (crawlMethod === "manual") return parsed.toString();
  return parsed.toString();
}

function isPrivateHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const parts = host.split(".").map(Number);
    const [a, b] = parts;
    return a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a === 0;
  }
  if (ipVersion === 6) {
    return host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80");
  }
  return false;
}

function assertSafeOutputDir(dir) {
  const resolved = path.resolve(String(dir || ""));
  const relativeRoot = path.relative(ROOT, resolved);
  const insideProject = relativeRoot === "" || (!relativeRoot.startsWith("..") && !path.isAbsolute(relativeRoot));
  if (insideProject || resolved === path.parse(resolved).root || /^\\\\/.test(resolved)) {
    throw appError("输出目录不能放在系统根目录、项目源码目录或网络路径。");
  }
  if (/\\(Windows|Program Files|Program Files \(x86\))\\/i.test(`${resolved}\\`)) {
    throw appError("输出目录不能设置为系统目录。");
  }
}

export async function dashboard() {
  const d = getDb();
  const sources = d.prepare("SELECT * FROM sources WHERE deletedAt IS NULL").all().map(sourceFromRow);
  const recentTasks = d.prepare("SELECT * FROM tasks ORDER BY startedAt DESC LIMIT 8").all().map(taskFromRow);
  const recentArticles = d.prepare("SELECT * FROM articles ORDER BY createdAt DESC LIMIT 5").all().map(articleFromRow);
  const stats = {
    sourcesTotal: sources.length,
    sourcesOk: sources.filter((s) => s.lastStatus === "ok").length,
    sourcesFailed: sources.filter((s) => s.lastStatus === "failed").length,
    manualRequired: sources.filter((s) => s.lastStatus === "manual_required" || s.crawlMethod === "manual").length,
    candidatesTotal: d.prepare("SELECT COUNT(*) AS count FROM candidates").get().count,
    selectedTotal: d.prepare("SELECT COUNT(*) AS count FROM candidates WHERE selected = 1").get().count,
    pendingReviewTotal: d.prepare("SELECT COUNT(*) AS count FROM candidates WHERE reviewStatus = 'pending'").get().count,
    articlesTotal: d.prepare("SELECT COUNT(*) AS count FROM articles").get().count
  };
  return { stats, recentTasks, recentArticles, sourceHealth: sources.slice(0, 12) };
}

export async function getPublicConfig() {
  return publicConfig(await loadConfig());
}

export async function updateConfig(body) {
  const currentConfig = await loadConfig();
  const requestedConfig = body.config || {};
  assertSafeOutputDir(desktopOutputDir({ ...currentConfig, ...requestedConfig }));
  if (requestedConfig.model?.apiBase) assertAllowedModelApiBase(requestedConfig.model.apiBase);
  const config = await saveConfig(requestedConfig, {
    clearApiKey: Boolean(body.clearApiKey),
    clearTavilyKey: Boolean(body.clearTavilyKey)
  });
  await fs.mkdir(desktopOutputDir(config), { recursive: true });
  return { saved: true, config: publicConfig(config) };
}

export async function testModel(body = {}) {
  const config = await loadConfig();
  const apiBase = String(body.apiBase || config.model?.apiBase || "").replace(/\/+$/, "");
  const model = String(body.model || config.model?.model || "");
  const apiKey = String(body.apiKey || config.model?.apiKey || "");
  if (!apiBase || !model || !apiKey) {
    const error = new Error("请先填写 API Base、模型名和 API Key。");
    error.statusCode = 400;
    throw error;
  }
  assertAllowedModelApiBase(apiBase);
  const text = await callChatCompletion(
    { apiBase, model, apiKey, temperature: 0 },
    [
      { role: "system", content: "你是接口连通性测试助手，只返回简短中文。" },
      { role: "user", content: "请回复：模型连接正常" }
    ],
    30000
  );
  return { connected: true, model, message: text.slice(0, 80) || "模型连接正常" };
}

export async function testTavily(body = {}) {
  const config = await loadConfig();
  const research = {
    ...(config.research || {}),
    ...(body || {})
  };
  const apiKey = String(body.tavilyApiKey || config.research?.tavilyApiKey || process.env.TAVILY_API_KEY || "").trim();
  if (!apiKey) {
    const error = new Error("请先填写 Tavily API Key。");
    error.statusCode = 400;
    throw error;
  }
  const payload = await tavilySearch(
    apiKey,
    {
      label: "连接测试",
      query: "风能装备 行业动态 政策 标准",
      domains: ["cweea.com.cn", "nea.gov.cn", "ndrc.gov.cn", "cnenergynews.cn"]
    },
    {
      ...research,
      tavilyMaxResults: Math.min(Number(research.tavilyMaxResults || 3), 3)
    }
  );
  const resultCount = Array.isArray(payload.results) ? payload.results.length : 0;
  return {
    connected: true,
    resultCount,
    message: resultCount ? `Tavily 连接正常，测试返回 ${resultCount} 条结果。` : "Tavily 连接正常，但本次测试没有返回结果。"
  };
}

export function listArticleTemplates(filters = {}) {
  let templates = getDb()
    .prepare(`
      SELECT * FROM article_templates
      ORDER BY enabled DESC,
        CASE id
          WHEN 'tpl_blue_brief' THEN 1
          WHEN 'tpl_steel_report' THEN 2
          WHEN 'tpl_clean_news' THEN 3
          WHEN 'tpl_deep_card' THEN 4
          ELSE 9
        END,
        name ASC
    `)
    .all()
    .map(articleTemplateFromRow);
  if (filters.enabled != null) templates = templates.filter((template) => template.enabled === (String(filters.enabled) === "true"));
  return templates;
}

export function getArticleTemplate(templateId = "tpl_blue_brief") {
  return articleTemplateFromRow(getDb().prepare("SELECT * FROM article_templates WHERE id = ?").get(templateId)) ||
    articleTemplateFromRow(getDb().prepare(`
      SELECT * FROM article_templates
      WHERE enabled = 1
      ORDER BY
        CASE id
          WHEN 'tpl_blue_brief' THEN 1
          WHEN 'tpl_steel_report' THEN 2
          WHEN 'tpl_clean_news' THEN 3
          WHEN 'tpl_deep_card' THEN 4
          ELSE 9
        END,
        name ASC
      LIMIT 1
    `).get());
}

export function patchArticleTemplate(templateId, patch = {}) {
  const current = getArticleTemplate(templateId);
  if (!current) throw appError("模板不存在。", 404);
  const next = {
    ...current,
    name: String(patch.name ?? current.name).trim() || current.name,
    description: String(patch.description ?? current.description).trim(),
    layoutKey: ["brief", "report", "news", "cards"].includes(patch.layoutKey) ? patch.layoutKey : current.layoutKey || "brief",
    accentColor: normalizeColor(patch.accentColor, current.accentColor),
    borderColor: normalizeColor(patch.borderColor, current.borderColor),
    backgroundColor: normalizeColor(patch.backgroundColor, current.backgroundColor),
    headingColor: normalizeColor(patch.headingColor, current.headingColor),
    enabled: patch.enabled == null ? current.enabled : Boolean(patch.enabled)
  };
  getDb().prepare(`
    UPDATE article_templates
    SET name = ?, description = ?, layoutKey = ?, accentColor = ?, borderColor = ?, backgroundColor = ?, headingColor = ?, enabled = ?, updatedAt = ?
    WHERE id = ?
  `).run(next.name, next.description, next.layoutKey, next.accentColor, next.borderColor, next.backgroundColor, next.headingColor, bool(next.enabled), nowIso(), templateId);
  return getArticleTemplate(templateId);
}

function normalizeColor(value, fallback) {
  const text = String(value || "").trim();
  return /^#[0-9a-f]{6}$/i.test(text) ? text : fallback;
}

export function listSources(filters = {}) {
  let sources = getDb().prepare("SELECT * FROM sources WHERE deletedAt IS NULL ORDER BY enabled DESC, name ASC").all().map(sourceFromRow);
  if (filters.type) sources = sources.filter((s) => s.type === filters.type);
  if (filters.column) sources = sources.filter((s) => s.defaultColumn === filters.column || filters.column === "weekly");
  if (filters.enabled != null) sources = sources.filter((s) => s.enabled === (String(filters.enabled) === "true"));
  if (filters.status) sources = sources.filter((s) => s.lastStatus === filters.status);
  return sources;
}

export function createSource(body) {
  const name = String(body.name || "").trim();
  const url = validateSourceUrl(body.url, body.crawlMethod || "fetch");
  if (!name || !url) {
    const error = new Error("信源名称和 URL 不能为空。");
    error.statusCode = 400;
    throw error;
  }
  const at = nowIso();
  const source = {
    id: id("src"),
    name,
    url,
    type: body.type || "industry_media",
    defaultColumn: body.defaultColumn || "weekly",
    crawlMethod: body.crawlMethod || "fetch",
    riskLevel: body.riskLevel || "medium",
    enabled: body.enabled !== false,
    notes: String(body.notes || "")
  };
  getDb().prepare(`
    INSERT INTO sources
      (id, name, url, type, defaultColumn, crawlMethod, riskLevel, enabled, notes, lastStatus, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unknown', ?, ?)
  `).run(source.id, source.name, source.url, source.type, source.defaultColumn, source.crawlMethod, source.riskLevel, bool(source.enabled), source.notes, at, at);
  return sourceFromRow(getDb().prepare("SELECT * FROM sources WHERE id = ?").get(source.id));
}

export function patchSource(sourceId, patch) {
  const current = getDb().prepare("SELECT * FROM sources WHERE id = ? AND deletedAt IS NULL").get(sourceId);
  if (!current) {
    const error = new Error("信源不存在。");
    error.statusCode = 404;
    throw error;
  }
  const next = { ...sourceFromRow(current), ...patch };
  next.url = validateSourceUrl(next.url, next.crawlMethod);
  getDb().prepare(`
    UPDATE sources
    SET name = ?, url = ?, type = ?, defaultColumn = ?, crawlMethod = ?, riskLevel = ?, enabled = ?, notes = ?, updatedAt = ?
    WHERE id = ?
  `).run(
    next.name,
    next.url,
    next.type,
    next.defaultColumn,
    next.crawlMethod,
    next.riskLevel,
    bool(next.enabled),
    next.notes || "",
    nowIso(),
    sourceId
  );
  return sourceFromRow(getDb().prepare("SELECT * FROM sources WHERE id = ?").get(sourceId));
}

export function deleteSource(sourceId) {
  getDb().prepare("UPDATE sources SET enabled = 0, deletedAt = ?, updatedAt = ? WHERE id = ?").run(nowIso(), nowIso(), sourceId);
  return { deleted: true };
}

export async function checkOneSource(sourceId) {
  const source = sourceFromRow(getDb().prepare("SELECT * FROM sources WHERE id = ? AND deletedAt IS NULL").get(sourceId));
  if (!source) {
    const error = new Error("信源不存在。");
    error.statusCode = 404;
    throw error;
  }
  const task = insertTask({
    id: id("task"),
    type: "source_check",
    status: "running",
    title: `检测信源：${source.name}`,
    message: "正在检测信源连通性",
    startedAt: nowIso(),
    progress: 10,
    meta: { sourceId }
  });
  try {
    const result = await checkSourceHealth(source);
    saveSourceHealth(source.id, result);
    const savedTask = finishTask(task.id, {
      status: "completed",
      message: result.message,
      resultSummary: result.message,
      meta: { sourceId, result }
    });
    return { source: sourceFromRow(getDb().prepare("SELECT * FROM sources WHERE id = ?").get(sourceId)), task: savedTask };
  } catch (error) {
    const result = { status: "failed", statusCode: null, message: error.message, itemCount: 0 };
    saveSourceHealth(source.id, result);
    const savedTask = finishTask(task.id, {
      status: "failed",
      message: "信源检测失败",
      error: error.message,
      resultSummary: error.message,
      meta: { sourceId, result }
    });
    return { source: sourceFromRow(getDb().prepare("SELECT * FROM sources WHERE id = ?").get(sourceId)), task: savedTask };
  }
}

export async function checkAllSources() {
  const task = insertTask({
    id: id("task"),
    type: "source_check",
    status: "running",
    title: "检测全部信源",
    message: "正在检测全部启用信源",
    startedAt: nowIso(),
    progress: 5,
    meta: {}
  });
  const sources = listSources({ enabled: "true" });
  const results = [];
  for (let index = 0; index < sources.length; index += 1) {
    const source = sources[index];
    updateTaskProgress(task.id, {
      progress: 8 + ((index / Math.max(sources.length, 1)) * 82),
      message: `正在检测信源（${index + 1}/${sources.length}）：${source.name}`,
      meta: { currentSource: source.name, checked: index, total: sources.length }
    });
    try {
      const result = await checkSourceHealth(source);
      saveSourceHealth(source.id, result);
      results.push({ sourceId: source.id, sourceName: source.name, ...result });
    } catch (error) {
      const result = { status: "failed", statusCode: null, message: error.message, itemCount: 0 };
      saveSourceHealth(source.id, result);
      results.push({ sourceId: source.id, sourceName: source.name, ...result });
    }
    updateTaskProgress(task.id, {
      progress: 8 + (((index + 1) / Math.max(sources.length, 1)) * 82),
      message: `已检测 ${index + 1}/${sources.length} 个信源`,
      meta: { checked: index + 1, total: sources.length }
    });
  }
  const fallback = results.filter((item) => item.status === "failed" && sourceCanUseSearchFallback(item.sourceName)).length;
  const failed = results.filter((item) => item.status === "failed" && !sourceCanUseSearchFallback(item.sourceName)).length;
  const savedTask = finishTask(task.id, {
    status: "completed",
    message: `信源检测完成：${sources.length - failed} 个可用，${fallback} 个使用搜索兜底，${failed} 个需维护`,
    resultSummary: `检测 ${sources.length} 个信源`,
    meta: { results }
  });
  return { task: savedTask, results };
}

async function checkSourceHealth(source) {
  if (source.crawlMethod === "manual" || source.url === "about:manual") {
    return { status: "manual_required", statusCode: null, message: "该信源需要人工录入或人工粘贴正文。", itemCount: 0 };
  }
  if (source.crawlMethod === "external") {
    return { status: "manual_required", statusCode: null, message: "该信源通过 Tavily 搜索兜底参与采集，不做普通网页直连检测。", itemCount: 0 };
  }
  const result = await fetchText(source.url, 15000);
  const text = result.text || "";
  const status = result.ok ? "ok" : "warning";
  const count = parseLinks(text, source.url).length;
  const title = stripHtml(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(text)?.[1] || "");
  return {
    status,
    statusCode: result.status,
    message: result.ok ? `HTTP ${result.status}，${title || "已获取页面"}` : `HTTP ${result.status}`,
    itemCount: count
  };
}

function saveSourceHealth(sourceId, result) {
  getDb().prepare(`
    UPDATE sources
    SET lastCheckedAt = ?, lastStatus = ?, lastStatusCode = ?, lastMessage = ?, lastItemCount = ?, updatedAt = ?
    WHERE id = ?
  `).run(nowIso(), result.status, result.statusCode ?? null, result.message, result.itemCount ?? 0, nowIso(), sourceId);
}

export function listCandidates(filters = {}) {
  if (filters.column === "weekly") pruneExpiredWeeklyCandidates();
  let rows = getDb().prepare("SELECT * FROM candidates ORDER BY selected DESC, collectedAt DESC, score DESC").all().map(candidateFromRow);
  if (filters.column) rows = rows.filter((c) => filters.column === "weekly" ? isWeeklyCandidateFresh(c) : c.column === filters.column);
  if (filters.selected != null) rows = rows.filter((c) => c.selected === (String(filters.selected) === "true"));
  if (filters.reviewStatus) rows = rows.filter((c) => c.reviewStatus === filters.reviewStatus);
  if (filters.status) rows = rows.filter((c) => c.status === filters.status);
  if (filters.q) {
    const q = String(filters.q).toLowerCase();
    rows = rows.filter((c) => `${c.title} ${c.summary} ${c.sourceName} ${c.tags.join(" ")}`.toLowerCase().includes(q));
  }
  return rows;
}

function oneSentenceSummary(value) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const first = text.split(/(?<=[。！？!?])\s*/)[0] || text;
  return first.length > 90 ? `${first.slice(0, 90)}...` : first;
}

function parseDateBoundary(value, fallback) {
  if (!value) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function materialExportRange(filters = {}) {
  const now = new Date();
  const days = Math.max(1, Math.min(Number(filters.days || 30), 365));
  const defaultStart = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const start = parseDateBoundary(filters.startDate, defaultStart);
  const end = parseDateBoundary(filters.endDate, now);
  end.setHours(23, 59, 59, 999);
  return { start, end, days };
}

function selectedMaterialsForExport(filters = {}) {
  const { start, end } = materialExportRange(filters);
  const limit = Math.max(1, Math.min(Number(filters.limit || 100), 1000));
  const rows = getDb().prepare(`
    SELECT id, title, summary, url, sourceName, columnName, collectedAt, updatedAt
    FROM candidates
    WHERE selected = 1 OR status IN ('selected', 'used')
    ORDER BY datetime(coalesce(updatedAt, collectedAt)) DESC, datetime(collectedAt) DESC
  `).all();
  return rows
    .map((row) => {
      const dateText = row.updatedAt || row.collectedAt;
      const date = new Date(dateText);
      return {
        id: row.id,
        title: row.title,
        summary: oneSentenceSummary(row.summary),
        url: row.url || "",
        sourceName: row.sourceName || "",
        column: row.columnName || "",
        selectedAt: dateText,
        date
      };
    })
    .filter((row) => !Number.isNaN(row.date.getTime()) && row.date >= start && row.date <= end)
    .slice(0, limit)
    .map(({ date, ...row }, index) => ({ ...row, index: index + 1 }));
}

function materialsToMarkdown(materials) {
  const lines = [
    "| 序号 | 标题 | 一句话摘要 | 原网址 |",
    "| --- | --- | --- | --- |"
  ];
  for (const item of materials) {
    const title = String(item.title || "").replace(/\|/g, " ");
    const summary = String(item.summary || "").replace(/\|/g, " ");
    const url = item.url ? `[打开链接](${item.url})` : "";
    lines.push(`| ${item.index} | ${title} | ${summary} | ${url} |`);
  }
  return `${lines.join("\n")}\n`;
}

function materialsToExcelHtml(materials) {
  const rows = materials.map((item) => `
    <tr>
      <td>${item.index}</td>
      <td>${escapeHtml(item.title)}</td>
      <td>${escapeHtml(item.summary)}</td>
      <td>${item.url ? `<a href="${escapeHtml(item.url)}">${escapeHtml(item.url)}</a>` : ""}</td>
    </tr>`).join("");
  return `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>已选素材导出</title></head>
<body>
  <table border="1">
    <thead><tr><th>序号</th><th>标题</th><th>一句话摘要</th><th>原网址</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;
}

function writeMaterialsSqlite(filePath, materials) {
  const db = new DatabaseSync(filePath);
  try {
    db.exec(`
      CREATE TABLE selected_materials (
        row_number INTEGER,
        title TEXT,
        summary TEXT,
        url TEXT,
        source_name TEXT,
        column_name TEXT,
        selected_at TEXT
      );
    `);
    const stmt = db.prepare(`
      INSERT INTO selected_materials (row_number, title, summary, url, source_name, column_name, selected_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of materials) {
      stmt.run(item.index, item.title, item.summary, item.url, item.sourceName, item.column, item.selectedAt);
    }
  } finally {
    db.close();
  }
}

export function previewSelectedMaterialsExport(filters = {}) {
  const materials = selectedMaterialsForExport(filters);
  return { materials, count: materials.length };
}

export async function exportSelectedMaterials(body = {}) {
  const format = ["markdown", "excel", "database"].includes(body.format) ? body.format : "markdown";
  const materials = selectedMaterialsForExport(body);
  const config = await loadConfig();
  const outputDir = desktopOutputDir(config);
  await fs.mkdir(outputDir, { recursive: true });
  const fileStem = safeFileName(`已选素材导出-${stamp()}`);
  let fileName;
  let filePath;
  if (format === "excel") {
    fileName = `${fileStem}.xls`;
    filePath = path.join(outputDir, fileName);
    await fs.writeFile(filePath, materialsToExcelHtml(materials), "utf8");
  } else if (format === "database") {
    fileName = `${fileStem}.sqlite`;
    filePath = path.join(outputDir, fileName);
    await fs.rm(filePath, { force: true });
    writeMaterialsSqlite(filePath, materials);
  } else {
    fileName = `${fileStem}.md`;
    filePath = path.join(outputDir, fileName);
    await fs.writeFile(filePath, materialsToMarkdown(materials), "utf8");
  }
  return { fileName, filePath, count: materials.length, materials };
}

export async function fetchCandidateFromUrl(body = {}) {
  const url = validateSourceUrl(body.url);
  const result = await fetchText(url, 20000);
  if (!result.ok) throw appError(`网页抓取失败：HTTP ${result.status}`, 400);
  const title = extractHtmlTitle(result.text) || String(body.title || "").trim() || result.finalUrl;
  const text = extractReadableText(result.text);
  const summary = String(body.summary || "").trim() || summarizeText(text, 180) || "已从网页抓取公开内容，请发布前核对原文。";
  const hostname = new URL(result.finalUrl || url).hostname.replace(/^www\./, "");
  return {
    title,
    url: result.finalUrl || url,
    sourceName: String(body.sourceName || "").trim() || hostname,
    sourceType: body.sourceType || "manual",
    column: body.column || classifyColumn(title, body.sourceType || "manual"),
    summary,
    bodyText: text.slice(0, 12000),
    fetchStatus: "ok",
    fetchMessage: "已根据网址抓取标题和正文摘录。"
  };
}

export async function createCandidateFromUrl(body = {}) {
  const sourceType = body.sourceType || "manual";
  const material = await fetchCandidateFromUrl({ ...body, sourceType });
  const isMemberUpdate = Boolean(body.column === "member_updates" || material.column === "member_updates" || sourceType === "member_company");
  return createManualCandidate({
    ...material,
    sourceType,
    column: body.column || material.column,
    publishedAt: body.publishedAt || material.publishedAt || nowIso(),
    selected: body.selected !== false,
    isMemberUpdate,
    memberName: body.memberName || "",
    reviewStatus: body.reviewStatus || (isMemberUpdate ? "pending" : "not_required"),
    requiresManualReview: Boolean(isMemberUpdate || sourceType === "tender_project" || body.requiresManualReview),
    tags: ["url_import"],
    autoFetchUrl: false
  });
}

export async function createManualCandidate(body) {
  let enriched = {};
  if (body.autoFetchUrl && body.url) {
    try {
      enriched = await fetchCandidateFromUrl(body);
    } catch (error) {
      enriched = {
        fetchStatus: "warning",
        fetchMessage: `网址抓取失败，已按手动录入保存：${error.message}`
      };
    }
  }
  const mergedBody = { ...body };
  for (const [key, value] of Object.entries(enriched)) {
    if (mergedBody[key] == null || mergedBody[key] === "") mergedBody[key] = value;
  }
  const title = String(mergedBody.title || "").trim();
  if (!title) {
    const error = new Error("请先填写素材标题。");
    error.statusCode = 400;
    throw error;
  }
  const candidate = normalizeCandidate({
    title,
    url: String(mergedBody.url || "").trim(),
    sourceName: mergedBody.sourceName || "人工录入",
    sourceType: mergedBody.sourceType || "manual",
    column: mergedBody.column || classifyColumn(title, mergedBody.sourceType || "manual"),
    summary: mergedBody.summary || "人工补充素材，发布前需核对原始来源。",
    bodyText: mergedBody.bodyText || "",
    publishedAt: mergedBody.publishedAt,
    score: 80,
    selected: mergedBody.selected !== false,
    isMemberUpdate: Boolean(mergedBody.isMemberUpdate),
    memberName: mergedBody.memberName || "",
    reviewStatus: mergedBody.reviewStatus || (mergedBody.isMemberUpdate ? "pending" : "not_required"),
    requiresManualReview: Boolean(mergedBody.isMemberUpdate || mergedBody.requiresManualReview),
    tags: mergedBody.tags || [],
    riskFlags: mergedBody.riskFlags || [],
    fetchStatus: mergedBody.fetchStatus,
    fetchMessage: mergedBody.fetchMessage
  });
  if (candidate.column === "weekly" && !isWeeklyCandidateFresh(candidate)) {
    const error = new Error(`行业周报只允许加入最近 ${WEEKLY_WINDOW_DAYS} 天的素材。`);
    error.statusCode = 400;
    throw error;
  }
  upsertCandidate(candidate);
  const saved = getDb().prepare("SELECT * FROM candidates WHERE titleKey = ? AND ifnull(url, '') = ?").get(candidate.titleKey, candidate.url || "");
  return saved ? candidateFromRow(saved) : candidate;
}

export function patchCandidate(candidateId, patch) {
  const current = getCandidate(candidateId);
  if (!current) {
    const error = new Error("候选素材不存在。");
    error.statusCode = 404;
    throw error;
  }
  const next = { ...current, ...patch };
  updateCandidate(candidateId, next);
  return getCandidate(candidateId);
}

export function bulkUpdateCandidates(ids, patch) {
  const updated = [];
  for (const candidateId of ids || []) {
    const current = getCandidate(candidateId);
    if (!current) continue;
    updateCandidate(candidateId, { ...current, ...patch });
    updated.push(getCandidate(candidateId));
  }
  return { updated };
}

export async function collectTask(body = {}) {
  if (activeCollectTaskId) {
    const activeTask = taskFromRow(getDb().prepare("SELECT * FROM tasks WHERE id = ?").get(activeCollectTaskId));
    if (activeTask?.status === "running") {
      return {
        task: activeTask,
        added: 0,
        updated: 0,
        failedSources: [],
        manualSources: [],
        fallbackSources: [],
        tavilyCandidateCount: 0,
        agentScoredCount: 0,
        alreadyRunning: true
      };
    }
    activeCollectTaskId = null;
  }
  markInterruptedCollectTasks();
  const config = await loadConfig();
  const task = insertTask({
    id: id("task"),
    type: "collect",
    status: "running",
    title: "采集公开信息",
    message: "正在采集公开信息",
    startedAt: nowIso(),
    progress: 5,
    meta: { body }
  });
  activeCollectTaskId = task.id;
  try {
    const sources = selectSourcesForCollect(body);
    const results = [];
    const candidatesToUpsert = [];
    let added = 0;
    let updated = 0;
    updateTaskProgress(task.id, {
      progress: 8,
      message: `准备采集 ${sources.length} 个公开来源`,
      meta: { sourceTotal: sources.length }
    });
    for (let index = 0; index < sources.length; index += 5) {
      const batch = sources.slice(index, index + 5);
      updateTaskProgress(task.id, {
        progress: 12 + ((index / Math.max(sources.length, 1)) * 43),
        message: `正在采集公开来源（${index + 1}-${Math.min(index + batch.length, sources.length)}/${sources.length}）`,
        meta: { collectedSources: index, sourceTotal: sources.length }
      });
      const batchResults = await Promise.all(batch.map(async (source) => ({ source, result: await collectFromSource(source, body) })));
      for (const { source, result } of batchResults) {
        results.push(result);
        saveSourceHealth(source.id, {
          status: result.ok ? "ok" : result.status,
          statusCode: result.statusCode,
          message: result.message,
          itemCount: result.candidates.length
        });
        result.candidates = result.candidates.filter((candidate) => body.column !== "weekly" || isWeeklyCandidateFresh(candidate));
        candidatesToUpsert.push(...result.candidates);
      }
      updateTaskProgress(task.id, {
        progress: 12 + ((Math.min(index + batch.length, sources.length) / Math.max(sources.length, 1)) * 43),
        message: `已采集 ${Math.min(index + batch.length, sources.length)}/${sources.length} 个来源，候选 ${candidatesToUpsert.length} 条`,
        meta: { collectedSources: Math.min(index + batch.length, sources.length), sourceTotal: sources.length, candidateCount: candidatesToUpsert.length }
      });
    }
    updateTaskProgress(task.id, {
      progress: 60,
      message: "正在用 Tavily 补充公开搜索结果",
      meta: { candidateCount: candidatesToUpsert.length }
    });
    const tavilyResult = await collectFromTavily(config, body);
    if (tavilyResult) {
      results.push(tavilyResult);
      tavilyResult.candidates = tavilyResult.candidates.filter((candidate) => body.column !== "weekly" || isWeeklyCandidateFresh(candidate));
      candidatesToUpsert.push(...tavilyResult.candidates);
    }
    updateTaskProgress(task.id, {
      progress: 72,
      message: `已完成搜索补充，候选 ${candidatesToUpsert.length} 条`,
      meta: { candidateCount: candidatesToUpsert.length, tavilyCandidateCount: tavilyResult?.candidates?.length || 0 }
    });
    updateTaskProgress(task.id, {
      progress: 78,
      message: "正在整理候选素材并进行评分",
      meta: { candidateCount: candidatesToUpsert.length }
    });
    const scoring = await scoreCandidatesWithAgent(config, candidatesToUpsert, { column: body.column || "weekly", timeBudgetMs: 25000 });
    updateTaskProgress(task.id, {
      progress: 88,
      message: "正在写入候选素材库",
      meta: { candidateCount: candidatesToUpsert.length, agentScoredCount: scoring.scoredCount }
    });
    let scoringCursor = 0;
    for (const result of results) {
      const count = result.candidates.length;
      result.candidates = scoring.candidates.slice(scoringCursor, scoringCursor + count);
      scoringCursor += count;
      for (const candidate of result.candidates) {
        const outcome = upsertCandidate(candidate);
        if (outcome === "added") added += 1;
        if (outcome === "updated") updated += 1;
      }
    }
    updateTaskProgress(task.id, {
      progress: 96,
      message: `正在完成采集结果汇总：新增 ${added} 条，更新 ${updated} 条`,
      meta: { added, updated }
    });
    const tavilyCandidateCount = tavilyResult?.candidates?.length || 0;
    const allFailedSources = results
      .filter((r) => !r.ok && r.status !== "manual_required")
      .map((r) => ({ sourceId: r.sourceId, sourceName: r.sourceName, message: r.message }));
    const fallbackSources = tavilyResult?.ok
      ? allFailedSources
      : allFailedSources.filter((source) => sourceCanUseSearchFallback(source.sourceName));
    const fallbackSet = new Set(fallbackSources.map((source) => source.sourceName));
    const failedSources = allFailedSources.filter((source) => !fallbackSet.has(source.sourceName));
    const manualSources = results
      .filter((r) => r.status === "manual_required")
      .map((r) => ({ sourceId: r.sourceId, sourceName: r.sourceName, message: r.message }));
    const messageParts = [`新增 ${added} 条`, `更新 ${updated} 条`];
    if (tavilyCandidateCount) messageParts.push(`Tavily 补充 ${tavilyCandidateCount} 条`);
    if (scoring.scoredCount) messageParts.push(`AI 评分 ${scoring.scoredCount} 条`);
    if (fallbackSources.length) messageParts.push(`${fallbackSources.length} 个来源已用搜索兜底`);
    if (failedSources.length + manualSources.length) messageParts.push(`${failedSources.length + manualSources.length} 个来源需处理`);
    const savedTask = finishTask(task.id, {
      status: "completed",
      message: `采集完成，${messageParts.join("，")}`,
      resultSummary: `新增 ${added}，更新 ${updated}`,
      meta: {
        results: compactCollectResults(results),
        added,
        updated,
        failedSources,
        manualSources,
        fallbackSources,
        tavilyCandidateCount,
        agentScoredCount: scoring.scoredCount,
        agentNotes: scoring.notes
      }
    });
    return { task: savedTask, added, updated, failedSources, manualSources, fallbackSources, tavilyCandidateCount, agentScoredCount: scoring.scoredCount };
  } catch (error) {
    const savedTask = finishTask(task.id, {
      status: "failed",
      message: "采集任务失败",
      error: error.message,
      resultSummary: error.message,
      meta: { body }
    });
    error.task = savedTask;
    throw error;
  } finally {
    if (activeCollectTaskId === task.id) activeCollectTaskId = null;
  }
}

function markInterruptedCollectTasks() {
  getDb().prepare(`
    UPDATE tasks
    SET status = 'failed',
        message = '上一次采集已中断，请重新采集',
        finishedAt = ?,
        error = '服务重启、请求超时或浏览器关闭导致任务中断。',
        resultSummary = '已中断'
    WHERE type = 'collect' AND status = 'running'
  `).run(nowIso());
}

function compactCollectResults(results = []) {
  return results.map((result) => ({
    sourceId: result.sourceId,
    sourceName: result.sourceName,
    ok: result.ok,
    status: result.status,
    statusCode: result.statusCode,
    message: result.message,
    candidateCount: Array.isArray(result.candidates) ? result.candidates.length : 0
  }));
}

function selectSourcesForCollect(body) {
  let sources = listSources({ enabled: "true" });
  if (Array.isArray(body.sourceIds) && body.sourceIds.length) {
    const set = new Set(body.sourceIds);
    sources = sources.filter((s) => set.has(s.id));
  } else {
    sources = sources.filter((s) => s.crawlMethod !== "manual" && s.crawlMethod !== "external" && s.url !== "about:manual");
    if (!body.browserFallback) sources = sources.filter((s) => s.crawlMethod !== "browser");
    if (body.column && body.column !== "weekly") {
      sources = sources.filter((s) => s.defaultColumn === body.column || s.defaultColumn === "weekly");
    }
    sources.sort((a, b) => sourcePriority(a) - sourcePriority(b) || a.name.localeCompare(b.name, "zh-CN"));
  }
  return sources.slice(0, 45);
}

function sourcePriority(source) {
  if (/国家发展改革委|国家能源局|风能产业网/.test(source.name)) return 0;
  if (/cqc\.com\.cn|cgc\.org\.cn/.test(source.url)) return 1;
  if (/cnenergynews\.cn/.test(source.url)) return 2;
  if (/bjx\.com\.cn|in-en\.com/.test(source.url)) return 3;
  if (source.defaultColumn === "weekly") return 4;
  if (source.crawlMethod === "browser") return 8;
  return 5;
}

function sourceCanUseSearchFallback(sourceName = "") {
  return /国家发展改革委|国家能源局|国家标准|全国标准|公共资源|招标投标|认证中心|质量认证|鉴衡/.test(sourceName);
}

async function collectFromSource(source, body = {}) {
  if (source.crawlMethod === "manual" || source.url === "about:manual") {
    return {
      sourceId: source.id,
      sourceName: source.name,
      ok: false,
      status: "manual_required",
      statusCode: null,
      message: "该信源需要人工录入，不进行自动抓取。",
      candidates: []
    };
  }
  try {
    const result = await fetchText(source.url, 16000);
    const candidates = result.ok ? await parseCandidatesFromHtml(result.text, source, body) : [];
    return {
      sourceId: source.id,
      sourceName: source.name,
      ok: result.ok,
      status: result.ok ? "ok" : "warning",
      statusCode: result.status,
      message: result.ok ? `采集到 ${candidates.length} 条候选` : `HTTP ${result.status}`,
      candidates
    };
  } catch (error) {
    return {
      sourceId: source.id,
      sourceName: source.name,
      ok: false,
      status: source.crawlMethod === "browser" ? "manual_required" : "failed",
      statusCode: null,
      message: source.crawlMethod === "browser"
        ? `普通抓取失败，后续需要浏览器采集兜底：${error.message}`
        : error.message,
      candidates: []
    };
  }
}

async function collectFromTavily(config, body = {}) {
  const research = config.research || {};
  const apiKey = String(process.env.TAVILY_API_KEY || research.tavilyApiKey || "").trim();
  const enabled = research.tavilyEnabled !== false;
  if (!enabled) return null;
  if (!apiKey) {
    return {
      sourceId: "external_tavily",
      sourceName: "Tavily 搜索",
      ok: false,
      status: "manual_required",
      statusCode: null,
      message: "Tavily API Key 未配置，已跳过外部搜索补强。",
      candidates: []
    };
  }

  const searchDomains = tavilyTrustedDomains();
  const querySpecs = (await tavilyQueriesForColumn(body.column || "weekly")).map((querySpec) => ({
    ...querySpec,
    domains: [...new Set([...(querySpec.domains || []), ...searchDomains])].slice(0, 40)
  }));
  const candidates = [];
  const errors = [];
  for (const querySpec of querySpecs) {
    try {
      const payload = await tavilySearch(apiKey, querySpec, research);
      const rows = Array.isArray(payload.results) ? payload.results : [];
      for (const row of rows) {
        const candidate = tavilyResultToCandidate(row, querySpec, body);
        if (!candidate) continue;
        if ((body.column || "weekly") === "weekly" && !isWeeklyCandidateFresh(candidate)) continue;
        candidates.push(candidate);
      }
    } catch (error) {
      errors.push(`${querySpec.label}: ${error.message}`);
    }
  }

  const deduped = dedupeCandidates(candidates).slice(0, 40);
  return {
    sourceId: "external_tavily",
    sourceName: "Tavily 搜索",
    ok: deduped.length > 0 || errors.length === 0,
    status: deduped.length > 0 ? "ok" : "failed",
    statusCode: deduped.length > 0 ? 200 : null,
    message: deduped.length > 0
      ? `Tavily 补充 ${deduped.length} 条候选`
      : `Tavily 未返回可用候选：${errors.join("；") || "无结果"}`,
    candidates: deduped
  };
}

async function tavilySearch(apiKey, querySpec, research) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TAVILY_TIMEOUT_MS);
  try {
    const maxResults = Math.max(3, Math.min(Number(research.tavilyMaxResults || 8), 15));
    const requestBody = {
      query: querySpec.query,
      search_depth: research.tavilySearchDepth || "advanced",
      max_results: maxResults,
      time_range: "week",
      country: "china",
      include_raw_content: "text",
      include_domains: querySpec.domains || TRUSTED_TAVILY_DOMAINS
    };
    const response = await fetch(TAVILY_API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify(requestBody)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error || payload.message || `HTTP ${response.status}`);
    }
    return payload;
  } finally {
    clearTimeout(timer);
  }
}

async function tavilyQueriesForColumn(column) {
  const keywords = await loadSearchKeywords();
  const requestedColumn = CONTENT_COLUMNS.includes(column) ? column : "weekly";
  const matches = keywords.filter((item) => item.enabled && (item.column === requestedColumn || requestedColumn === "weekly"));
  const fallback = keywords.filter((item) => item.enabled && item.column === "weekly");
  return matches.length ? matches : fallback;
}

function tavilyTrustedDomains() {
  const domains = new Set(TRUSTED_TAVILY_DOMAINS);
  for (const source of listSources({ enabled: "true" })) {
    const domain = domainFromUrl(source.url);
    if (domain && !domain.includes("mp.weixin.qq.com")) domains.add(domain);
  }
  return [...domains];
}

function domainFromUrl(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host || "";
  } catch {
    return "";
  }
}

function tavilyResultToCandidate(row, querySpec, body) {
  const title = stripHtml(row.title || "");
  const url = String(row.url || "").trim();
  if (!title || title.length < 6 || !url) return null;
  const rawContent = cleanExtractedText(row.raw_content || row.rawContent || "", title);
  const content = cleanExtractedText(row.content || row.snippet || "", title);
  const publishedAt = inferPublishedAt({
    publishedAt: row.published_date || row.publishedAt || "",
    title,
    url,
    text: `${content} ${rawContent.slice(0, 1200)}`
  });
  const sourceInfo = sourceInfoForUrl(url);
  const relevanceText = `${title} ${content} ${rawContent.slice(0, 800)}`;
  const fallbackColumn = body.column && body.column !== "weekly" ? body.column : "weekly";
  const relevanceScore = scoreCandidate(relevanceText, { type: sourceInfo.type, riskLevel: sourceInfo.riskLevel });
  if (relevanceScore < 28) return null;
  const tavilyScore = Number(row.score || 0);
  const score = Math.max(relevanceScore, Math.min(100, Math.round(tavilyScore * 100)));
  const column = classifyColumn(title, sourceInfo.type, fallbackColumn);
  return normalizeCandidate({
    title,
    url,
    sourceId: "",
    sourceName: sourceInfo.name,
    sourceType: sourceInfo.type,
    column,
    summary: summarizeExtractedText(content || rawContent) || `Tavily 搜索返回的${sourceInfo.name}公开信息。`,
    bodyText: rawContent || content,
    publishedAt,
    score,
    selected: false,
    isMemberUpdate: column === "member_updates",
    requiresManualReview: sourceInfo.riskLevel === "high" || column === "member_updates",
    tags: [querySpec.column || column, "tavily"],
    riskFlags: ["搜索补充结果，请核对原始链接后使用。"],
    fetchStatus: "ok",
    fetchMessage: `Tavily ${querySpec.label}`
  });
}

function cleanExtractedText(value, title) {
  let text = stripHtml(value || "");
  if (!text) return "";
  const titleIndex = title ? text.indexOf(title) : -1;
  if (titleIndex > 0) text = text.slice(titleIndex);
  text = text
    .replace(/首页\s+协会之窗[\s\S]{0,1800}?分类查找[:：]/g, " ")
    .replace(/友情链接[\s\S]*$/g, " ")
    .replace(/\b\d+\.(jpg|png|jpeg|gif|webp)\b/gi, " ")
    .replace(/Image\s+\d+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, 12000);
}

function summarizeExtractedText(value) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.slice(0, 260);
}

function sourceInfoForUrl(url) {
  let host = "";
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    host = "";
  }
  if (host.endsWith("nea.gov.cn")) return { name: "国家能源局", type: "government", riskLevel: "low" };
  if (host.endsWith("ndrc.gov.cn")) return { name: "国家发展改革委", type: "government", riskLevel: "low" };
  if (host.endsWith("cweea.com.cn")) return { name: "风能产业网", type: "association", riskLevel: "medium" };
  if (host.endsWith("cnenergynews.cn")) return { name: "中国能源新闻网", type: "industry_media", riskLevel: "medium" };
  if (host.endsWith("fd.bjx.com.cn")) return { name: "北极星风力发电网", type: "industry_media", riskLevel: "medium" };
  if (host.endsWith("mwind.in-en.com")) return { name: "国际风力发电网", type: "industry_media", riskLevel: "medium" };
  if (host.endsWith("ggzy.gov.cn")) return { name: "全国公共资源交易平台", type: "tender_project", riskLevel: "high" };
  if (host.endsWith("cebpubservice.com")) return { name: "中国招标投标公共服务平台", type: "tender_project", riskLevel: "high" };
  if (host.endsWith("std.samr.gov.cn") || host.endsWith("openstd.samr.gov.cn") || host.endsWith("samr.gov.cn")) {
    return { name: "国家标准信息平台", type: "standard_certification", riskLevel: "medium" };
  }
  return { name: host ? `Tavily 搜索 - ${host}` : "Tavily 搜索", type: "industry_media", riskLevel: "high" };
}

function dedupeCandidates(candidates) {
  const seen = new Set();
  const output = [];
  for (const candidate of candidates.sort((a, b) => b.score - a.score)) {
    const key = `${normalizeUrl(candidate.url)}|${normalizeTitle(candidate.title)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(candidate);
  }
  return output;
}

async function fetchText(url, timeoutMs) {
  const safeUrl = validateSourceUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(safeUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 WindWorkflowV4 local source collector",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
      }
    });
    validateSourceUrl(response.url);
    const contentType = response.headers.get("content-type") || "";
    if (contentType && !/text\/|html|xml|json|octet-stream/i.test(contentType)) {
      throw new Error(`信源返回的内容类型不适合采集：${contentType}`);
    }
    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > MAX_FETCH_BYTES) {
      throw new Error("信源页面过大，已停止读取。");
    }
    const buffer = await readResponseBuffer(response, MAX_FETCH_BYTES);
    const charset = /charset=([^;]+)/i.exec(contentType)?.[1]?.trim() || "utf-8";
    let text;
    try {
      text = new TextDecoder(charset).decode(buffer);
    } catch {
      text = new TextDecoder("utf-8").decode(buffer);
    }
    return { ok: response.ok, status: response.status, text, finalUrl: response.url };
  } finally {
    clearTimeout(timer);
  }
}

function extractHtmlTitle(html) {
  const title = stripHtml(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html || ""))?.[1] || "");
  return title
    .replace(/[-_｜|].{0,20}$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function extractReadableText(html) {
  const clean = String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ");
  return stripHtml(clean)
    .replace(/\s+/g, " ")
    .replace(/返回首页|收藏本站|联系我们|免责声明|版权声明/g, "")
    .trim()
    .slice(0, 12000);
}

function summarizeText(text, limit = 180) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const sentence = clean.split(/[。！？!?]\s*/).find((item) => item.trim().length >= 24) || clean;
  return sentence.trim().slice(0, limit);
}

async function readResponseBuffer(response, maxBytes) {
  if (!response.body?.getReader) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) throw new Error("信源页面过大，已停止读取。");
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = Buffer.from(value);
    total += chunk.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new Error("信源页面过大，已停止读取。");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function parseLinks(html, baseUrl) {
  const links = [];
  const regex = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = regex.exec(html))) {
    const url = resolveUrl(match[1], baseUrl);
    const title = stripHtml(match[2]);
    const contextStart = Math.max(0, match.index - 260);
    const contextEnd = Math.min(html.length, regex.lastIndex + 260);
    const context = stripHtml(html.slice(contextStart, contextEnd));
    if (url && title) links.push({ url, title, context });
  }
  return links;
}

function resolveUrl(href, baseUrl) {
  try {
    if (!href || href.startsWith("#") || href.startsWith("javascript:") || href.startsWith("mailto:")) return null;
    return new URL(href, baseUrl).toString();
  } catch {
    return null;
  }
}

async function parseCandidatesFromHtml(html, source, body = {}) {
  const candidates = [];
  const links = parseLinks(html, source.url);
  const rows = links;
  const seen = new Set();
  let detailEnrichCount = 0;
  for (const row of rows) {
    const title = String(row.title || "").trim();
    if (title.length < 6 || title.length > 100) continue;
    if (isNavigationCandidate(title, row.url, source)) continue;
    const key = normalizeTitle(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const score = scoreCandidate(title, source);
    if (score < 28) continue;
    const column = classifyColumn(title, source.type, source.defaultColumn);
    let publishedAt = inferPublishedAt({ title, url: row.url, text: row.context });
    let detailText = "";
    if ((body.column || "weekly") === "weekly" && !publishedAt && detailEnrichCount < DETAIL_ENRICH_LIMIT) {
      detailEnrichCount += 1;
      detailText = await fetchCandidateDetailText(row.url);
      publishedAt = inferPublishedAt({ title, url: row.url, text: detailText });
    }
    const candidate = normalizeCandidate({
      title,
      url: row.url,
      sourceId: source.id,
      sourceName: source.name,
      sourceType: source.type,
      column,
      summary: summarizeExtractedText(detailText) || `来自${source.name}的公开信息，可作为行业动态参考。`,
      bodyText: detailText,
      publishedAt,
      score,
      selected: false,
      isMemberUpdate: source.type === "member_company" || /会员单位|会员动态/.test(title),
      reviewStatus: source.type === "member_company" ? "pending" : "not_required",
      requiresManualReview: source.type === "member_company" || source.riskLevel === "high",
      tags: [source.defaultColumn],
      riskFlags: []
    });
    if ((body.column || "weekly") === "weekly" && !isWeeklyCandidateFresh(candidate)) continue;
    candidates.push(candidate);
  }
  return candidates.slice(0, 14);
}

function isNavigationCandidate(title, url, source) {
  const compact = String(title || "").replace(/\s+/g, "");
  if (/登录|注册|首页|更多|上一页|下一页|联系我们|English|图片|视频|下载|专题|协会简介|协会章程|协会职能|组织架构|加入协会|会员名录|书刊资料|联系方式/.test(compact)) return true;
  if (/^(要闻|政策|人物|统计|财经|市场分析|招标|技术|企业|供应|会展|行业要闻|企业动态|项目建设|国际风电|招标信息|会议展览)$/.test(compact)) return true;
  if (/^(风电政策|风电招标资讯|风电企业资讯|风能产业动态|风电设备资讯|风电运维资讯|风电技术资讯|最新风电)/.test(compact)) return true;
  if (url && normalizeUrl(url) === normalizeUrl(source.url)) return true;
  return false;
}

function normalizeUrl(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    if (parsed.pathname !== "/") parsed.pathname = parsed.pathname.replace(/\/+$/, "");
    return parsed.toString();
  } catch {
    return String(url || "").replace(/\/+$/, "");
  }
}

async function fetchCandidateDetailText(url) {
  try {
    const result = await fetchText(url, 9000);
    if (!result.ok) return "";
    return cleanExtractedText(result.text || "", "");
  } catch {
    return "";
  }
}

function inferPublishedAt({ publishedAt = "", title = "", url = "", text = "" } = {}) {
  const direct = parseDateLike(publishedAt, { allowMonthDay: false });
  if (direct) return direct;
  return parseDateLike(`${url} ${title} ${text}`, { allowMonthDay: true }) || "";
}

function parseDateLike(value, { allowMonthDay = true } = {}) {
  const text = String(value || "");
  if (!text.trim()) return "";
  const native = Date.parse(text);
  if (Number.isFinite(native)) {
    const date = new Date(native);
    if (date.getFullYear() >= 2020 && date.getFullYear() <= new Date().getFullYear() + 1) {
      return date.toISOString();
    }
  }
  const ymd = /((?:20)\d{2})\s*[年./-]\s*(0?[1-9]|1[0-2])\s*[月./-]\s*([0-3]?\d)/.exec(text);
  if (ymd) return toIsoDate(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  const compact = /(?:^|[^\d])((?:20)\d{2})(0[1-9]|1[0-2])([0-3]\d)(?:[^\d]|$)/.exec(text);
  if (compact) return toIsoDate(Number(compact[1]), Number(compact[2]), Number(compact[3]));
  if (allowMonthDay) {
    const md = /(?:^|[^\d])((?:0?[1-9])|(?:1[0-2]))\s*月\s*([0-3]?\d)\s*日/.exec(text);
    if (md) {
      const now = new Date();
      let date = new Date(Date.UTC(now.getFullYear(), Number(md[1]) - 1, Number(md[2]), 12));
      if (date.getTime() - now.getTime() > 24 * 60 * 60 * 1000) {
        date = new Date(Date.UTC(now.getFullYear() - 1, Number(md[1]) - 1, Number(md[2]), 12));
      }
      return date.toISOString();
    }
  }
  return "";
}

function toIsoDate(year, month, day) {
  if (year < 2020 || month < 1 || month > 12 || day < 1 || day > 31) return "";
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
  return date.toISOString();
}

function weeklyReferenceDate(candidate) {
  const published = parseDateLike(candidate.publishedAt, { allowMonthDay: false });
  if (published) return Date.parse(published);
  const inferred = inferPublishedAt({
    title: candidate.title,
    url: candidate.url,
    text: `${candidate.summary || ""} ${candidate.bodyText || ""}`
  });
  if (inferred) return Date.parse(inferred);
  if (candidate.sourceType === "manual") return Date.parse(candidate.collectedAt);
  return Number.NaN;
}

function isWeeklyCandidateFresh(candidate) {
  const timestamp = weeklyReferenceDate(candidate);
  if (!Number.isFinite(timestamp)) return false;
  const now = Date.now();
  return timestamp >= now - WEEKLY_WINDOW_MS && timestamp <= now + 24 * 60 * 60 * 1000;
}

function pruneExpiredWeeklyCandidates() {
  const d = getDb();
  const rows = d.prepare("SELECT * FROM candidates").all().map(candidateFromRow);
  const expired = rows.filter((candidate) => !isWeeklyCandidateFresh(candidate));
  if (!expired.length) return 0;
  const stmt = d.prepare("DELETE FROM candidates WHERE id = ?");
  for (const candidate of expired) stmt.run(candidate.id);
  return expired.length;
}

function scoreCandidate(title, source) {
  const value = `${title} ${source.type}`;
  const windHit = /风电|风能|风力|风机|风场|海上风|陆上风|风电机组|风电场|风电后市场/.test(value);
  const equipmentHit = /装备|整机|叶片|齿轮箱|发电机|变流器|塔筒|主轴|轴承|机组|海缆|控制系统|运维/.test(value);
  const policyHit = /政策|通知|标准|认证|国家能源局|发改委|主管部门|招标|中标|项目|装机|并网/.test(value);
  const offTopicEnergy = /核电|煤炭|煤电|石油|油田|天然气|燃气|水电|火电|光伏|储能|氢能|充电桩|抽水蓄能/.test(value);
  const broadOffTopic = /酒驾|咖啡|饮用|钢铁|地热|二氧化碳|房地产|消费|旅游|教育|医疗|餐饮|招聘|股价|游戏|娱乐|人工智能赛道|外国投资/.test(value);
  if (broadOffTopic && !windHit && !equipmentHit) return 0;
  if (offTopicEnergy && !windHit && !equipmentHit) return 0;
  if (!windHit && !equipmentHit) return 0;
  let score = 36;
  if (windHit) score += 24;
  if (equipmentHit) score += 24;
  if (policyHit) score += 12;
  if (source.riskLevel === "low") score += 4;
  return Math.min(score, 100);
}

function classifyColumn(title, sourceType = "", fallback = "weekly") {
  const value = `${title} ${sourceType}`;
  if (/会员单位|会员动态/.test(value) || sourceType === "member_company") return "member_updates";
  if (/政策|标准|认证|检测|规范|指南|发改委|能源局|国家标准|职业标准/.test(value)) return "policy_standard";
  if (/招标|中标|装机|并网|项目|基地|开工|风电场/.test(value)) return "projects";
  if (/论文|报告|白皮书|课题|研究成果|专家观点|技术交流/.test(value)) return "reports";
  if (/会议|论坛|培训|展会|活动|大赛|预告|复盘|交流会|通知/.test(value)) return "events";
  if (/国际|海外|欧洲|美国|德国|丹麦|GWEC|WindEurope/.test(value)) return "international";
  if (/叶片|齿轮箱|发电机|变流器|塔筒|主轴|轴承|装备|机组|整机|供应链|运维|传动链|混塔/.test(value)) return "industry_chain";
  return fallback || "weekly";
}

function normalizeCandidate(input) {
  const column = input.column || classifyColumn(input.title, input.sourceType);
  const isMemberUpdate = Boolean(input.isMemberUpdate || column === "member_updates");
  const requiresManualReview = Boolean(input.requiresManualReview || isMemberUpdate || input.sourceType === "tender_project");
  const publishedAt = inferPublishedAt({
    publishedAt: input.publishedAt,
    title: input.title,
    url: input.url,
    text: `${input.summary || ""} ${input.bodyText || ""}`
  });
  return {
    id: input.id || id("cand"),
    title: String(input.title || "").trim(),
    url: String(input.url || "").trim(),
    sourceId: input.sourceId || "",
    sourceName: input.sourceName || "公开来源",
    sourceType: input.sourceType || "manual",
    column,
    summary: String(input.summary || "").trim() || "人工补充素材，使用前请核对原始来源。",
    bodyText: String(input.bodyText || "").trim().slice(0, 20000),
    publishedAt,
    collectedAt: input.collectedAt || nowIso(),
    score: Number(input.score || 50),
    status: input.status || (input.selected ? "selected" : "new"),
    selected: Boolean(input.selected),
    isMemberUpdate,
    memberName: input.memberName || "",
    reviewStatus: input.reviewStatus || (requiresManualReview ? "pending" : "not_required"),
    requiresManualReview,
    tags: [...new Set([column, ...(input.tags || [])])],
    riskFlags: [...new Set(input.riskFlags || [])],
    fetchStatus: input.fetchStatus || "unknown",
    fetchMessage: input.fetchMessage || "",
    titleKey: normalizeTitle(input.title)
  };
}

function upsertCandidate(candidate) {
  const d = getDb();
  const existing = d.prepare("SELECT * FROM candidates WHERE titleKey = ? AND ifnull(url, '') = ?").get(candidate.titleKey, candidate.url || "");
  const at = nowIso();
  if (existing) {
    d.prepare(`
      UPDATE candidates
      SET sourceId = ?, sourceName = ?, sourceType = ?, columnName = ?, summary = ?, bodyText = ?,
          publishedAt = coalesce(?, publishedAt), score = max(score, ?), selected = max(selected, ?), isMemberUpdate = ?, memberName = ?,
          reviewStatus = CASE WHEN reviewStatus = 'confirmed' THEN reviewStatus ELSE ? END,
          requiresManualReview = ?, tagsJson = ?, riskFlagsJson = ?, fetchStatus = ?, fetchMessage = ?, updatedAt = ?
      WHERE id = ?
    `).run(
      candidate.sourceId || null,
      candidate.sourceName,
      candidate.sourceType,
      candidate.column,
      candidate.summary,
      candidate.bodyText || null,
      candidate.publishedAt || null,
      candidate.score,
      bool(candidate.selected),
      bool(candidate.isMemberUpdate),
      candidate.memberName || null,
      candidate.reviewStatus,
      bool(candidate.requiresManualReview),
      toJson(candidate.tags),
      toJson(candidate.riskFlags),
      candidate.fetchStatus || null,
      candidate.fetchMessage || null,
      at,
      existing.id
    );
    return "updated";
  }
  d.prepare(`
    INSERT INTO candidates
      (id, title, url, sourceId, sourceName, sourceType, columnName, summary, bodyText, publishedAt,
       collectedAt, score, status, selected, isMemberUpdate, memberName, reviewStatus, requiresManualReview,
       tagsJson, riskFlagsJson, fetchStatus, fetchMessage, titleKey, createdAt, updatedAt)
    VALUES
      (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    candidate.id,
    candidate.title,
    candidate.url || null,
    candidate.sourceId || null,
    candidate.sourceName,
    candidate.sourceType,
    candidate.column,
    candidate.summary,
    candidate.bodyText || null,
    candidate.publishedAt || null,
    candidate.collectedAt,
    candidate.score,
    candidate.status,
    bool(candidate.selected),
    bool(candidate.isMemberUpdate),
    candidate.memberName || null,
    candidate.reviewStatus,
    bool(candidate.requiresManualReview),
    toJson(candidate.tags),
    toJson(candidate.riskFlags),
    candidate.fetchStatus || null,
    candidate.fetchMessage || null,
    candidate.titleKey,
    at,
    at
  );
  return "added";
}

function updateCandidate(candidateId, candidate) {
  getDb().prepare(`
    UPDATE candidates
    SET title = ?, url = ?, sourceName = ?, sourceType = ?, columnName = ?, summary = ?, bodyText = ?, publishedAt = ?,
        score = ?, status = ?, selected = ?, isMemberUpdate = ?, memberName = ?, reviewStatus = ?,
        requiresManualReview = ?, tagsJson = ?, riskFlagsJson = ?, fetchStatus = ?, fetchMessage = ?, updatedAt = ?
    WHERE id = ?
  `).run(
    candidate.title,
    candidate.url || null,
    candidate.sourceName,
    candidate.sourceType,
    candidate.column,
    candidate.summary,
    candidate.bodyText || null,
    candidate.publishedAt || null,
    candidate.score,
    candidate.status,
    bool(candidate.selected),
    bool(candidate.isMemberUpdate),
    candidate.memberName || null,
    candidate.reviewStatus,
    bool(candidate.requiresManualReview),
    toJson(candidate.tags || []),
    toJson(candidate.riskFlags || []),
    candidate.fetchStatus || null,
    candidate.fetchMessage || null,
    nowIso(),
    candidateId
  );
}

function getCandidate(candidateId) {
  return candidateFromRow(getDb().prepare("SELECT * FROM candidates WHERE id = ?").get(candidateId));
}

export function listTasks(filters = {}) {
  let tasks = getDb().prepare("SELECT * FROM tasks ORDER BY startedAt DESC LIMIT ?").all(Number(filters.limit || 100)).map(taskFromRow);
  if (filters.type) tasks = tasks.filter((t) => t.type === filters.type);
  if (filters.status) tasks = tasks.filter((t) => t.status === filters.status);
  return tasks;
}

export function getTask(taskId) {
  const task = taskFromRow(getDb().prepare("SELECT * FROM tasks WHERE id = ?").get(taskId));
  if (!task) {
    const error = new Error("任务不存在。");
    error.statusCode = 404;
    throw error;
  }
  return task;
}

export async function retryTask(taskId) {
  const task = getTask(taskId);
  if (task.type === "collect") return collectTask(task.meta?.body || {});
  const error = new Error("当前任务类型暂不支持重试。");
  error.statusCode = 400;
  throw error;
}

export function listArticles() {
  return getDb().prepare("SELECT * FROM articles ORDER BY createdAt DESC").all().map(articleFromRow);
}

export function getArticle(articleId) {
  const article = articleFromRow(getDb().prepare("SELECT * FROM articles WHERE id = ?").get(articleId));
  if (!article) {
    const error = new Error("文章不存在。");
    error.statusCode = 404;
    throw error;
  }
  return article;
}

export function getLatestOutput() {
  const article = articleFromRow(getDb().prepare("SELECT * FROM articles ORDER BY createdAt DESC LIMIT 1").get());
  return { article, files: article?.files || null };
}

export function getArticleDraft(draftId) {
  return articleDraftFromRow(getDb().prepare("SELECT * FROM article_drafts WHERE id = ?").get(draftId));
}

export function listArticleDrafts(filters = {}) {
  let drafts = getDb().prepare("SELECT * FROM article_drafts ORDER BY updatedAt DESC LIMIT 30").all().map(articleDraftFromRow);
  if (filters.mode) drafts = drafts.filter((draft) => draft.mode === filters.mode);
  return drafts;
}

export async function createArticleSkeleton(body = {}) {
  const task = insertTask({
    id: id("task"),
    type: "generate",
    status: "running",
    title: "生成文章骨架",
    message: "正在生成文章骨架",
    startedAt: nowIso(),
    progress: 12,
    meta: { body }
  });
  try {
    const config = await loadConfig();
    const candidates = selectCandidatesForArticle(body);
    validateArticleInput(candidates, body);
    const template = getArticleTemplate(body.templateId) || getArticleTemplate();
    updateTaskProgress(task.id, {
      progress: 32,
      message: `已读取 ${candidates.length} 条素材，正在整理栏目结构`,
      meta: { candidateCount: candidates.length, templateId: template?.id }
    });
    const skeleton = await buildSkeletonSections(config, candidates, body);
    const at = nowIso();
    const draft = {
      id: id("draft"),
      mode: body.mode || "weekly",
      title: String(body.titleHint || "风能装备行业周报").trim(),
      templateId: template?.id || "tpl_blue_brief",
      coverTitle: String(body.titleHint || "风能装备行业周报").trim(),
      coverSubtitle: `${config.organizationName || "某行业协会内容运营部"} · 公众号成稿`,
      coverNote: formatArticleDate().replaceAll(".", "-"),
      candidateIds: candidates.map((candidate) => candidate.id),
      sections: skeleton,
      status: "draft",
      createdAt: at,
      updatedAt: at
    };
    getDb().prepare(`
      INSERT INTO article_drafts
        (id, mode, title, templateId, coverTitle, coverSubtitle, coverNote, candidateIdsJson, sectionsJson, status, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      draft.id,
      draft.mode,
      draft.title,
      draft.templateId,
      draft.coverTitle,
      draft.coverSubtitle,
      draft.coverNote,
      toJson(draft.candidateIds),
      toJson(draft.sections),
      draft.status,
      draft.createdAt,
      draft.updatedAt
    );
    finishTask(task.id, {
      status: "completed",
      message: `文章骨架已生成：${draft.title}`,
      resultSummary: draft.title,
      meta: { draftId: draft.id, candidateCount: candidates.length }
    });
    return getArticleDraft(draft.id);
  } catch (error) {
    finishTask(task.id, {
      status: "failed",
      message: "文章骨架生成失败",
      error: error.message,
      resultSummary: error.message,
      meta: { body }
    });
    throw error;
  }
}

export async function patchArticleDraft(draftId, patch = {}) {
  const draft = getArticleDraft(draftId);
  if (!draft) throw appError("文章草稿不存在。", 404);
  const next = {
    ...draft,
    title: patch.title == null ? draft.title : String(patch.title).trim() || draft.title,
    templateId: patch.templateId || draft.templateId,
    coverTitle: patch.coverTitle == null ? draft.coverTitle : String(patch.coverTitle).trim(),
    coverSubtitle: patch.coverSubtitle == null ? draft.coverSubtitle : String(patch.coverSubtitle).trim(),
    coverNote: patch.coverNote == null ? draft.coverNote : String(patch.coverNote).trim(),
    sections: Array.isArray(patch.sections) ? normalizeDraftSections(patch.sections) : draft.sections,
    status: patch.status || draft.status,
    updatedAt: nowIso()
  };
  getDb().prepare(`
    UPDATE article_drafts
    SET title = ?, templateId = ?, coverTitle = ?, coverSubtitle = ?, coverNote = ?, sectionsJson = ?, status = ?, updatedAt = ?
    WHERE id = ?
  `).run(next.title, next.templateId, next.coverTitle, next.coverSubtitle, next.coverNote, toJson(next.sections), next.status, next.updatedAt, draftId);
  return getArticleDraft(draftId);
}

export async function addDraftSection(draftId, body = {}) {
  const draft = getArticleDraft(draftId);
  if (!draft) throw appError("文章草稿不存在。", 404);
  const section = normalizeDraftSection({
    id: id("sec"),
    type: body.type || "column",
    column: body.column || "weekly",
    title: String(body.title || columnDisplayName(body.column || "weekly")).trim(),
    content: String(body.content || "").trim(),
    candidateIds: Array.isArray(body.candidateIds) ? body.candidateIds : [],
    status: body.content ? "drafted" : "empty"
  }, draft.sections.length);
  return patchArticleDraft(draftId, { sections: [...draft.sections, section] });
}

export async function patchDraftSection(draftId, sectionId, patch = {}) {
  const draft = getArticleDraft(draftId);
  if (!draft) throw appError("文章草稿不存在。", 404);
  const sections = draft.sections.map((section) => section.id === sectionId
    ? normalizeDraftSection({ ...section, ...patch, status: patch.status || (patch.content != null ? (String(patch.content).trim() ? "drafted" : "empty") : section.status) }, section.order)
    : section);
  if (!sections.some((section) => section.id === sectionId)) throw appError("段落不存在。", 404);
  return patchArticleDraft(draftId, { sections });
}

export async function deleteDraftSection(draftId, sectionId) {
  const draft = getArticleDraft(draftId);
  if (!draft) throw appError("文章草稿不存在。", 404);
  const sections = draft.sections.filter((section) => section.id !== sectionId).map(normalizeDraftSection);
  if (sections.length === draft.sections.length) throw appError("段落不存在。", 404);
  return patchArticleDraft(draftId, { sections });
}

export async function generateDraftSection(draftId, sectionId, body = {}) {
  const draft = getArticleDraft(draftId);
  if (!draft) throw appError("文章草稿不存在。", 404);
  const section = draft.sections.find((item) => item.id === sectionId);
  if (!section) throw appError("段落不存在。", 404);
  const config = await loadConfig();
  const candidates = candidatesForDraft(draft);
  const scopedCandidates = section.candidateIds?.length
    ? candidates.filter((candidate) => section.candidateIds.includes(candidate.id))
    : candidates.filter((candidate) => section.column === "weekly" || candidate.column === section.column);
  const content = await writeDraftSectionContent(config, section, scopedCandidates.length ? scopedCandidates : candidates, {
    ...body,
    title: draft.title
  });
  return patchDraftSection(draftId, sectionId, {
    content: content.content,
    status: sectionStatusFromGeneration(content.mode),
    generationMode: content.mode,
    generationMessage: content.message,
    generationError: content.error,
    generatedAt: nowIso()
  });
}

export async function exportArticleDraft(draftId) {
  const task = insertTask({
    id: id("task"),
    type: "export",
    status: "running",
    title: "导出公众号 HTML",
    message: "正在整理草稿并导出 HTML",
    startedAt: nowIso(),
    progress: 12,
    meta: { draftId }
  });
  try {
    const config = await loadConfig();
    const draft = getArticleDraft(draftId);
    if (!draft) throw appError("文章草稿不存在。", 404);
    const candidates = candidatesForDraft(draft);
    if (!candidates.length) throw appError("草稿缺少关联素材，无法导出。", 400);
    const template = getArticleTemplate(draft.templateId) || getArticleTemplate();
    updateTaskProgress(task.id, { progress: 38, message: "正在转换为公众号排版", meta: { draftId, templateId: template?.id } });
    const markdown = cleanPublicationMarkdown(draftToMarkdown(draft, candidates));
    const coveredMarkdown = ensureFullSourceListMarkdown(ensureCandidateCoverageMarkdown(markdown, candidates), candidates);
    const title = extractTitle(coveredMarkdown) || draft.title;
    const sourceHtml = markdownToWechatHtml(coveredMarkdown, template);
    const html = buildPreviewHtml(title, sourceHtml);
    let qa = qaArticle(coveredMarkdown, candidates, config, []);
    if (config.model?.apiKey) {
      try {
        qa = mergeQaReports(qa, await qualityCheckArticleWithAgent(config, coveredMarkdown, candidates, { mode: draft.mode, requirements: "草稿分段导出检查" }));
      } catch (error) {
        qa = mergeQaReports(qa, {
          passed: true,
          score: qa.score,
          checks: [{ level: "warning", title: "成稿质检失败", detail: error.message }]
        });
      }
    }
    updateTaskProgress(task.id, { progress: 68, message: "正在写入桌面 HTML 文件", meta: { draftId, title } });
    const article = {
      id: id("art"),
      mode: draft.mode,
      title,
      summary: buildArticleSummary(draft, candidates),
      markdown: coveredMarkdown,
      html,
      sourceHtml,
      createdAt: nowIso(),
      candidateIds: candidates.map((candidate) => candidate.id),
      qa,
      files: {}
    };
    const files = await writeArticleFiles(config, article);
    const coverFiles = await writeCoverFiles(config, article, draft, template);
    article.files = {
      ...files,
      ...coverFiles,
      desktopFiles: {
        ...(files.desktopFiles || {}),
        ...(coverFiles.desktopFiles || {})
      },
      templateId: template?.id,
      draftId
    };
    insertArticleRecord(article);
    await patchArticleDraft(draftId, { status: "exported" });
    getDb().prepare(`UPDATE candidates SET status = 'used', selected = 0, updatedAt = ? WHERE id IN (${candidates.map(() => "?").join(",")})`).run(nowIso(), ...candidates.map((c) => c.id));
    finishTask(task.id, {
      status: "completed",
      message: `HTML 已导出：${article.title}`,
      resultSummary: article.title,
      meta: { draftId, articleId: article.id, files: article.files }
    });
    return article;
  } catch (error) {
    finishTask(task.id, {
      status: "failed",
      message: "草稿导出失败",
      error: error.message,
      resultSummary: error.message,
      meta: { draftId }
    });
    throw error;
  }
}

export async function fixArticle(articleId, body = {}) {
  const article = getArticle(articleId);
  const config = await loadConfig();
  const candidates = candidatesForArticle(article);
  let markdown = cleanPublicationMarkdown(article.markdown);
  markdown = ensureCandidateCoverageMarkdown(markdown, candidates);
  markdown = ensureFullSourceListMarkdown(markdown, candidates);
  const title = extractTitle(markdown) || article.title || "风能装备行业周报";
  const sourceHtml = markdownToWechatHtml(markdown, getArticleTemplate(body.templateId || article.files?.templateId));
  const html = buildPreviewHtml(title, sourceHtml);
  const qa = qaArticle(markdown, candidates, config, []);
  const fixedArticle = {
    ...article,
    title,
    summary: candidates.slice(0, 3).map((c) => c.title).join("；") || article.summary,
    markdown,
    html,
    sourceHtml,
    qa
  };
  const files = await rewriteArticleFiles(fixedArticle);
  fixedArticle.files = files;
  getDb().prepare(`
    UPDATE articles
    SET title = ?, summary = ?, markdown = ?, html = ?, sourceHtml = ?, qaJson = ?, filesJson = ?
    WHERE id = ?
  `).run(
    fixedArticle.title,
    fixedArticle.summary,
    fixedArticle.markdown,
    fixedArticle.html,
    fixedArticle.sourceHtml,
    toJson(fixedArticle.qa),
    toJson(fixedArticle.files),
    fixedArticle.id
  );
  return { article: fixedArticle, fixed: true, message: body.reason || "已自动清理成稿问题。" };
}

export async function generateArticle(body = {}) {
  const task = insertTask({
    id: id("task"),
    type: "generate",
    status: "running",
    title: "生成公众号文章",
    message: "正在生成文章",
    startedAt: nowIso(),
    progress: 10,
    meta: { body }
  });
  try {
    const config = await loadConfig();
    updateTaskProgress(task.id, { progress: 18, message: "正在读取已选素材" });
    const candidates = selectCandidatesForArticle(body);
    updateTaskProgress(task.id, {
      progress: 28,
      message: `已读取 ${candidates.length} 条素材，正在检查生成条件`,
      meta: { candidateCount: candidates.length }
    });
    validateArticleInput(candidates, body);
    updateTaskProgress(task.id, {
      progress: 42,
      message: "正在生成文章正文和公众号排版",
      meta: { candidateCount: candidates.length }
    });
    const generation = await buildArticle(config, candidates, body);
    updateTaskProgress(task.id, {
      progress: 76,
      message: "正在输出桌面 HTML 文件",
      meta: { candidateCount: candidates.length, title: generation.title }
    });
    const files = await writeArticleFiles(config, generation);
    updateTaskProgress(task.id, {
      progress: 88,
      message: "正在保存成稿记录",
      meta: { candidateCount: candidates.length, title: generation.title }
    });
    const article = {
      id: id("art"),
      mode: body.mode || "weekly",
      title: generation.title,
      summary: generation.summary,
      markdown: generation.markdown,
      html: generation.html,
      sourceHtml: generation.sourceHtml,
      createdAt: nowIso(),
      candidateIds: candidates.map((c) => c.id),
      qa: generation.qa,
      files
    };
    getDb().prepare(`
      INSERT INTO articles
        (id, mode, title, summary, markdown, html, sourceHtml, createdAt, candidateIdsJson, qaJson, filesJson)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      article.id,
      article.mode,
      article.title,
      article.summary,
      article.markdown,
      article.html,
      article.sourceHtml,
      article.createdAt,
      toJson(article.candidateIds),
      toJson(article.qa),
      toJson(article.files)
    );
    updateTaskProgress(task.id, {
      progress: 96,
      message: "正在更新素材使用状态",
      meta: { articleId: article.id, files }
    });
    getDb().prepare(`UPDATE candidates SET status = 'used', selected = 0, updatedAt = ? WHERE id IN (${candidates.map(() => "?").join(",")})`).run(nowIso(), ...candidates.map((c) => c.id));
    finishTask(task.id, {
      status: "completed",
      message: `文章生成完成：${article.title}`,
      resultSummary: article.title,
      meta: { articleId: article.id, files }
    });
    return article;
  } catch (error) {
    finishTask(task.id, {
      status: "failed",
      message: "文章生成失败",
      error: error.message,
      resultSummary: error.message,
      meta: { body }
    });
    throw error;
  }
}

function selectCandidatesForArticle(body) {
  let candidates = [];
  if (Array.isArray(body.candidateIds) && body.candidateIds.length) {
    const stmt = getDb().prepare("SELECT * FROM candidates WHERE id = ?");
    candidates = body.candidateIds.map((candidateId) => candidateFromRow(stmt.get(candidateId))).filter(Boolean);
  } else {
    candidates = listCandidates({ selected: "true" });
  }
  return candidates;
}

function candidatesForArticle(article) {
  if (!Array.isArray(article?.candidateIds) || !article.candidateIds.length) return [];
  const stmt = getDb().prepare("SELECT * FROM candidates WHERE id = ?");
  return article.candidateIds.map((candidateId) => candidateFromRow(stmt.get(candidateId))).filter(Boolean);
}

function candidatesForDraft(draft) {
  if (!Array.isArray(draft?.candidateIds) || !draft.candidateIds.length) return [];
  const stmt = getDb().prepare("SELECT * FROM candidates WHERE id = ?");
  return draft.candidateIds.map((candidateId) => candidateFromRow(stmt.get(candidateId))).filter(Boolean);
}

async function buildSkeletonSections(config, candidates, body) {
  if (config.model?.apiKey && body.ai !== false) {
    try {
      const modelText = await callChatCompletion(
        config.model,
        [
          {
            role: "system",
            content: "你是公众号行业周报编辑助手。只基于输入素材生成文章骨架，输出 JSON，不要输出解释。"
          },
          {
            role: "user",
            content: JSON.stringify({
              task: "generate_article_skeleton",
              title: body.titleHint || "风能装备行业周报",
              requirements: body.requirements || "",
              outputShape: {
                intro: "80-140字导语",
                highlights: ["3-5条本周重点，每条不超过45字"],
                columns: ["建议栏目标题数组"]
              },
              candidates: candidates.map((candidate) => ({
                id: candidate.id,
                title: candidate.title,
                column: candidate.column,
                summary: candidate.summary
              }))
            }, null, 2)
          }
        ],
        MODEL_TIMEOUT_MS
      );
      const parsed = parseLooseJson(modelText);
      if (parsed?.intro || parsed?.highlights || parsed?.columns) {
        return normalizeDraftSections([
          {
            id: id("sec"),
            type: "intro",
            column: "weekly",
            title: "导语",
            content: String(parsed.intro || ""),
            candidateIds: candidates.slice(0, 5).map((candidate) => candidate.id),
            status: parsed.intro ? "drafted" : "empty"
          },
          {
            id: id("sec"),
            type: "highlights",
            column: "weekly",
            title: "本周重点",
            content: Array.isArray(parsed.highlights) ? parsed.highlights.map((item) => `- ${String(item).replace(/^[-\s]+/, "")}`).join("\n") : "",
            candidateIds: candidates.slice(0, 8).map((candidate) => candidate.id),
            status: parsed.highlights?.length ? "drafted" : "empty"
          },
          ...columnsFromSkeleton(parsed.columns, candidates)
        ]);
      }
    } catch {
      // Fall through to local skeleton.
    }
  }
  return localSkeletonSections(candidates);
}

function parseLooseJson(text) {
  const raw = String(text || "").trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();
  try {
    return JSON.parse(raw);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function columnsFromSkeleton(columns, candidates) {
  const normalizedColumns = Array.isArray(columns)
    ? columns.map((item) => String(item || "").trim()).filter(Boolean)
    : [];
  const usedTitles = new Set();
  const output = [];
  for (const title of normalizedColumns.slice(0, 8)) {
    const column = inferColumnFromTitle(title);
    usedTitles.add(title);
    output.push({
      id: id("sec"),
      type: "column",
      column,
      title,
      content: "",
      candidateIds: candidates.filter((candidate) => column === "weekly" || candidate.column === column).map((candidate) => candidate.id),
      status: "empty"
    });
  }
  for (const section of localColumnSections(candidates)) {
    if (!usedTitles.has(section.title)) output.push(section);
  }
  return output;
}

function localSkeletonSections(candidates) {
  const highlightLines = candidates
    .slice(0, 5)
    .map((candidate) => `- ${candidate.title.slice(0, 45)}`);
  const intro = `本期围绕风能装备行业近期公开信息，梳理政策标准、产业链项目、会员单位动态和技术进展等重点内容，便于读者快速了解一周内与装备制造、运维和市场协同相关的变化。`;
  return normalizeDraftSections([
    {
      id: id("sec"),
      type: "intro",
      column: "weekly",
      title: "导语",
      content: intro,
      candidateIds: candidates.slice(0, 5).map((candidate) => candidate.id),
      status: "drafted"
    },
    {
      id: id("sec"),
      type: "highlights",
      column: "weekly",
      title: "本周重点",
      content: highlightLines.join("\n"),
      candidateIds: candidates.slice(0, 8).map((candidate) => candidate.id),
      status: "drafted"
    },
    ...localColumnSections(candidates)
  ]);
}

function localColumnSections(candidates) {
  const grouped = new Map();
  for (const candidate of candidates) {
    const key = candidate.column || "weekly";
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(candidate);
  }
  return [...grouped.entries()].map(([column, items]) => ({
    id: id("sec"),
    type: "column",
    column,
    title: columnDisplayName(column),
    content: "",
    candidateIds: items.map((candidate) => candidate.id),
    status: "empty"
  }));
}

function normalizeDraftSections(sections) {
  return (sections || []).map((section, index) => normalizeDraftSection(section, index));
}

function normalizeDraftSection(section, index = 0) {
  return {
    id: String(section.id || id("sec")),
    type: String(section.type || "column"),
    column: String(section.column || "weekly"),
    title: String(section.title || columnDisplayName(section.column || "weekly")).trim(),
    content: String(section.content || "").trim(),
    candidateIds: Array.isArray(section.candidateIds) ? section.candidateIds.map(String) : [],
    status: section.status || (section.content ? "drafted" : "empty"),
    generationMode: String(section.generationMode || ""),
    generationMessage: String(section.generationMessage || ""),
    generationError: String(section.generationError || ""),
    generatedAt: String(section.generatedAt || ""),
    order: Number.isFinite(Number(section.order)) ? Number(section.order) : index
  };
}

function sectionStatusFromGeneration(mode) {
  if (mode === "failed") return "failed";
  if (mode === "local_fallback") return "fallback";
  return "drafted";
}

function columnDisplayName(column) {
  const labels = {
    policy_standard: "政策、标准和认证动态",
    member_updates: "会员单位动态",
    projects: "项目、招投标和装机动态",
    reports: "技术报告",
    events: "会议活动",
    industry_chain: "产业链动态",
    international: "国际动态",
    weekly: "行业综合动态"
  };
  return labels[column] || "新增栏目";
}

function inferColumnFromTitle(title) {
  const text = String(title || "");
  if (/政策|标准|认证/.test(text)) return "policy_standard";
  if (/会员|企业|单位/.test(text)) return "member_updates";
  if (/项目|招投标|装机|中标/.test(text)) return "projects";
  if (/技术|报告|论文/.test(text)) return "reports";
  if (/会议|活动|论坛|培训/.test(text)) return "events";
  if (/产业链|供应链|装备|运维/.test(text)) return "industry_chain";
  if (/国际|海外|全球/.test(text)) return "international";
  return "weekly";
}

async function writeDraftSectionContent(config, section, candidates, body = {}) {
  const fallbackMode = body.fallbackMode === "strict" ? "strict" : "local_fallback";
  let modelError = "";
  if (config.model?.apiKey && body.ai !== false) {
    try {
      const text = await callChatCompletion(
        config.model,
        [
          {
            role: "system",
            content: [
              "你是风能装备公众号编辑助手。只写当前段落，不写整篇文章。",
              "只基于输入素材，不编造事实和数据。",
              "不要出现内部流程话术。",
              "输出 Markdown 片段，不要输出标题之外的解释。"
            ].join("\n")
          },
          {
            role: "user",
            content: JSON.stringify({
              task: "write_single_section",
              articleTitle: body.title,
              sectionTitle: section.title,
              sectionType: section.type,
              requirement: body.requirement || "",
              candidates: candidates.map((candidate) => ({
                title: candidate.title,
                sourceName: candidate.sourceName,
                url: candidate.url,
                summary: candidate.summary,
                bodyText: String(candidate.bodyText || "").slice(0, 1200)
              }))
            }, null, 2)
          }
        ],
        MODEL_TIMEOUT_MS
      );
      const cleaned = cleanPublicationMarkdown(text).replace(/^#\s+.+$/m, "").trim();
      if (cleaned.length >= 40) {
        return {
          content: cleaned,
          mode: "deepseek",
          message: "DeepSeek 已生成本段内容。",
          error: ""
        };
      }
      modelError = "DeepSeek 返回内容过短，未达到可用标准。";
    } catch (error) {
      modelError = sectionGenerationErrorMessage(error);
    }
  } else {
    modelError = body.ai === false ? "本次请求未调用 DeepSeek。" : "系统尚未配置 DeepSeek API Key。";
  }
  if (fallbackMode === "strict") {
    return {
      content: String(section.content || "").trim(),
      mode: "failed",
      message: "DeepSeek 生成失败，本次未使用本地兜底。",
      error: modelError
    };
  }
  return {
    content: localDraftSectionContent(section, candidates),
    mode: "local_fallback",
    message: "DeepSeek 生成未完成，已使用本地兜底内容。",
    error: modelError
  };
}

function sectionGenerationErrorMessage(error) {
  const message = error instanceof Error ? error.message : String(error || "未知原因");
  if (/abort|timeout|timed out/i.test(message)) return "DeepSeek 响应超时，请稍后重新生成。";
  if (/401|unauthori[sz]ed|invalid api key/i.test(message)) return "DeepSeek API Key 无效或权限不足。";
  if (/402|quota|balance|insufficient|billing/i.test(message)) return "DeepSeek 账户额度不足或计费状态异常。";
  if (/429|rate limit|too many/i.test(message)) return "DeepSeek 请求过于频繁，请稍后重新生成。";
  if (/network|fetch failed|ECONN|ENOTFOUND|ETIMEDOUT/i.test(message)) return "网络连接失败，无法访问 DeepSeek 服务。";
  return message.slice(0, 300);
}

function localDraftSectionContent(section, candidates) {
  if (section.type === "highlights") {
    return candidates.slice(0, 5).map((candidate) => `- ${candidate.title}`).join("\n");
  }
  if (section.type === "intro") {
    return `本期围绕${candidates.slice(0, 3).map((candidate) => candidate.title).join("、")}等公开信息展开整理，重点关注风能装备行业在政策标准、产业链项目和技术应用方面的最新动态。`;
  }
  const lines = [];
  for (const candidate of candidates) {
    lines.push(`### ${candidate.title}`, "");
    lines.push(candidate.summary || "该公开信息已纳入本栏目整理。");
    if (candidate.bodyText) lines.push("", `摘录：${String(candidate.bodyText).slice(0, 260)}`);
    lines.push("", `来源：${candidate.sourceName}${candidate.url ? `（${candidate.url}）` : ""}`, "");
  }
  return lines.join("\n").trim();
}

function draftToMarkdown(draft, candidates) {
  const lines = [`# ${draft.title}`, ""];
  for (const section of draft.sections.sort((a, b) => Number(a.order || 0) - Number(b.order || 0))) {
    if (!section.content.trim()) continue;
    if (section.type === "intro") {
      lines.push(section.content.trim(), "");
      continue;
    }
    lines.push(`## ${section.title}`, "", section.content.trim(), "");
  }
  lines.push("免责声明：本文仅基于公开信息整理，不构成任何推荐、认证或商业背书，发布前请以原始公开来源为准。");
  return lines.join("\n");
}

function buildArticleSummary(draft, candidates) {
  const highlight = draft.sections.find((section) => section.type === "highlights")?.content || "";
  const firstHighlight = highlight.split(/\r?\n/).map((line) => line.replace(/^[-\s]+/, "").trim()).find(Boolean);
  return firstHighlight || candidates.slice(0, 3).map((candidate) => candidate.title).join("；");
}

function validateArticleInput(candidates, body) {
  if (candidates.length < 3) {
    const error = new Error(`素材不足：至少需要 3 条已选候选，当前只有 ${candidates.length} 条。`);
    error.statusCode = 400;
    throw error;
  }
  if (candidates.length > 40) {
    const error = new Error(`已选素材过多：当前 ${candidates.length} 条。建议先筛选为 8-20 条重点素材，最多不要超过 40 条。`);
    error.statusCode = 400;
    throw error;
  }
  if ((body.mode || "weekly") === "weekly") {
    const stale = candidates.filter((candidate) => !isWeeklyCandidateFresh(candidate));
    if (stale.length) {
      const error = new Error(`行业周报只能使用最近 ${WEEKLY_WINDOW_DAYS} 天的素材，请重新采集或移除过期素材。`);
      error.statusCode = 400;
      throw error;
    }
  }
  if (body.strictSourceCheck !== false) {
    const sourceMissing = candidates.filter((c) => /policy_standard|projects/.test(c.column) && !c.url);
    if (sourceMissing.length) {
      const error = new Error("政策、标准、项目类素材必须保留来源链接，请补充后再生成。");
      error.statusCode = 400;
      throw error;
    }
    const memberPending = candidates.filter((c) => c.isMemberUpdate && c.reviewStatus !== "confirmed");
    if (memberPending.length) {
      const error = new Error("会员单位动态必须先人工确认，再进入发布稿。");
      error.statusCode = 400;
      throw error;
    }
  }
}

async function buildArticle(config, candidates, body) {
  const notes = [];
  let markdown;
  if (config.model?.apiKey) {
    try {
      markdown = await callModelForArticle(config, candidates, body);
    } catch (error) {
      notes.push({ level: "warning", title: "文章生成 Agent 失败", detail: error.message });
    }
  } else {
    notes.push({ level: "warning", title: "未配置 API Key", detail: "当前文章由本地模板生成，需人工深度编辑。" });
  }
  if (!markdown || markdown.trim().length < 400) {
    markdown = buildTemplateMarkdown(config, candidates, body, notes);
  }
  if (body.titleHint) {
    const titleLine = `# ${body.titleHint}`;
    markdown = /^#\s+.+$/m.test(markdown)
      ? markdown.replace(/^#\s+.+$/m, titleLine)
      : `${titleLine}\n\n${markdown}`;
  }
  markdown = cleanPublicationMarkdown(markdown);
  markdown = ensureCandidateCoverageMarkdown(markdown, candidates);
  markdown = ensureFullSourceListMarkdown(markdown, candidates);
  const title = extractTitle(markdown) || body.titleHint || "风能装备行业周报";
  const sourceHtml = markdownToWechatHtml(markdown, getArticleTemplate(body.templateId));
  const html = buildPreviewHtml(title, sourceHtml);
  let qa = qaArticle(markdown, candidates, config, notes);
  if (config.model?.apiKey) {
    try {
      qa = mergeQaReports(qa, await qualityCheckArticleWithAgent(config, markdown, candidates, body));
    } catch (error) {
      qa = mergeQaReports(qa, {
        passed: true,
        score: qa.score,
        checks: [{ level: "warning", title: "成稿质检 Agent 失败", detail: error.message }]
      });
    }
  }
  return {
    title,
    summary: candidates.slice(0, 3).map((c) => c.title).join("；"),
    markdown,
    html,
    sourceHtml,
    qa
  };
}

async function callModelForArticle(config, candidates, body) {
  return writeArticleWithAgent(config, candidates, body);
}

async function callChatCompletion(modelConfig, messages, timeoutMs) {
  const apiBase = String(modelConfig.apiBase || "").replace(/\/+$/, "");
  assertAllowedModelApiBase(apiBase);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${apiBase}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${modelConfig.apiKey}`
      },
      body: JSON.stringify({
        model: modelConfig.model,
        messages,
        temperature: Number(modelConfig.temperature ?? 0.2)
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error?.message || `模型接口返回 HTTP ${response.status}`);
    }
    return String(payload.choices?.[0]?.message?.content || "").trim();
  } finally {
    clearTimeout(timer);
  }
}

function buildTemplateMarkdown(config, candidates, body, notes = []) {
  const title = body.titleHint || "风能装备行业周报";
  const grouped = new Map();
  for (const candidate of candidates) {
    const key = candidate.column || "weekly";
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(candidate);
  }
  const lines = [
    `# ${title}`,
    "",
    `本稿基于${candidates.length}条公开素材整理，供${config.accountName}参考。`,
    "",
    "## 本周重点",
    ""
  ];
  candidates.slice(0, 5).forEach((item) => {
    lines.push(`- ${item.title}：${item.summary}`);
  });
  const labels = {
    policy_standard: "政策、标准和认证动态",
    member_updates: "会员单位公开动态",
    projects: "项目、招投标和装机动态",
    reports: "技术论文和报告速览",
    events: "会议、培训和活动信息",
    industry_chain: "风能装备产业链动态",
    international: "国际风能装备动态",
    weekly: "行业综合动态"
  };
  for (const [column, items] of grouped.entries()) {
    lines.push("", `## ${labels[column] || column}`, "");
    for (const item of items) {
      lines.push(`### ${item.title}`);
      lines.push("");
      lines.push(`${item.summary}${item.url ? ` 来源：${item.url}` : " 来源链接待补充。"}`);
      if (item.bodyText) lines.push(`\n摘录：${item.bodyText.slice(0, 320)}`);
      lines.push("");
    }
  }
  lines.push("", "## 来源列表", "");
  candidates.forEach((item, index) => lines.push(`${index + 1}. ${item.title}｜${item.sourceName}${item.url ? `｜${item.url}` : "｜来源链接待补充"}`));
  lines.push("", "免责声明：本文仅基于公开信息整理，不构成任何推荐、认证或商业背书，发布前请以原始公开来源为准。");
  return `${lines.join("\n")}\n`;
}

function cleanPublicationMarkdown(markdown) {
  let text = String(markdown || "");
  const internalLinePatterns = [
    /（以上为本机生成示例要点，不代表实际编辑确认文本）/g,
    /\(以上为本机生成示例要点，不代表实际编辑确认文本\)/g,
    /以上为本机生成示例要点，不代表实际编辑确认文本[。.]?/g,
    /当前文章由本地模板生成，需人工深度编辑[。.]?/g,
    /本机生成示例要点/g,
    /不代表实际编辑确认文本/g
  ];
  for (const pattern of internalLinePatterns) text = text.replace(pattern, "");
  text = text.replace(/本稿基于(\d+)条公开素材整理，供(.+?)发布前审核使用。/g, "本稿基于$1条公开素材整理，供$2参考。");
  text = text.replace(/适合进入候选池后人工复核/g, "可作为行业动态参考");
  text = text.replace(/进入候选池/g, "纳入本期整理");
  text = text.replace(/人工复核/g, "核对");
  text = text.replace(/\n##\s*发布前复核提示\s*\n[\s\S]*?(?=\n##\s+|$)/g, "\n");
  text = text.replace(/\n\*\*##\s*发布前复核提示\*\*\s*\n[\s\S]*?(?=\n\*\*##\s+|\n##\s+|$)/g, "\n");
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+$/g, ""))
    .filter((line, index, lines) => !(line.trim() === "" && lines[index - 1]?.trim() === ""))
    .join("\n")
    .trim() + "\n";
}

function ensureCandidateCoverageMarkdown(markdown, candidates) {
  const nonDuplicateCandidates = [];
  for (const candidate of candidates) {
    const duplicate = nonDuplicateCandidates.some((existing) => isSameCandidateStory(existing, candidate));
    if (!duplicate) nonDuplicateCandidates.push(candidate);
  }

  const missing = nonDuplicateCandidates.filter((candidate) => !candidateCoveredInMarkdown(markdown, candidate));
  if (!missing.length) return markdown;

  const extraLines = ["", "## 补充动态", ""];
  for (const candidate of missing) {
    extraLines.push(`### ${candidate.title}`);
    extraLines.push("");
    extraLines.push(candidate.summary || "该条公开素材已纳入本期周报，发布前可结合原文进一步核对细节。");
    if (candidate.bodyText) extraLines.push("", `摘录：${String(candidate.bodyText).slice(0, 260)}`);
    extraLines.push("", `来源：${candidate.sourceName}${candidate.url ? `（${candidate.url}）` : ""}`, "");
  }

  const insertion = `${extraLines.join("\n")}\n`;
  const sourceIndex = markdown.search(/\n##\s*(来源列表|素材来源)\s*\n/);
  if (sourceIndex >= 0) return `${markdown.slice(0, sourceIndex)}${insertion}${markdown.slice(sourceIndex)}`;
  const disclaimerIndex = markdown.search(/\n(?:\*\*)?免责声明[：:]/);
  if (disclaimerIndex >= 0) return `${markdown.slice(0, disclaimerIndex)}${insertion}${markdown.slice(disclaimerIndex)}`;
  return `${markdown.trim()}\n${insertion}`;
}

function ensureFullSourceListMarkdown(markdown, candidates) {
  const sourceLines = ["", "## 来源列表", ""];
  candidates.forEach((candidate, index) => {
    const parts = [candidate.title, candidate.sourceName, candidate.url].filter(Boolean);
    sourceLines.push(`${index + 1}. ${parts.join("｜")}`);
  });
  const sourceBlock = `${sourceLines.join("\n")}\n`;

  let output = String(markdown || "").trim();
  output = output.replace(
    /\n\*{0,2}##\s*来源列表\*{0,2}\s*\n[\s\S]*?(?=\n---\s*\n|\n\*{0,2}免责声明[：:]|$)/,
    ""
  );

  const disclaimerIndex = output.search(/\n(?:---\s*\n\s*)?\*{0,2}免责声明[：:]/);
  if (disclaimerIndex >= 0) {
    return `${output.slice(0, disclaimerIndex).trim()}\n${sourceBlock}${output.slice(disclaimerIndex)}`;
  }
  return `${output}\n${sourceBlock}`;
}

function candidateCoveredInMarkdown(markdown, candidate) {
  const bodyText = String(markdown || "").split(/\n##\s*(来源列表|素材来源)\s*\n/)[0];
  const text = normalizeStoryText(bodyText);
  const title = normalizeStoryText(candidate.title);
  if (!title) return true;
  if (text.includes(title)) return true;
  const compactTitle = title.replace(/风能产业$/, "");
  if (compactTitle.length >= 10 && text.includes(compactTitle)) return true;
  const grams = new Set();
  for (let index = 0; index <= compactTitle.length - 4; index += 1) {
    const gram = compactTitle.slice(index, index + 4);
    if (!/风能产业|正式发布|成功过会|新能源|有限公司/.test(gram)) grams.add(gram);
  }
  const gramList = [...grams];
  if (!gramList.length) return false;
  const hits = gramList.filter((gram) => text.includes(gram)).length;
  return hits >= Math.min(4, Math.ceil(gramList.length * 0.32));
}

function isSameCandidateStory(a, b) {
  const urlA = normalizeUrlForCompare(a.url);
  const urlB = normalizeUrlForCompare(b.url);
  if (urlA && urlB && urlA === urlB) return true;
  const titleA = normalizeStoryText(a.title);
  const titleB = normalizeStoryText(b.title);
  if (!titleA || !titleB) return false;
  if (titleA === titleB) return true;
  if (Math.min(titleA.length, titleB.length) >= 10 && (titleA.includes(titleB) || titleB.includes(titleA))) return true;
  return false;
}

function normalizeStoryText(value) {
  return String(value || "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[｜|]\s*https?:\/\/\S+/g, "")
    .replace(/[-—_｜|：:，,。.、\s"'“”‘’（）()【】\[\]]/g, "")
    .toLowerCase();
}

function normalizeUrlForCompare(value) {
  return String(value || "").trim().replace(/[?#].*$/, "").replace(/\/+$/, "");
}

function extractTitle(markdown) {
  return /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim() || "";
}

function markdownToWechatHtml(markdown, template = null) {
  const lines = String(markdown || "").split(/\r?\n/);
  const title = extractTitle(markdown) || "风能装备行业周报";
  const intro = [];
  const sections = [];
  let currentSection = null;
  let currentItem = null;

  const finishItem = () => {
    if (currentItem && currentSection) currentSection.items.push(currentItem);
    currentItem = null;
  };
  const finishSection = () => {
    finishItem();
    if (currentSection) sections.push(currentSection);
    currentSection = null;
  };
  const ensureSection = (name = "本期内容", special = false) => {
    if (!currentSection) currentSection = { title: name, special, paragraphs: [], items: [] };
    return currentSection;
  };
  const startSection = (name, special = false) => {
    finishSection();
    currentSection = { title: cleanMarkdownLabel(name), special, paragraphs: [], items: [] };
  };
  const startItem = (name) => {
    finishItem();
    ensureSection();
    currentItem = { title: cleanItemTitle(name), source: "", paragraphs: [] };
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line === "---") continue;
    if (line.startsWith("# ")) continue;
    if (line.startsWith("## ")) {
      const heading = cleanMarkdownLabel(line.slice(3));
      startSection(heading, isSpecialHeading(heading));
      continue;
    }
    if (line.startsWith("### ")) {
      const heading = cleanMarkdownLabel(line.slice(4));
      startItem(heading);
      continue;
    }

    const boldWrappedHeading = /^\*\*(#{2,3})\s+(.+?)\*\*$/.exec(line);
    if (boldWrappedHeading) {
      const heading = cleanMarkdownLabel(boldWrappedHeading[2]);
      if (boldWrappedHeading[1] === "###") startItem(heading);
      else startSection(heading, isSpecialHeading(heading));
      continue;
    }

    if (/^\*{0,2}来源[：:]\*{0,2}$/.test(line) || /^来源列表$/.test(line)) {
      startSection("来源列表", true);
      continue;
    }
    const disclaimerLine = /^\*{0,2}免责声明[：:]\*{0,2}\s*(.+)$/.exec(line);
    if (disclaimerLine) {
      startSection("免责声明", true);
      currentSection.paragraphs.push(disclaimerLine[1]);
      continue;
    }

    const boldOnly = /^\*\*(.+?)\*\*$/.exec(line);
    if (boldOnly) {
      const label = cleanMarkdownLabel(boldOnly[1]);
      if (/导语|摘要|总览|发布前复核|来源列表|资料来源|^来源$|免责声明/.test(label)) {
        if (/导语|摘要|总览/.test(label) && !currentSection) {
          intro.push({ label, text: "" });
        } else {
          startSection(label, true);
        }
      } else {
        startItem(label);
      }
      continue;
    }

    const sourceOnly = /^\*(来源[:：].+?)\*$/.exec(line);
    if (sourceOnly && currentItem) {
      currentItem.source = cleanMarkdownLabel(sourceOnly[1]).replace(/^来源[:：]\s*/, "");
      continue;
    }
    const sourcePlain = /^来源[:：]\s*(.+)$/.exec(line);
    if (sourcePlain && currentItem) {
      currentItem.source = cleanMarkdownLabel(sourcePlain[1]);
      continue;
    }

    const bulletStrong = /^[-•]\s*\*\*(.+?)\*\*$/.exec(line);
    if (bulletStrong) {
      startItem(bulletStrong[1]);
      continue;
    }

    const bulletTitle = /^[-•]\s*(?:\*\*标题[:：]\*\*|标题[:：])\s*(.+)$/.exec(line);
    if (bulletTitle) {
      startItem(bulletTitle[1]);
      continue;
    }

    const text = cleanParagraphText(line);
    if (!text) continue;
    if (currentItem) {
      currentItem.paragraphs.push(text);
    } else if (currentSection) {
      currentSection.paragraphs.push(text);
    } else {
      intro.push({ label: "", text });
    }
  }
  finishSection();

  return renderWechatArticleLayout({ title, intro, sections, template });
}

function renderWechatArticleLayout({ title, intro, sections, template }) {
  const style = articleTemplateStyle(template);
  if (style.layout === "report") return renderReportArticleLayout(title, intro, sections, style);
  if (style.layout === "news") return renderNewsArticleLayout(title, intro, sections, style);
  if (style.layout === "cards") return renderCardArticleLayout(title, intro, sections, style);
  return renderBriefArticleLayout(title, intro, sections, style);
}

function articleTemplateStyle(template = {}) {
  const accent = normalizeColor(template?.accentColor, "#0e7490");
  const border = normalizeColor(template?.borderColor, "#cbdce8");
  const background = normalizeColor(template?.backgroundColor, "#eef4f8");
  const heading = normalizeColor(template?.headingColor, "#0f172a");
  return {
    layout: template?.layoutKey || "brief",
    accent,
    border,
    background,
    heading,
    tint: tintColor(accent, "f2"),
    faint: tintColor(accent, "f7"),
    body: "#3f4c56",
    muted: "#64748b"
  };
}

function renderBriefArticleLayout(title, intro, sections, style) {
  const date = formatArticleDate();
  const html = [];
  html.push(`<div data-template-layout="${escapeHtml(style.layout)}" style="font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;background-color:${style.background};padding:18px 12px;color:#334155;line-height:1.8;">`);
  html.push(`<div style="background-color:#ffffff;border:1px solid ${style.border};border-top:5px solid ${style.accent};border-radius:16px;padding:22px 18px;margin-bottom:22px;">`);
  html.push(`<div style="border-left:5px solid ${style.accent};padding-left:15px;">`);
  html.push(`<p style="font-size:12px;color:${style.accent};font-weight:800;letter-spacing:1.4px;margin:0 0 10px 0;">某行业协会内容运营部</p>`);
  html.push(`<h1 style="color:${style.heading};font-size:26px;font-weight:850;margin:0 0 12px 0;letter-spacing:0.2px;line-height:1.4;">${escapeHtml(title)}</h1>`);
  html.push(`<p style="color:${style.muted};font-size:13px;margin:0;line-height:1.8;">本期整理日期：${escapeHtml(date)}　｜　信息来源：公开渠道</p>`);
  html.push(`</div>`);
  html.push(`</div>`);

  const introTexts = intro.map((item) => item.text || "").filter(Boolean);
  if (introTexts.length) {
    html.push(`<div style="background-color:#ffffff;border:1px solid ${style.border};border-left:5px solid ${style.accent};padding:18px 18px;border-radius:14px;margin-bottom:22px;">`);
    html.push(`<p style="font-size:13px;color:${style.heading};font-weight:850;margin:0 0 12px 0;letter-spacing:0.4px;"><span style="display:inline-block;background-color:${style.accent};color:#ffffff;border-radius:6px;padding:1px 8px;margin-right:8px;font-size:11px;letter-spacing:1px;">导读</span>本期看点</p>`);
    for (const text of introTexts) html.push(articleParagraph(text, "margin:0 0 10px 0;", style));
    html.push(`</div>`);
  }

  let visibleSectionIndex = 0;
  sections.forEach((section) => {
    if (section.special) {
      html.push(renderSpecialSection(section, style, "brief"));
      return;
    }
    if (!section.paragraphs.length && !section.items.length) return;
    visibleSectionIndex += 1;
    html.push(`<div style="background-color:#ffffff;border:1px solid ${style.border};border-left:5px solid ${style.accent};border-radius:14px;padding:20px 18px;margin-bottom:22px;">`);
    html.push(`<div style="padding-bottom:12px;margin-bottom:14px;border-bottom:1px solid ${style.border};">`);
    html.push(`<p style="font-size:11px;color:${style.accent};font-weight:850;letter-spacing:1.4px;margin:0 0 5px 0;">栏目 ${String(visibleSectionIndex).padStart(2, "0")}</p>`);
    html.push(`<h2 style="color:${style.heading};font-size:18px;font-weight:850;margin:0;line-height:1.45;">${escapeHtml(section.title)}</h2>`);
    html.push(`</div>`);
    for (const text of section.paragraphs) html.push(articleParagraph(text, "margin:0 0 12px 0;", style));
    section.items.forEach((item, itemIndex) => html.push(renderArticleItem(item, itemIndex, style)));
    html.push(`</div>`);
  });

  html.push(`</div>`);
  return html.join("\n");
}

function renderReportArticleLayout(title, intro, sections, style) {
  const date = formatArticleDate();
  const html = [];
  html.push(`<div data-template-layout="${escapeHtml(style.layout)}" style="font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;background-color:${style.background};padding:22px 14px;color:#263445;line-height:1.85;">`);
  html.push(`<div style="background-color:#ffffff;border:1px solid ${style.border};border-radius:10px;padding:24px 22px;margin-bottom:18px;">`);
  html.push(`<p style="font-size:12px;color:${style.accent};font-weight:900;letter-spacing:2px;margin:0 0 12px 0;">行业工作部 · 周报成稿</p>`);
  html.push(`<h1 style="color:${style.heading};font-size:27px;font-weight:900;margin:0;line-height:1.35;">${escapeHtml(title)}</h1>`);
  html.push(`<p style="color:${style.muted};font-size:13px;margin:14px 0 0 0;">${escapeHtml(date)} / 公开信息整理 / 发布前请核对来源</p>`);
  html.push(`</div>`);
  renderIntroBlock(html, intro, style, "本期导读", "report");
  renderContentSections(html, sections, style, "report");
  html.push(`</div>`);
  return html.join("\n");
}

function renderNewsArticleLayout(title, intro, sections, style) {
  const date = formatArticleDate();
  const html = [];
  html.push(`<div data-template-layout="${escapeHtml(style.layout)}" style="font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;background-color:#ffffff;padding:18px 12px;color:#2f3b49;line-height:1.9;">`);
  html.push(`<div style="background-color:${style.faint};border:1px solid ${style.border};border-radius:18px;padding:24px 20px;margin-bottom:20px;">`);
  html.push(`<p style="display:inline-block;background-color:#ffffff;color:${style.accent};border:1px solid ${style.border};border-radius:999px;padding:3px 12px;font-size:12px;font-weight:850;margin:0 0 14px 0;">风能装备行业动态</p>`);
  html.push(`<h1 style="color:${style.heading};font-size:26px;font-weight:900;margin:0;line-height:1.38;">${escapeHtml(title)}</h1>`);
  html.push(`<p style="color:${style.muted};font-size:13px;margin:12px 0 0 0;">整理日期：${escapeHtml(date)}</p>`);
  html.push(`</div>`);
  renderIntroBlock(html, intro, style, "快速浏览", "news");
  renderContentSections(html, sections, style, "news");
  html.push(`</div>`);
  return html.join("\n");
}

function renderCardArticleLayout(title, intro, sections, style) {
  const date = formatArticleDate();
  const html = [];
  html.push(`<div data-template-layout="${escapeHtml(style.layout)}" style="font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;background-color:${style.background};padding:18px 12px;color:#263445;line-height:1.85;">`);
  html.push(`<div style="background-color:#0b1220;border-radius:20px;padding:24px 20px;margin-bottom:18px;color:#ffffff;">`);
  html.push(`<p style="font-size:12px;color:${style.accent};font-weight:900;letter-spacing:2px;margin:0 0 12px 0;">WIND EQUIPMENT WEEKLY</p>`);
  html.push(`<h1 style="font-size:28px;font-weight:900;margin:0;line-height:1.34;color:#ffffff;">${escapeHtml(title)}</h1>`);
  html.push(`<p style="font-size:13px;color:#cbd5e1;margin:12px 0 0 0;">${escapeHtml(date)} · 某行业协会内容运营部</p>`);
  html.push(`</div>`);
  renderIntroBlock(html, intro, style, "本期提示", "cards");
  renderContentSections(html, sections, style, "cards");
  html.push(`</div>`);
  return html.join("\n");
}

function renderIntroBlock(html, intro, style, label, variant) {
  const introTexts = intro.map((item) => item.text || "").filter(Boolean);
  if (!introTexts.length) return;
  const left = variant === "news" ? "0" : `5px solid ${style.accent}`;
  html.push(`<div style="background-color:#ffffff;border:1px solid ${style.border};border-left:${left};padding:18px 18px;border-radius:${variant === "report" ? "10px" : "16px"};margin-bottom:20px;">`);
  html.push(`<p style="font-size:13px;color:${style.heading};font-weight:900;margin:0 0 12px 0;"><span style="display:inline-block;background-color:${style.tint};color:${style.accent};border:1px solid ${style.border};border-radius:999px;padding:2px 10px;margin-right:8px;font-size:11px;">${escapeHtml(label)}</span></p>`);
  for (const text of introTexts) html.push(articleParagraph(text, "margin:0 0 10px 0;", style));
  html.push(`</div>`);
}

function renderContentSections(html, sections, style, variant) {
  let visibleSectionIndex = 0;
  sections.forEach((section) => {
    if (section.special) {
      html.push(renderSpecialSection(section, style, variant));
      return;
    }
    if (!section.paragraphs.length && !section.items.length) return;
    visibleSectionIndex += 1;
    const radius = variant === "report" ? "10px" : "16px";
    const borderLeft = variant === "news" ? "0" : `5px solid ${style.accent}`;
    html.push(`<div style="background-color:#ffffff;border:1px solid ${style.border};border-left:${borderLeft};border-radius:${radius};padding:20px 18px;margin-bottom:20px;">`);
    html.push(`<div style="padding-bottom:12px;margin-bottom:14px;border-bottom:1px solid ${style.border};">`);
    const marker = variant === "cards" ? "PART" : "栏目";
    html.push(`<p style="font-size:11px;color:${style.accent};font-weight:900;letter-spacing:1.3px;margin:0 0 6px 0;">${marker} ${String(visibleSectionIndex).padStart(2, "0")}</p>`);
    html.push(`<h2 style="color:${style.heading};font-size:${variant === "cards" ? "19px" : "18px"};font-weight:900;margin:0;line-height:1.45;">${escapeHtml(section.title)}</h2>`);
    html.push(`</div>`);
    for (const text of section.paragraphs) html.push(articleParagraph(text, "margin:0 0 12px 0;", style));
    section.items.forEach((item, itemIndex) => html.push(renderArticleItem(item, itemIndex, style, variant)));
    html.push(`</div>`);
  });
}

function cleanMarkdownLabel(value) {
  return String(value || "")
    .replace(/^\s*[-•]\s*/, "")
    .replace(/\*\*/g, "")
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .replace(/[：:]\s*$/g, "")
    .trim();
}

function cleanItemTitle(value) {
  return cleanMarkdownLabel(value)
    .replace(/^标题[：:]\s*/, "")
    .trim();
}

function cleanParagraphText(value) {
  const text = String(value || "")
    .replace(/^\s*[-•]\s+/, "")
    .replace(/^>\s*/, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || text === "---") return "";
  return text;
}

function formatArticleDate() {
  const d = new Date();
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

function inlineMarkdown(value, style = {}) {
  const accent = style.accent || "#0e7490";
  const heading = style.heading || "#0f172a";
  const muted = style.muted || "#64748b";
  let output = escapeHtml(value);
  output = output.replace(
    /\[([^\]]+)\]\s*\(([^)]+)\)/g,
    (_, text, url) => {
      const href = safeArticleHref(url);
      return href
        ? `<a href="${escapeHtml(href)}" style="color:${accent};text-decoration:none;font-weight:700;word-break:break-all;">${escapeHtml(text.trim())}</a>`
        : escapeHtml(text.trim());
    }
  );
  output = output.replace(
    /\*\*([^*]+)\*\*/g,
    `<strong style="color:${heading};font-weight:800;">$1</strong>`
  );
  output = output.replace(
    /(^|[\s>])\*([^*]+)\*/g,
    `$1<em style="color:${muted};font-style:normal;">$2</em>`
  );
  return output;
}

function safeArticleHref(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.toString() : "";
  } catch {
    return "";
  }
}

function articleParagraph(text, extraStyle = "", style = {}) {
  const content = inlineMarkdown(text, style);
  if (!content) return "";
  return `<p style="font-size:14px;color:${style.body || "#3f4c56"};line-height:1.95;text-align:justify;margin:0 0 12px 0;${extraStyle}">${content}</p>`;
}

function renderArticleItem(item, itemIndex, style = {}, variant = "brief") {
  const title = item.title || "待复核素材";
  const paragraphs = item.paragraphs?.filter(Boolean) || [];
  const html = [];
  const itemBg = variant === "cards" ? "#ffffff" : variant === "news" ? style.faint || "#f8fbfd" : "#f8fbfd";
  const radius = variant === "report" ? "10px" : "12px";
  const label = variant === "report" ? "条目" : variant === "news" ? "信息" : "重点动态";
  const leftBorder = variant === "cards" ? `border-left:4px solid ${style.accent || "#0e7490"};` : "";
  html.push(`<div style="background-color:${itemBg};border:1px solid ${style.border || "#d7e3ec"};${leftBorder}border-radius:${radius};padding:15px 16px;margin:13px 0 0 0;">`);
  html.push(`<p style="font-size:11px;color:${style.accent || "#0e7490"};font-weight:850;letter-spacing:1.2px;margin:0 0 7px 0;"><span style="display:inline-block;width:22px;height:22px;line-height:22px;text-align:center;border-radius:7px;background-color:${style.tint || "#e8f5f8"};border:1px solid ${style.border || "#9cc8d6"};margin-right:8px;">${String(itemIndex + 1).padStart(2, "0")}</span>${label}</p>`);
  html.push(`<p style="font-size:15px;color:${style.heading || "#0f172a"};font-weight:850;line-height:1.55;margin:0 0 9px 0;">${escapeHtml(title)}</p>`);
  if (item.source) {
    html.push(`<p style="display:inline-block;background-color:${style.tint || "#e8f5f8"};color:${style.accent || "#0e7490"};border-radius:999px;font-size:12px;line-height:1.6;padding:2px 10px;margin:0 0 12px 0;">来源：${escapeHtml(item.source)}</p>`);
  }
  if (paragraphs.length) {
    paragraphs.forEach((text) => html.push(articleParagraph(text, "margin:0 0 10px 0;", style)));
  } else {
    html.push(`<p style="font-size:13px;color:#718096;line-height:1.85;margin:0;">该条公开素材已纳入本期整理，可结合原始来源进一步核对正文要点。</p>`);
  }
  html.push(`</div>`);
  return html.join("\n");
}

function renderSpecialSection(section, style = {}, variant = "brief") {
  const title = cleanMarkdownLabel(section.title || "发布前复核");
  const lines = [...(section.paragraphs || [])];
  for (const item of section.items || []) {
    lines.push(item.title);
    lines.push(...(item.paragraphs || []));
  }
  if (!lines.length) return "";

  const isSourceList = /来源/.test(title);
  const isDisclaimer = /免责声明/.test(title);
  const isReview = /复核|审核/.test(title);
  if (isReview) return "";
  const html = [];
  const border = style.border || "#cbdce8";
  const bg = isDisclaimer ? (style.faint || "#f0f9ff") : "#ffffff";
  const radius = variant === "report" ? "10px" : "14px";
  html.push(`<div style="background-color:${bg};border:1px solid ${border};border-radius:${radius};padding:18px 16px;margin-bottom:22px;">`);
  html.push(`<p style="font-size:12px;color:${style.accent || "#0e7490"};font-weight:800;letter-spacing:1.8px;margin:0 0 12px 0;">${escapeHtml(sectionLabel(title))}</p>`);

  if (isSourceList) {
    lines.forEach((line) => {
      const text = cleanParagraphText(line).replace(/^\d+[.、]\s*/, "");
      if (!text) return;
      html.push(`<div style="padding:9px 0;border-bottom:1px dashed ${border};">${articleParagraph(text, "font-size:13px;line-height:1.75;margin:0;text-align:left;", style)}</div>`);
    });
  } else if (isReview) {
    lines.forEach((line, index) => {
      const text = cleanParagraphText(line).replace(/^[-\d.、\s]+/, "");
      if (!text) return;
      html.push(`<div style="background-color:#f8fbfd;border-radius:8px;padding:10px 12px;margin:${index ? "8px" : "0"} 0 0 0;">`);
      html.push(`<p style="font-size:13px;color:${style.body || "#3f4c56"};line-height:1.75;margin:0;"><strong style="color:${style.accent || "#0e7490"};margin-right:8px;">${String(index + 1).padStart(2, "0")}</strong>${inlineMarkdown(text, style)}</p>`);
      html.push(`</div>`);
    });
  } else {
    lines.forEach((line) => html.push(articleParagraph(cleanParagraphText(line), "font-size:13px;line-height:1.85;margin:0 0 8px 0;", style)));
  }

  html.push(`</div>`);
  return html.join("\n");
}

function sectionLabel(title) {
  if (/来源/.test(title)) return "资料来源";
  if (/免责声明/.test(title)) return "说明";
  if (/复核|审核/.test(title)) return "发布前核对";
  return title;
}

function isSpecialHeading(title) {
  return /发布前复核|复核提示|来源列表|免责声明/.test(title);
}

function buildPreviewHtml(title, bodyHtml) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; background: #e9eef2; }
    main { max-width: 760px; margin: 0 auto; min-height: 100vh; }
  </style>
</head>
<body><main>${bodyHtml}</main></body>
</html>`;
}

function qaArticle(markdown, candidates, config, notes) {
  const checks = [...notes];
  const text = String(markdown || "");
  for (const word of config.rules?.forbiddenWords || []) {
    if (hasForbiddenUsage(text, word)) checks.push({ level: "error", title: "存在禁用表达", detail: `正文包含“${word}”，请改写。` });
  }
  const sourceMissing = candidates.filter((c) => /policy_standard|projects/.test(c.column) && !c.url);
  if (sourceMissing.length) checks.push({ level: "error", title: "关键素材缺少来源链接", detail: "政策、标准、项目类内容必须补充来源链接。" });
  const memberPending = candidates.filter((c) => c.isMemberUpdate && c.reviewStatus !== "confirmed");
  if (memberPending.length) checks.push({ level: "error", title: "会员动态未人工确认", detail: "会员单位动态需确认后发布。" });
  if (text.length < 1000) checks.push({ level: "warning", title: "正文偏短", detail: "建议补充素材正文或公开摘录后再发布。" });
  const hasError = checks.some((c) => c.level === "error");
  return { passed: !hasError, score: Math.max(hasError ? 50 : 70, 100 - checks.length * 8), checks };
}

function mergeQaReports(baseQa, agentQa) {
  const baseChecks = Array.isArray(baseQa?.checks) ? baseQa.checks : [];
  const agentChecks = Array.isArray(agentQa?.checks) ? agentQa.checks : [];
  const checks = [...baseChecks, ...agentChecks.map(normalizeAgentCheck).filter(Boolean)];
  const hasError = checks.some((check) => check.level === "error");
  const baseScore = Number.isFinite(Number(baseQa?.score)) ? Number(baseQa.score) : 100;
  const agentScore = Number.isFinite(Number(agentQa?.score)) ? Number(agentQa.score) : 100;
  const score = Math.max(0, Math.min(100, Math.round(Math.min(baseScore, agentScore))));
  return {
    passed: Boolean(baseQa?.passed !== false && agentQa?.passed !== false && !hasError),
    score,
    checks
  };
}

function normalizeAgentCheck(check) {
  if (!check || typeof check !== "object") return null;
  const level = ["info", "warning", "error"].includes(check.level) ? check.level : "warning";
  const title = cleanQaText(check.title || "成稿质检提示").slice(0, 40);
  const detail = cleanQaText(check.detail || "").slice(0, 180);
  if (!title && !detail) return null;
  return { level, title: title || "成稿质检提示", detail };
}

function cleanQaText(value) {
  return String(value || "")
    .replace(/候选条目/g, "素材")
    .replace(/候选/g, "素材")
    .replace(/人工复核/g, "人工核对")
    .replace(/发布前复核/g, "发布前核对")
    .replace(/\bcolumn\b/gi, "栏目")
    .replace(/Agent/g, "系统")
    .replace(/\s+/g, " ")
    .trim();
}

function hasForbiddenUsage(text, word) {
  let index = text.indexOf(word);
  while (index >= 0) {
    const before = text.slice(Math.max(0, index - 18), index);
    const after = text.slice(index + word.length, index + word.length + 18);
    const negatedBefore = /(不|非|避免|禁止|不得|不应|不可|不能|严禁|防止|杜绝|不构成|不是)[^。！？\n]{0,12}$/.test(before);
    const boundaryAfter = /^(式表达|式商业宣传|风险|问题|表述|或商业背书|、认证)/.test(after);
    if (!negatedBefore && !boundaryAfter) return true;
    index = text.indexOf(word, index + word.length);
  }
  return false;
}

function insertArticleRecord(article) {
  getDb().prepare(`
    INSERT INTO articles
      (id, mode, title, summary, markdown, html, sourceHtml, createdAt, candidateIdsJson, qaJson, filesJson)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    article.id,
    article.mode,
    article.title,
    article.summary,
    article.markdown,
    article.html,
    article.sourceHtml,
    article.createdAt,
    toJson(article.candidateIds),
    toJson(article.qa),
    toJson(article.files)
  );
}

function applyArticleTemplate(sourceHtml, template) {
  if (!template) return sourceHtml;
  return String(sourceHtml || "")
    .replaceAll("#0e7490", template.accentColor)
    .replaceAll("#9cc8d6", template.borderColor)
    .replaceAll("#cbdce8", template.borderColor)
    .replaceAll("#d7e3ec", template.borderColor)
    .replaceAll("#eef4f8", template.backgroundColor)
    .replaceAll("#e8f5f8", tintColor(template.accentColor, "f2"))
    .replaceAll("#0f172a", template.headingColor);
}

function tintColor(hex, suffix = "f1") {
  const clean = String(hex || "").replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return "#e8f5f8";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const mix = parseInt(suffix, 16);
  const out = [r, g, b].map((value) => Math.round((value * 0.12) + (mix * 0.88)).toString(16).padStart(2, "0"));
  return `#${out.join("")}`;
}

async function writeArticleFiles(config, article) {
  const dayDir = path.join(EXPORTS_DIR, todaySlug());
  await fs.mkdir(dayDir, { recursive: true });
  const base = `${stamp()}-${safeFileName(article.title)}`;
  const articleHtml = path.join(dayDir, `${base}.html`);
  await fs.writeFile(articleHtml, article.html, "utf8");

  const desktopDir = desktopOutputDir(config);
  await fs.mkdir(desktopDir, { recursive: true });
  const desktopArticleHtml = path.join(desktopDir, path.basename(articleHtml));
  await fs.copyFile(articleHtml, desktopArticleHtml);

  return {
    desktopDir,
    articleHtml: path.relative(ROOT, articleHtml).replace(/\\/g, "/"),
    desktopFiles: {
      articleHtml: desktopArticleHtml
    }
  };
}

async function writeCoverFiles(config, article, draft, template) {
  const dayDir = path.join(EXPORTS_DIR, todaySlug());
  await fs.mkdir(dayDir, { recursive: true });
  const base = `${stamp()}-${safeFileName(article.title)}-封面`;
  const coverSvgPath = path.join(dayDir, `${base}.svg`);
  const coverHtmlPath = path.join(dayDir, `${base}.html`);
  const coverPngPath = path.join(dayDir, `${base}.png`);
  const desktopDir = desktopOutputDir(config);
  await fs.mkdir(desktopDir, { recursive: true });
  const coverSvg = buildCoverSvg(article, draft, template);
  await fs.writeFile(coverSvgPath, coverSvg, "utf8");
  await fs.writeFile(coverHtmlPath, `<!doctype html><meta charset="utf-8"><body style="margin:0">${coverSvg}</body>`, "utf8");
  const desktopCoverSvg = path.join(desktopDir, path.basename(coverSvgPath));
  await fs.copyFile(coverSvgPath, desktopCoverSvg);
  const result = {
    coverSvg: path.relative(ROOT, coverSvgPath).replace(/\\/g, "/"),
    desktopFiles: {
      coverSvg: desktopCoverSvg
    }
  };
  const edge = await findEdgeExecutable();
  if (edge) {
    try {
      await execFileAsync(edge, [
        "--headless",
        "--disable-gpu",
        "--hide-scrollbars",
        "--window-size=900,383",
        `--screenshot=${coverPngPath}`,
        pathToFileURL(coverHtmlPath).href
      ], 45000);
      const desktopCoverPng = path.join(desktopDir, path.basename(coverPngPath));
      await fs.copyFile(coverPngPath, desktopCoverPng);
      result.coverPng = path.relative(ROOT, coverPngPath).replace(/\\/g, "/");
      result.desktopFiles.coverPng = desktopCoverPng;
    } catch {
      result.coverMessage = "封面 PNG 自动生成失败，已保留 SVG 封面。";
    }
  } else {
    result.coverMessage = "未找到 Microsoft Edge，已保留 SVG 封面。";
  }
  return result;
}

function buildCoverSvg(article, draft, template = {}) {
  const accent = template?.accentColor || "#0891b2";
  const border = template?.borderColor || "#b7d7e4";
  const bg = template?.backgroundColor || "#eef6fb";
  const title = escapeHtml(draft.coverTitle || article.title || "风能装备行业周报");
  const subtitle = escapeHtml(draft.coverSubtitle || "某行业协会内容运营部");
  const note = escapeHtml(draft.coverNote || formatArticleDate());
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="383" viewBox="0 0 900 383">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${bg}"/>
      <stop offset="1" stop-color="#ffffff"/>
    </linearGradient>
  </defs>
  <rect width="900" height="383" fill="url(#g)"/>
  <rect x="34" y="34" width="832" height="315" rx="26" fill="#ffffff" stroke="${border}" stroke-width="2"/>
  <rect x="34" y="34" width="9" height="315" rx="4.5" fill="${accent}"/>
  <circle cx="788" cy="96" r="42" fill="${tintColor(accent, "f0")}" stroke="${border}" stroke-width="2"/>
  <path d="M765 102c24-32 44-33 66-3" fill="none" stroke="${accent}" stroke-width="8" stroke-linecap="round"/>
  <text x="76" y="90" fill="${accent}" font-family="Microsoft YaHei, PingFang SC, Arial" font-size="20" font-weight="800" letter-spacing="4">WIND EQUIPMENT WEEKLY</text>
  <foreignObject x="76" y="120" width="650" height="145">
    <div xmlns="http://www.w3.org/1999/xhtml" style="font-family:Microsoft YaHei,PingFang SC,Arial;color:#0f172a;font-size:48px;font-weight:850;line-height:1.22;letter-spacing:0;">${title}</div>
  </foreignObject>
  <line x1="76" y1="278" x2="820" y2="278" stroke="${border}" stroke-width="2"/>
  <text x="76" y="316" fill="#475569" font-family="Microsoft YaHei, PingFang SC, Arial" font-size="22" font-weight="700">${subtitle}</text>
  <text x="742" y="316" fill="${accent}" font-family="Arial" font-size="22" font-weight="800">${note}</text>
</svg>`;
}

async function findEdgeExecutable() {
  const candidates = [
    process.env.MSEDGE_PATH,
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {}
  }
  return "";
}

function execFileAsync(file, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, { timeout: timeoutMs }, (error) => {
      if (error) reject(error);
      else resolve();
    });
    child.on("error", reject);
  });
}

async function rewriteArticleFiles(article) {
  const files = article.files || {};
  const targets = [];
  if (files.articleHtml) targets.push(path.isAbsolute(files.articleHtml) ? files.articleHtml : path.join(ROOT, files.articleHtml));
  if (files.desktopFiles?.articleHtml) targets.push(files.desktopFiles.articleHtml);
  const uniqueTargets = [...new Set(targets.filter(Boolean))];
  if (!uniqueTargets.length) {
    const config = await loadConfig();
    return writeArticleFiles(config, article);
  }
  for (const target of uniqueTargets) {
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, article.html, "utf8");
  }
  return files;
}

export async function openOutputFolder() {
  const config = await loadConfig();
  const dir = desktopOutputDir(config);
  await fs.mkdir(dir, { recursive: true });
  execFile("explorer.exe", [dir], () => {});
  return { dir };
}

export function healthPayload() {
  return {
    ok: true,
    name: "WindWorkflow V4",
    version: "4.0.0",
    counts: counts()
  };
}

export { ok };
