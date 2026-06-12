import http from "node:http";
import fs from "node:fs/promises";
import fssync from "node:fs";
import path from "node:path";
import { ensureConfig, loadConfig } from "./config.js";
import { ensureDatabase } from "./db.js";
import { DATABASE_PATH, EXPORTS_DIR, LOGS_DIR, PORT, ROOT, WEB_DIR, desktopOutputDir } from "./paths.js";
import { fail, jsonResponse, ok, textResponse } from "./utils.js";
import {
  bulkUpdateCandidates,
  checkAllSources,
  checkOneSource,
  collectTask,
  addDraftSection,
  createSearchKeyword,
  createCandidateFromUrl,
  createManualCandidate,
  createArticleSkeleton,
  createSource,
  dashboard,
  deleteSearchKeyword,
  deleteSource,
  deleteDraftSection,
  exportSelectedMaterials,
  exportArticleDraft,
  fetchCandidateFromUrl,
  generateDraftSection,
  fixArticle,
  generateArticle,
  getArticle,
  getArticleDraft,
  getLatestOutput,
  getPublicConfig,
  getTask,
  healthPayload,
  listArticleDrafts,
  listArticleTemplates,
  listArticles,
  listCandidates,
  listSearchKeywords,
  listSources,
  listTasks,
  openOutputFolder,
  patchArticleDraft,
  patchArticleTemplate,
  patchCandidate,
  patchDraftSection,
  patchSearchKeyword,
  patchSource,
  previewSelectedMaterialsExport,
  retryTask,
  resetSearchKeywords,
  testModel,
  testTavily,
  updateConfig
} from "./services.js";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml"
};

let lanAccessEnabled = false;
let listenHost = "127.0.0.1";

function logRuntimeError(label, error) {
  try {
    fssync.mkdirSync(LOGS_DIR, { recursive: true });
    const text = [
      `[${new Date().toISOString()}] ${label}`,
      error?.stack || error?.message || String(error || ""),
      ""
    ].join("\n");
    fssync.appendFileSync(path.join(LOGS_DIR, "server-runtime.log"), text, "utf8");
  } catch {
    // Logging must never interrupt the local service.
  }
}

function safeJsonResponse(res, payload, status = 200) {
  if (res.destroyed || res.writableEnded) return;
  try {
    return jsonResponse(res, payload, status);
  } catch (error) {
    logRuntimeError("response_write_failed", error);
    if (!res.destroyed) res.destroy();
  }
}

async function parseBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 4 * 1024 * 1024) {
      const error = new Error("请求内容过大，请减少粘贴正文长度后重试。");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const error = new Error("请求 JSON 格式无效，请刷新页面后重试。");
    error.statusCode = 400;
    throw error;
  }
}

function queryParams(url) {
  return Object.fromEntries(url.searchParams.entries());
}

async function api(req, res, url) {
  const pathname = url.pathname;
  const method = req.method || "GET";

  if (method === "GET" && pathname === "/api/health") {
    const config = await loadConfig();
    return jsonResponse(res, {
      ...healthPayload(),
      port: PORT,
      root: ROOT,
      desktopOutputDir: desktopOutputDir(config),
      databasePath: DATABASE_PATH
    });
  }

  if (method === "GET" && pathname === "/api/dashboard") {
    return jsonResponse(res, ok(await dashboard()));
  }

  if (method === "GET" && pathname === "/api/config") {
    return jsonResponse(res, ok(await getPublicConfig()));
  }

  if (method === "PUT" && pathname === "/api/config") {
    return jsonResponse(res, ok(await updateConfig(await parseBody(req))));
  }

  if (method === "GET" && pathname === "/api/templates") {
    return jsonResponse(res, ok({ templates: listArticleTemplates(queryParams(url)) }));
  }

  const templateMatch = pathname.match(/^\/api\/templates\/([^/]+)$/);
  if (templateMatch && method === "PATCH") {
    return jsonResponse(res, ok({ template: patchArticleTemplate(templateMatch[1], await parseBody(req)) }));
  }

  if (method === "POST" && pathname === "/api/model/test") {
    return jsonResponse(res, ok(await testModel(await parseBody(req))));
  }

  if (method === "POST" && pathname === "/api/research/tavily/test") {
    return jsonResponse(res, ok(await testTavily(await parseBody(req))));
  }

  if (method === "GET" && pathname === "/api/search-keywords") {
    return jsonResponse(res, ok(await listSearchKeywords()));
  }

  if (method === "POST" && pathname === "/api/search-keywords") {
    return jsonResponse(res, ok({ keyword: await createSearchKeyword(await parseBody(req)) }), 201);
  }

  if (method === "POST" && pathname === "/api/search-keywords/reset") {
    return jsonResponse(res, ok(await resetSearchKeywords()));
  }

  const keywordMatch = pathname.match(/^\/api\/search-keywords\/([^/]+)$/);
  if (keywordMatch && method === "PATCH") {
    return jsonResponse(res, ok({ keyword: await patchSearchKeyword(keywordMatch[1], await parseBody(req)) }));
  }
  if (keywordMatch && method === "DELETE") {
    return jsonResponse(res, ok(await deleteSearchKeyword(keywordMatch[1])));
  }

  if (method === "GET" && pathname === "/api/sources") {
    return jsonResponse(res, ok({ sources: listSources(queryParams(url)) }));
  }

  if (method === "POST" && pathname === "/api/sources") {
    return jsonResponse(res, ok({ source: createSource(await parseBody(req)) }), 201);
  }

  const sourceMatch = pathname.match(/^\/api\/sources\/([^/]+)$/);
  if (sourceMatch && method === "PATCH") {
    return jsonResponse(res, ok({ source: patchSource(sourceMatch[1], await parseBody(req)) }));
  }
  if (sourceMatch && method === "DELETE") {
    return jsonResponse(res, ok(deleteSource(sourceMatch[1])));
  }

  const sourceCheckMatch = pathname.match(/^\/api\/sources\/([^/]+)\/check$/);
  if (sourceCheckMatch && method === "POST") {
    return jsonResponse(res, ok(await checkOneSource(sourceCheckMatch[1])));
  }

  if (method === "POST" && pathname === "/api/sources/check-all") {
    return jsonResponse(res, ok(await checkAllSources()));
  }

  if (method === "GET" && pathname === "/api/candidates") {
    return jsonResponse(res, ok({ candidates: listCandidates(queryParams(url)) }));
  }

  if (method === "POST" && pathname === "/api/candidates/manual") {
    return jsonResponse(res, ok({ candidate: await createManualCandidate(await parseBody(req)) }), 201);
  }

  if (method === "POST" && pathname === "/api/candidates/fetch-url") {
    return jsonResponse(res, ok({ material: await fetchCandidateFromUrl(await parseBody(req)) }));
  }

  if (method === "POST" && pathname === "/api/candidates/import-url") {
    return jsonResponse(res, ok({ candidate: await createCandidateFromUrl(await parseBody(req)) }), 201);
  }

  const candidateMatch = pathname.match(/^\/api\/candidates\/([^/]+)$/);
  if (candidateMatch && method === "PATCH") {
    return jsonResponse(res, ok({ candidate: patchCandidate(candidateMatch[1], await parseBody(req)) }));
  }

  if (method === "POST" && pathname === "/api/candidates/bulk-update") {
    const body = await parseBody(req);
    return jsonResponse(res, ok(bulkUpdateCandidates(body.ids || [], body.patch || {})));
  }

  if (method === "POST" && pathname === "/api/tasks/collect") {
    return jsonResponse(res, ok(await collectTask(await parseBody(req))));
  }

  if (method === "GET" && pathname === "/api/tasks") {
    return jsonResponse(res, ok({ tasks: listTasks(queryParams(url)) }));
  }

  const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
  if (taskMatch && method === "GET") {
    return jsonResponse(res, ok({ task: getTask(taskMatch[1]) }));
  }

  const taskRetryMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/retry$/);
  if (taskRetryMatch && method === "POST") {
    return jsonResponse(res, ok(await retryTask(taskRetryMatch[1])));
  }

  if (method === "POST" && pathname === "/api/articles/generate") {
    return jsonResponse(res, ok({ article: await generateArticle(await parseBody(req)) }));
  }

  if (method === "GET" && pathname === "/api/drafts") {
    return jsonResponse(res, ok({ drafts: listArticleDrafts(queryParams(url)) }));
  }

  if (method === "POST" && pathname === "/api/drafts/skeleton") {
    return jsonResponse(res, ok({ draft: await createArticleSkeleton(await parseBody(req)) }), 201);
  }

  const draftMatch = pathname.match(/^\/api\/drafts\/([^/]+)$/);
  if (draftMatch && method === "GET") {
    return jsonResponse(res, ok({ draft: getArticleDraft(draftMatch[1]) }));
  }
  if (draftMatch && method === "PATCH") {
    return jsonResponse(res, ok({ draft: await patchArticleDraft(draftMatch[1], await parseBody(req)) }));
  }

  const draftSectionCollectionMatch = pathname.match(/^\/api\/drafts\/([^/]+)\/sections$/);
  if (draftSectionCollectionMatch && method === "POST") {
    return jsonResponse(res, ok({ draft: await addDraftSection(draftSectionCollectionMatch[1], await parseBody(req)) }), 201);
  }

  const draftSectionMatch = pathname.match(/^\/api\/drafts\/([^/]+)\/sections\/([^/]+)$/);
  if (draftSectionMatch && method === "PATCH") {
    return jsonResponse(res, ok({ draft: await patchDraftSection(draftSectionMatch[1], draftSectionMatch[2], await parseBody(req)) }));
  }
  if (draftSectionMatch && method === "DELETE") {
    return jsonResponse(res, ok({ draft: await deleteDraftSection(draftSectionMatch[1], draftSectionMatch[2]) }));
  }

  const draftSectionGenerateMatch = pathname.match(/^\/api\/drafts\/([^/]+)\/sections\/([^/]+)\/generate$/);
  if (draftSectionGenerateMatch && method === "POST") {
    return jsonResponse(res, ok({ draft: await generateDraftSection(draftSectionGenerateMatch[1], draftSectionGenerateMatch[2], await parseBody(req)) }));
  }

  const draftExportMatch = pathname.match(/^\/api\/drafts\/([^/]+)\/export$/);
  if (draftExportMatch && method === "POST") {
    return jsonResponse(res, ok({ article: await exportArticleDraft(draftExportMatch[1]) }));
  }

  if (method === "GET" && pathname === "/api/articles") {
    return jsonResponse(res, ok({ articles: listArticles() }));
  }

  const articleMatch = pathname.match(/^\/api\/articles\/([^/]+)$/);
  if (articleMatch && method === "GET") {
    return jsonResponse(res, ok({ article: getArticle(articleMatch[1]) }));
  }

  const articleFixMatch = pathname.match(/^\/api\/articles\/([^/]+)\/fix$/);
  if (articleFixMatch && method === "POST") {
    return jsonResponse(res, ok(await fixArticle(articleFixMatch[1], await parseBody(req))));
  }

  if (method === "GET" && pathname === "/api/outputs/latest") {
    return jsonResponse(res, ok(getLatestOutput()));
  }

  if (method === "GET" && pathname === "/api/material-exports/preview") {
    return jsonResponse(res, ok(previewSelectedMaterialsExport(queryParams(url))));
  }

  if (method === "POST" && pathname === "/api/material-exports") {
    return jsonResponse(res, ok(await exportSelectedMaterials(await parseBody(req))));
  }

  if (method === "POST" && pathname === "/api/output/open-folder") {
    return jsonResponse(res, ok(await openOutputFolder()));
  }

  return jsonResponse(res, fail("Not found"), 404);
}

function resolveInside(baseDir, requestPath) {
  try {
    const clean = decodeURIComponent(requestPath).replace(/^[\\/]+/, "");
    const base = path.resolve(baseDir);
    const resolved = path.resolve(base, clean);
    const relative = path.relative(base, resolved);
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative)) ? resolved : null;
  } catch {
    return null;
  }
}

async function staticFile(res, pathname) {
  if (pathname === "/") {
    const webIndex = path.join(WEB_DIR, "index.html");
    if (fssync.existsSync(webIndex)) {
      const content = await fs.readFile(webIndex);
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store"
      });
      return res.end(content);
    }
    return textResponse(res, [
      "<!doctype html>",
      "<html lang=\"zh-CN\"><head><meta charset=\"utf-8\"><title>WindWorkflow V4</title>",
      "<style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;margin:40px;color:#111827}code{background:#f3f4f6;padding:2px 5px;border-radius:4px}</style>",
      "</head><body>",
      "<h1>WindWorkflow V4 后端已启动</h1>",
      "<p>前端完成后放入 <code>app/web</code>，或直接通过 API 接入。</p>",
      `<p>健康检查：<a href=\"/api/health\">/api/health</a></p>`,
      "</body></html>"
    ].join(""), 200, "text/html; charset=utf-8");
  }
  let filePath = null;
  if (pathname.startsWith("/exports/")) {
    filePath = resolveInside(EXPORTS_DIR, pathname.replace(/^\/exports\/?/, ""));
  } else {
    filePath = resolveInside(WEB_DIR, pathname);
  }
  if (!filePath || !fssync.existsSync(filePath) || fssync.statSync(filePath).isDirectory()) {
    const webIndex = path.join(WEB_DIR, "index.html");
    if (!pathname.startsWith("/exports/") && fssync.existsSync(webIndex)) {
      const content = await fs.readFile(webIndex);
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store"
      });
      return res.end(content);
    }
    return textResponse(res, "Not found", 404);
  }
  const ext = path.extname(filePath).toLowerCase();
  const content = await fs.readFile(filePath);
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": "no-store"
  });
  res.end(content);
}

async function handle(req, res) {
  try {
    const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
    if (!isLocalRequest(req)) {
      return jsonResponse(res, fail("仅允许从本机访问该服务。"), 403);
    }
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    return await staticFile(res, url.pathname);
  } catch (error) {
    logRuntimeError("request_failed", error);
    return safeJsonResponse(res, fail(error), error.statusCode || 500);
  }
}

function isLocalRequest(req) {
  const hostHeader = String(req.headers.host || "").toLowerCase();
  const host = hostHeader.startsWith("[")
    ? hostHeader.slice(0, hostHeader.indexOf("]") + 1)
    : hostHeader.split(":")[0];
  const allowedHosts = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
  if (lanAccessEnabled) return true;
  if (host && !allowedHosts.has(host)) return false;
  const origin = String(req.headers.origin || "").trim();
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return allowedHosts.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

await ensureConfig();
await ensureDatabase();
const runtimeConfig = await loadConfig();
lanAccessEnabled = Boolean(runtimeConfig.network?.lanAccess || process.env.WIND_V4_HOST === "0.0.0.0" || process.env.WIND_V3_HOST === "0.0.0.0");
listenHost = lanAccessEnabled ? "0.0.0.0" : "127.0.0.1";

if (process.argv.includes("--check")) {
  console.log(JSON.stringify({
    ...healthPayload(),
    port: PORT,
    root: ROOT,
    desktopOutputDir: desktopOutputDir(runtimeConfig),
    databasePath: DATABASE_PATH,
    listenHost,
    lanAccessEnabled
  }, null, 2));
  process.exit(0);
}

if (process.argv.includes("--scheduled-collect")) {
  const result = await collectTask({ column: "weekly", mode: "normal" });
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

process.on("uncaughtException", (error) => {
  logRuntimeError("uncaught_exception", error);
});

process.on("unhandledRejection", (error) => {
  logRuntimeError("unhandled_rejection", error);
});

process.on("warning", (warning) => {
  logRuntimeError("process_warning", warning);
});

process.on("exit", (code) => {
  logRuntimeError("process_exit", `code=${code}`);
});

const server = http.createServer((req, res) => {
  handle(req, res).catch((error) => {
    logRuntimeError("request_promise_failed", error);
    safeJsonResponse(res, fail(error), error.statusCode || 500);
  });
});

server.on("clientError", (error, socket) => {
  logRuntimeError("client_error", error);
  if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
});

server.listen(PORT, listenHost, () => {
  console.log("");
  console.log("WindWorkflow V4 后端已启动");
  console.log(`地址: http://127.0.0.1:${PORT}`);
  if (lanAccessEnabled) console.log(`局域网访问: http://本机局域网IP:${PORT}`);
  console.log("关闭此窗口即停止服务");
  console.log("");
});
