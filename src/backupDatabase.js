import fs from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR, DATABASE_PATH } from "./paths.js";
import { stamp } from "./utils.js";

await fs.mkdir(path.join(DATA_DIR, "backups"), { recursive: true });

const backupPath = path.join(DATA_DIR, "backups", `wind-v3-${stamp()}.sqlite`);
const db = new DatabaseSync(DATABASE_PATH);

try {
  db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
  db.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}';`);
  console.log(`数据库备份完成：${backupPath}`);
} finally {
  db.close();
}
