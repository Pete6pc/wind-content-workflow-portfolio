const DEFAULT_TIMEOUT_MS = 180000;
const ALLOWED_MODEL_HOSTS = ["api.deepseek.com", "api.openai.com"];

export function hasUsableModel(config = {}) {
  const model = config.model && typeof config.model === "object" ? config.model : config;
  return Boolean(
    String(model.apiBase || "").trim() &&
    String(model.model || "").trim() &&
    String(model.apiKey || "").trim()
  );
}

export async function runTextAgent({ modelConfig, messages, timeoutMs = DEFAULT_TIMEOUT_MS, temperature }) {
  if (!hasUsableModel(modelConfig)) {
    throw new Error("模型配置不完整，无法执行 Agent。");
  }
  const apiBase = String(modelConfig.apiBase || "").replace(/\/+$/, "");
  assertAllowedApiBase(apiBase);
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
        temperature: Number(temperature ?? modelConfig.temperature ?? 0.2)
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

function assertAllowedApiBase(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("API Base 格式无效。");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("API Base 必须使用 https。");
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_MODEL_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
    throw new Error("当前版本仅允许 DeepSeek 或 OpenAI 官方兼容接口地址。");
  }
}

export async function runJsonAgent({ modelConfig, messages, timeoutMs = DEFAULT_TIMEOUT_MS, temperature }) {
  const text = await runTextAgent({ modelConfig, messages, timeoutMs, temperature });
  return parseAgentJson(text);
}

export function parseAgentJson(text) {
  const cleaned = String(text || "")
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const objectMatch = extractBalancedJson(cleaned, "{", "}");
    if (objectMatch) return JSON.parse(objectMatch);
    const arrayMatch = extractBalancedJson(cleaned, "[", "]");
    if (arrayMatch) return JSON.parse(arrayMatch);
    throw new Error("Agent 返回内容不是有效 JSON。");
  }
}

function extractBalancedJson(text, open, close) {
  const start = text.indexOf(open);
  if (start < 0) return "";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === "\\") {
      escaped = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (char === open) depth += 1;
    if (char === close) depth -= 1;
    if (depth === 0) return text.slice(start, index + 1);
  }
  return "";
}
