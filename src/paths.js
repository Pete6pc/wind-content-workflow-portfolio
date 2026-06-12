import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT = path.resolve(__dirname, "..");
export const SRC_DIR = path.join(ROOT, "src");
export const DATA_DIR = path.join(ROOT, "data");
export const CONFIG_DIR = path.join(ROOT, "config");
export const EXPORTS_DIR = path.join(ROOT, "exports");
export const LOGS_DIR = path.join(ROOT, "logs");
export const WEB_DIR = path.join(ROOT, "app", "web");
export const DEFAULT_CONFIG_PATH = path.join(CONFIG_DIR, "default.config.json");
export const CONFIG_PATH = path.join(DATA_DIR, "config.json");
export const DEFAULT_SEARCH_KEYWORDS_PATH = path.join(CONFIG_DIR, "search-keywords.default.json");
export const SEARCH_KEYWORDS_PATH = path.join(DATA_DIR, "search-keywords.json");
export const DATABASE_PATH = path.join(DATA_DIR, "wind-v3.sqlite");
export const PORT = Number(process.env.WIND_V4_PORT || process.env.WIND_V3_PORT || 8773);

export function desktopOutputDir(config = {}) {
  const custom = String(config.desktopOutputDir || "").trim();
  return custom || path.join(os.homedir(), "Desktop", "风能公众号文章");
}
