import fs from "fs";
import path from "path";
import { log } from "./logger";

/** Deletes all FILES inside a folder. Safe: ignores subdirs, won't throw if folder is missing. */
export function cleanFrames(folder = "./frames"): void {
  if (!fs.existsSync(folder)) return;

  let cleaned = 0;
  for (const entry of fs.readdirSync(folder)) {
    const full = path.join(folder, entry);
    try {
      if (fs.statSync(full).isFile()) {
        fs.unlinkSync(full);
        cleaned++;
      }
    } catch {
      // Already gone or a directory — skip silently
    }
  }
  log.debug(`Cleaned ${cleaned} frame(s) from ${folder}`);
}

/** Safely delete a single file — logs a warning but never throws. */
export function safeDeleteFile(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      log.info(`🗑️  Deleted local file: ${filePath}`);
    }
  } catch (err: any) {
    log.warn(`Could not delete ${filePath}: ${err.message}`);
  }
}

/** Ensure a directory exists, creating it recursively if needed. */
export function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}