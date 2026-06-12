import crypto from "node:crypto";

export function nowIso() {
  return new Date().toISOString();
}

export function todaySlug() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function stamp() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
    "-",
    String(d.getHours()).padStart(2, "0"),
    String(d.getMinutes()).padStart(2, "0"),
    String(d.getSeconds()).padStart(2, "0")
  ].join("");
}

export function id(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function toJson(value) {
  return JSON.stringify(value ?? null);
}

export function fromJson(value, fallback = null) {
  try {
    return value == null || value === "" ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function bool(value) {
  return value ? 1 : 0;
}

export function unbool(value) {
  return Boolean(value);
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function decodeEntities(value) {
  return String(value || "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

export function stripHtml(value) {
  return decodeEntities(String(value || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

export function safeFileName(value) {
  return String(value || "article")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 80);
}

export function normalizeTitle(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[【】[\]（）()《》“”"'`~!@#$%^&*_\-+=|\\:;，。？?、\s]/g, "")
    .slice(0, 160);
}

export function deepMerge(base, incoming) {
  if (Array.isArray(incoming)) return incoming;
  if (!incoming || typeof incoming !== "object") return incoming ?? base;
  const output = { ...(base && typeof base === "object" ? base : {}) };
  for (const [key, value] of Object.entries(incoming)) {
    output[key] = deepMerge(output[key], value);
  }
  return output;
}

export function sanitizePublicConfig(config) {
  return {
    ...config,
    model: {
      ...config.model,
      apiKey: "",
      hasApiKey: Boolean(config.model?.apiKey)
    },
    research: {
      ...(config.research || {}),
      tavilyApiKey: "",
      hasTavilyApiKey: Boolean(config.research?.tavilyApiKey || process.env.TAVILY_API_KEY)
    }
  };
}

export function jsonResponse(res, payload, status = 200) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload, null, 2));
}

export function textResponse(res, text, status = 200, contentType = "text/plain; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store"
  });
  res.end(text);
}

export function ok(data) {
  return { ok: true, data };
}

export function fail(error) {
  return { ok: false, error: String(error?.message || error || "Unknown error") };
}
