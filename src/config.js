import fs from "node:fs/promises";
import path from "node:path";
import { CONFIG_PATH, DEFAULT_CONFIG_PATH, DATA_DIR } from "./paths.js";
import { clone, deepMerge, sanitizePublicConfig } from "./utils.js";

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return clone(fallback);
  }
}

async function writeJsonAtomic(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
    await fs.rename(tempPath, filePath);
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
}

export async function loadDefaultConfig() {
  return readJson(DEFAULT_CONFIG_PATH, {});
}

export async function ensureConfig() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(CONFIG_PATH);
  } catch {
    await writeJsonAtomic(CONFIG_PATH, await loadDefaultConfig());
  }
}

export async function loadConfig() {
  const defaults = await loadDefaultConfig();
  const current = await readJson(CONFIG_PATH, defaults);
  return deepMerge(defaults, current);
}

export async function saveConfig(nextConfig = {}, options = {}) {
  const current = await loadConfig();
  const merged = deepMerge(current, nextConfig);
  if (!options.clearApiKey) {
    const incomingHasKey = Object.prototype.hasOwnProperty.call(nextConfig.model || {}, "apiKey");
    if (!incomingHasKey || nextConfig.model?.apiKey === "") {
      merged.model.apiKey = current.model?.apiKey || "";
    }
  }
  if (options.clearTavilyKey) {
    merged.research = merged.research || {};
    merged.research.tavilyApiKey = "";
  } else {
    const incomingHasTavilyKey = Object.prototype.hasOwnProperty.call(nextConfig.research || {}, "tavilyApiKey");
    if (!incomingHasTavilyKey || nextConfig.research?.tavilyApiKey === "") {
      merged.research = merged.research || {};
      merged.research.tavilyApiKey = current.research?.tavilyApiKey || process.env.TAVILY_API_KEY || "";
    }
  }
  await writeJsonAtomic(CONFIG_PATH, merged);
  return merged;
}

export function publicConfig(config) {
  return sanitizePublicConfig(config);
}
