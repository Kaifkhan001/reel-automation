import { Database } from "bun:sqlite";
import fs from "fs";
import path from "path";
import { log } from "../utils/logger";

// Use DB_PATH env var when set (e.g. /data/reels.db on a mounted volume in Docker).
// Falls back to ./reels.db for local dev.
// IMPORTANT for cloud: mount a persistent volume and set DB_PATH=/data/reels.db
// so the database survives container restarts.
const DB_PATH = process.env.DB_PATH ?? "./reels.db";

// Make sure the parent directory exists
const dbDir = path.dirname(path.resolve(DB_PATH));
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(DB_PATH);

// WAL mode: allows reads and writes to not block each other,
// and is much less likely to corrupt on crash than the default journal mode.
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA synchronous = NORMAL;"); // Safe + fast

// Main tracking table
db.prepare(`
  CREATE TABLE IF NOT EXISTS uploaded_reels (
    drive_file_id  TEXT PRIMARY KEY,
    file_name      TEXT NOT NULL DEFAULT '',
    cloudinary_url TEXT DEFAULT '',
    caption        TEXT DEFAULT '',
    posted_at      DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`).run();

// Failure audit log — lets you see exactly what failed and at which stage
db.prepare(`
  CREATE TABLE IF NOT EXISTS pipeline_errors (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    drive_file_id TEXT NOT NULL DEFAULT '',
    file_name     TEXT NOT NULL DEFAULT '',
    stage         TEXT NOT NULL,
    error_msg     TEXT NOT NULL,
    failed_at     DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`).run();

log.info(`📦 Database ready: ${DB_PATH}`);

export default db;
