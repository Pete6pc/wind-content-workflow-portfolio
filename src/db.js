import fs from "node:fs";
import fsp from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR, DATABASE_PATH } from "./paths.js";
import { bool, fromJson, id, nowIso, toJson, unbool } from "./utils.js";

let db;

const DEFAULT_SOURCES = [
  ["国家能源局", "https://www.nea.gov.cn/", "government", "policy_standard", "fetch", "low", "主管部门公开信息"],
  ["国家能源局 - 新能源和可再生能源司", "https://www.nea.gov.cn/sjzz/xny/", "government", "policy_standard", "fetch", "low", "问卷优先信源：国家能源局新能源和可再生能源司"],
  ["国家发展改革委", "https://www.ndrc.gov.cn/", "government", "policy_standard", "fetch", "low", "宏观政策和能源政策"],
  ["国家发展改革委 - 政策发布", "https://www.ndrc.gov.cn/xxgk/zcfb/", "government", "policy_standard", "fetch", "low", "问卷优先信源：国家发展改革委政策发布"],
  ["中国能源新闻网", "https://www.cnenergynews.cn/", "industry_media", "weekly", "fetch", "medium", "行业媒体，需筛选风电装备相关内容"],
  ["风能产业网", "https://www.cweea.com.cn/", "association", "weekly", "fetch", "medium", "中国农业机械工业协会风能设备分会官网"],
  ["风能产业网 - 行业要闻", "https://www.cweea.com.cn/xwdt/hyyw/", "association", "weekly", "fetch", "medium", "协会行业资讯"],
  ["风能产业网 - 企业动态", "https://www.cweea.com.cn/xwdt/qydt/", "association", "member_updates", "fetch", "high", "企业动态，发布前需确认是否为会员单位公开信息"],
  ["风能产业网 - 项目建设", "https://www.cweea.com.cn/xwdt/xmjs/", "association", "projects", "fetch", "medium", "项目建设动态"],
  ["风能产业网 - 招标信息", "https://www.cweea.com.cn/xwdt/zbxx/", "association", "projects", "fetch", "high", "招标信息，需核对来源"],
  ["风能产业网 - 政策法规", "https://www.cweea.com.cn/zcfg/zcfg/", "association", "policy_standard", "fetch", "medium", "政策法规信息"],
  ["风能产业网 - 通知公告", "https://www.cweea.com.cn/xysj/xysj/", "association", "events", "fetch", "medium", "协会通知公告和活动信息"],
  ["国际风力发电网 - 要闻", "https://mwind.in-en.com/windnews/", "industry_media", "weekly", "fetch", "medium", "风电行业要闻"],
  ["国际风力发电网 - 风电设备", "https://mwind.in-en.com/fdsb/", "industry_media", "industry_chain", "fetch", "medium", "风电设备和供应链动态"],
  ["国际风力发电网 - 风电运维", "https://mwind.in-en.com/fdyw/", "industry_media", "industry_chain", "fetch", "medium", "风电运维和后市场动态"],
  ["国际风力发电网 - 招标", "https://mwind.in-en.com/bidding/", "industry_media", "projects", "fetch", "high", "招标信息，需核对来源"],
  ["国际风力发电网 - 政策", "https://mwind.in-en.com/windpolicy/", "industry_media", "policy_standard", "fetch", "medium", "风电政策信息"],
  ["国际风力发电网 - 技术", "https://mwind.in-en.com/windTech/", "industry_media", "reports", "fetch", "medium", "技术文章和报告线索"],
  ["国际风力发电网 - 企业", "https://mwind.in-en.com/windcorp/", "industry_media", "member_updates", "fetch", "high", "企业动态，需人工确认是否纳入会员动态"],
  ["北极星风力发电网", "https://fd.bjx.com.cn/", "industry_media", "weekly", "fetch", "medium", "风电垂直门户首页"],
  ["北极星风力发电网 - 要闻", "https://fd.bjx.com.cn/yw/", "industry_media", "weekly", "fetch", "medium", "风电要闻"],
  ["北极星风力发电网 - 项目", "https://fd.bjx.com.cn/xm/", "industry_media", "projects", "fetch", "medium", "风电项目动态"],
  ["北极星风力发电网 - 设备", "https://fd.bjx.com.cn/fdsbycl/", "industry_media", "industry_chain", "fetch", "medium", "风电设备与材料"],
  ["北极星风力发电网 - 运维", "https://fd.bjx.com.cn/fdyw/", "industry_media", "industry_chain", "fetch", "medium", "风电运维动态"],
  ["北极星风力发电网 - 政策", "https://fd.bjx.com.cn/zc/", "industry_media", "policy_standard", "fetch", "medium", "风电政策"],
  ["北极星风力发电网 - 招标", "https://fd.bjx.com.cn/zb/", "industry_media", "projects", "fetch", "high", "风电招标信息，需核对来源"],
  ["北极星风力发电网 - 技术", "https://fd.bjx.com.cn/js/", "industry_media", "reports", "fetch", "medium", "风电技术动态"],
  ["全国公共资源交易平台", "https://www.ggzy.gov.cn/", "tender_project", "projects", "browser", "high", "项目和招投标线索，需核对来源"],
  ["中国招标投标公共服务平台", "https://www.cebpubservice.com/", "tender_project", "projects", "browser", "high", "招投标线索，需核对来源"],
  ["全国标准信息公共服务平台", "https://std.samr.gov.cn/", "standard_certification", "policy_standard", "browser", "medium", "标准信息，需保留来源链接"],
  ["国家标准全文公开系统", "https://openstd.samr.gov.cn/", "standard_certification", "policy_standard", "browser", "medium", "国家标准公开信息"],
  ["中国质量认证中心", "https://www.cqc.com.cn/", "standard_certification", "policy_standard", "fetch", "medium", "认证相关信息"],
  ["鉴衡认证中心", "https://www.cgc.org.cn/", "standard_certification", "policy_standard", "fetch", "medium", "风电检测认证相关"],
  ["行业公众号示例账号历史文章", "https://mp.weixin.qq.com/", "wechat", "weekly", "manual", "high", "微信文章默认人工粘贴正文或摘录"],
  ["会员单位公开渠道", "about:manual", "member_company", "member_updates", "manual", "high", "需客户提供会员名单和公开渠道"]
];

const DEFAULT_ARTICLE_TEMPLATES = [
  {
    id: "tpl_blue_brief",
    name: "蓝色简报",
    description: "适合行业周报，蓝色重点线条，层次清晰。",
    layoutKey: "brief",
    accentColor: "#0891b2",
    borderColor: "#b7d7e4",
    backgroundColor: "#eef6fb",
    headingColor: "#0f172a",
    enabled: true
  },
  {
    id: "tpl_steel_report",
    name: "稳重报告",
    description: "适合政策标准解读，灰蓝色调，更正式。",
    layoutKey: "report",
    accentColor: "#2563eb",
    borderColor: "#c7d2fe",
    backgroundColor: "#f3f6fb",
    headingColor: "#111827",
    enabled: true
  },
  {
    id: "tpl_clean_news",
    name: "清爽资讯",
    description: "适合项目和会员动态，留白更大，阅读轻快。",
    layoutKey: "news",
    accentColor: "#0284c7",
    borderColor: "#bae6fd",
    backgroundColor: "#f0f9ff",
    headingColor: "#0f172a",
    enabled: true
  },
  {
    id: "tpl_deep_card",
    name: "深蓝卡片",
    description: "适合重点周报，标题更醒目，分层卡片更强。",
    layoutKey: "cards",
    accentColor: "#0ea5e9",
    borderColor: "#9bd4ef",
    backgroundColor: "#edf5fb",
    headingColor: "#0b1220",
    enabled: true
  }
];

export async function ensureDatabase() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  db = new DatabaseSync(DATABASE_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      type TEXT NOT NULL,
      defaultColumn TEXT NOT NULL,
      crawlMethod TEXT NOT NULL,
      riskLevel TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      lastCheckedAt TEXT,
      lastStatus TEXT NOT NULL DEFAULT 'unknown',
      lastStatusCode INTEGER,
      lastMessage TEXT,
      lastItemCount INTEGER,
      deletedAt TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS candidates (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      url TEXT,
      sourceId TEXT,
      sourceName TEXT NOT NULL,
      sourceType TEXT NOT NULL,
      columnName TEXT NOT NULL,
      summary TEXT NOT NULL,
      bodyText TEXT,
      publishedAt TEXT,
      collectedAt TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 50,
      status TEXT NOT NULL DEFAULT 'new',
      selected INTEGER NOT NULL DEFAULT 0,
      isMemberUpdate INTEGER NOT NULL DEFAULT 0,
      memberName TEXT,
      reviewStatus TEXT NOT NULL DEFAULT 'not_required',
      requiresManualReview INTEGER NOT NULL DEFAULT 0,
      tagsJson TEXT NOT NULL DEFAULT '[]',
      riskFlagsJson TEXT NOT NULL DEFAULT '[]',
      fetchStatus TEXT,
      fetchMessage TEXT,
      titleKey TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_candidates_title_url ON candidates(titleKey, ifnull(url, ''));
    CREATE INDEX IF NOT EXISTS idx_candidates_column ON candidates(columnName);
    CREATE INDEX IF NOT EXISTS idx_candidates_selected ON candidates(selected);

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      status TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      startedAt TEXT NOT NULL,
      finishedAt TEXT,
      progress INTEGER,
      error TEXT,
      resultSummary TEXT,
      metaJson TEXT NOT NULL DEFAULT '{}'
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_started ON tasks(startedAt);

    CREATE TABLE IF NOT EXISTS articles (
      id TEXT PRIMARY KEY,
      mode TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      markdown TEXT NOT NULL,
      html TEXT NOT NULL,
      sourceHtml TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      candidateIdsJson TEXT NOT NULL DEFAULT '[]',
      qaJson TEXT NOT NULL DEFAULT '{}',
      filesJson TEXT NOT NULL DEFAULT '{}'
    );

    CREATE INDEX IF NOT EXISTS idx_articles_created ON articles(createdAt);

    CREATE TABLE IF NOT EXISTS article_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      layoutKey TEXT NOT NULL DEFAULT 'brief',
      accentColor TEXT NOT NULL,
      borderColor TEXT NOT NULL,
      backgroundColor TEXT NOT NULL,
      headingColor TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS article_drafts (
      id TEXT PRIMARY KEY,
      mode TEXT NOT NULL,
      title TEXT NOT NULL,
      templateId TEXT NOT NULL,
      coverTitle TEXT,
      coverSubtitle TEXT,
      coverNote TEXT,
      candidateIdsJson TEXT NOT NULL DEFAULT '[]',
      sectionsJson TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'draft',
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_article_drafts_updated ON article_drafts(updatedAt);
  `);
  ensureSchemaMigrations();
  seedSources();
  seedArticleTemplates();
}

export function getDb() {
  if (!db) {
    if (!fs.existsSync(DATABASE_PATH)) throw new Error("数据库尚未初始化。");
    db = new DatabaseSync(DATABASE_PATH);
  }
  return db;
}

function seedSources() {
  const insertStmt = getDb().prepare(`
    INSERT INTO sources
      (id, name, url, type, defaultColumn, crawlMethod, riskLevel, enabled, notes, lastStatus, createdAt, updatedAt)
    VALUES
      (?, ?, ?, ?, ?, ?, ?, 1, ?, 'unknown', ?, ?)
  `);
  const updateStmt = getDb().prepare(`
    UPDATE sources
    SET url = ?, type = ?, defaultColumn = ?, crawlMethod = ?, riskLevel = ?, notes = ?, updatedAt = ?
    WHERE id = ?
  `);
  const findStmt = getDb().prepare("SELECT id FROM sources WHERE name = ? AND deletedAt IS NULL");
  const at = nowIso();
  for (const [name, url, type, defaultColumn, crawlMethod, riskLevel, notes] of DEFAULT_SOURCES) {
    const existing = findStmt.get(name);
    if (existing) {
      updateStmt.run(url, type, defaultColumn, crawlMethod, riskLevel, notes, at, existing.id);
    } else {
      insertStmt.run(id("src"), name, url, type, defaultColumn, crawlMethod, riskLevel, notes, at, at);
    }
  }
}

function seedArticleTemplates() {
  const insertStmt = getDb().prepare(`
    INSERT INTO article_templates
      (id, name, description, layoutKey, accentColor, borderColor, backgroundColor, headingColor, enabled, createdAt, updatedAt)
    VALUES
      (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateStmt = getDb().prepare(`
    UPDATE article_templates
    SET name = ?, description = ?, layoutKey = ?, accentColor = ?, borderColor = ?, backgroundColor = ?, headingColor = ?, enabled = ?, updatedAt = ?
    WHERE id = ?
  `);
  const findStmt = getDb().prepare("SELECT id FROM article_templates WHERE id = ?");
  const at = nowIso();
  for (const template of DEFAULT_ARTICLE_TEMPLATES) {
    const existing = findStmt.get(template.id);
    if (existing) {
      updateStmt.run(template.name, template.description, template.layoutKey, template.accentColor, template.borderColor, template.backgroundColor, template.headingColor, bool(template.enabled), at, template.id);
    } else {
      insertStmt.run(template.id, template.name, template.description, template.layoutKey, template.accentColor, template.borderColor, template.backgroundColor, template.headingColor, bool(template.enabled), at, at);
    }
  }
}

function ensureSchemaMigrations() {
  ensureColumn("article_templates", "layoutKey", "TEXT NOT NULL DEFAULT 'brief'");
}

function ensureColumn(tableName, columnName, definition) {
  const existing = getDb().prepare(`PRAGMA table_info(${tableName})`).all();
  if (existing.some((column) => column.name === columnName)) return;
  getDb().exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
}

export function sourceFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    type: row.type,
    defaultColumn: row.defaultColumn,
    crawlMethod: row.crawlMethod,
    riskLevel: row.riskLevel,
    enabled: unbool(row.enabled),
    notes: row.notes || "",
    lastCheckedAt: row.lastCheckedAt || undefined,
    lastStatus: row.lastStatus,
    lastStatusCode: row.lastStatusCode ?? undefined,
    lastMessage: row.lastMessage || undefined,
    lastItemCount: row.lastItemCount ?? undefined
  };
}

export function articleTemplateFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description || "",
    layoutKey: row.layoutKey || "brief",
    accentColor: row.accentColor,
    borderColor: row.borderColor,
    backgroundColor: row.backgroundColor,
    headingColor: row.headingColor,
    enabled: unbool(row.enabled)
  };
}

export function candidateFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    url: row.url || undefined,
    sourceId: row.sourceId || undefined,
    sourceName: row.sourceName,
    sourceType: row.sourceType,
    column: row.columnName,
    summary: row.summary,
    bodyText: row.bodyText || undefined,
    publishedAt: row.publishedAt || undefined,
    collectedAt: row.collectedAt,
    score: row.score,
    status: row.status,
    selected: unbool(row.selected),
    isMemberUpdate: unbool(row.isMemberUpdate),
    memberName: row.memberName || undefined,
    reviewStatus: row.reviewStatus,
    requiresManualReview: unbool(row.requiresManualReview),
    tags: fromJson(row.tagsJson, []),
    riskFlags: fromJson(row.riskFlagsJson, []),
    fetchStatus: row.fetchStatus || undefined,
    fetchMessage: row.fetchMessage || undefined
  };
}

export function articleDraftFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    mode: row.mode,
    title: row.title,
    templateId: row.templateId,
    coverTitle: row.coverTitle || "",
    coverSubtitle: row.coverSubtitle || "",
    coverNote: row.coverNote || "",
    candidateIds: fromJson(row.candidateIdsJson, []),
    sections: fromJson(row.sectionsJson, []),
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export function taskFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    title: row.title,
    message: row.message,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt || undefined,
    progress: row.progress ?? undefined,
    error: row.error || undefined,
    resultSummary: row.resultSummary || undefined,
    meta: fromJson(row.metaJson, {})
  };
}

export function articleFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    mode: row.mode,
    title: row.title,
    summary: row.summary,
    markdown: row.markdown,
    html: row.html,
    sourceHtml: row.sourceHtml,
    createdAt: row.createdAt,
    candidateIds: fromJson(row.candidateIdsJson, []),
    qa: fromJson(row.qaJson, {}),
    files: fromJson(row.filesJson, {})
  };
}

export function insertTask(task) {
  getDb().prepare(`
    INSERT INTO tasks (id, type, status, title, message, startedAt, progress, metaJson)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(task.id, task.type, task.status, task.title, task.message, task.startedAt, task.progress ?? null, toJson(task.meta || {}));
  return task;
}

export function finishTask(taskId, patch) {
  getDb().prepare(`
    UPDATE tasks
    SET status = ?, message = ?, finishedAt = ?, error = ?, resultSummary = ?, progress = ?, metaJson = ?
    WHERE id = ?
  `).run(
    patch.status,
    patch.message,
    patch.finishedAt || nowIso(),
    patch.error || null,
    patch.resultSummary || null,
    patch.progress ?? 100,
    toJson(patch.meta || {}),
    taskId
  );
  return taskFromRow(getDb().prepare("SELECT * FROM tasks WHERE id = ?").get(taskId));
}

export function updateTaskProgress(taskId, patch = {}) {
  const current = taskFromRow(getDb().prepare("SELECT * FROM tasks WHERE id = ?").get(taskId));
  if (!current || current.status !== "running") return current;
  const nextProgress = patch.progress == null
    ? current.progress
    : Math.max(0, Math.min(99, Math.round(Number(patch.progress))));
  const nextMeta = patch.meta ? { ...(current.meta || {}), ...patch.meta } : current.meta || {};
  getDb().prepare(`
    UPDATE tasks
    SET message = ?, progress = ?, metaJson = ?
    WHERE id = ?
  `).run(
    patch.message || current.message,
    nextProgress ?? null,
    toJson(nextMeta),
    taskId
  );
  return taskFromRow(getDb().prepare("SELECT * FROM tasks WHERE id = ?").get(taskId));
}

export function counts() {
  const d = getDb();
  return {
    sources: d.prepare("SELECT COUNT(*) AS count FROM sources WHERE deletedAt IS NULL").get().count,
    candidates: d.prepare("SELECT COUNT(*) AS count FROM candidates").get().count,
    articles: d.prepare("SELECT COUNT(*) AS count FROM articles").get().count,
    tasks: d.prepare("SELECT COUNT(*) AS count FROM tasks").get().count
  };
}

export { bool, fromJson, toJson };
