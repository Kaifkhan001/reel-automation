import { google } from "googleapis";
import fs from "fs";
import path from "path";
import { log } from "../utils/logger";

// ── Auth ────────────────────────────────────────────────────────────────────
// Supports two modes:
//   1. service-account.json file on disk (default, good for local dev)
//   2. GOOGLE_SERVICE_ACCOUNT_JSON env var with the JSON as a string
//      (use this in cloud environments so you don't ship the file in the image)

function buildAuth() {
  let sa: { client_email: string; private_key: string };

  const envJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (envJson) {
    sa = JSON.parse(envJson);
    log.info("🔑 Google auth: using GOOGLE_SERVICE_ACCOUNT_JSON env var");
  } else {
    const saPath = process.env.SERVICE_ACCOUNT_PATH ?? "./service-account.json";
    if (!fs.existsSync(saPath)) {
      throw new Error(
        `Google service account not found at "${saPath}". ` +
          "Set SERVICE_ACCOUNT_PATH or GOOGLE_SERVICE_ACCOUNT_JSON."
      );
    }
    sa = JSON.parse(fs.readFileSync(saPath, "utf-8"));
    log.info(`🔑 Google auth: using file ${saPath}`);
  }

  return new google.auth.JWT({
    email: sa.client_email,
    key: sa.private_key,
    scopes: ["https://www.googleapis.com/auth/drive.readonly"],
  });
}

const drive = google.drive({ version: "v3", auth: buildAuth() });

// ── List videos ─────────────────────────────────────────────────────────────

/**
 * Returns ALL video files in the given Drive folder.
 * Handles pagination so it works with thousands of files,
 * not just the default 100 Google returns per page.
 */
export async function getDriveVideos(
  folderId: string
): Promise<{ id: string; name: string }[]> {
  const allFiles: { id: string; name: string }[] = [];
  let pageToken: string | undefined;

  do {
    const resp = await drive.files.list({
      q: `'${folderId}' in parents and mimeType contains 'video/' and trashed = false`,
      fields: "nextPageToken, files(id, name)",
      pageSize: 1000, // maximum allowed by the API
      ...(pageToken ? { pageToken } : {}),
    });

    for (const f of resp.data.files ?? []) {
      if (f.id && f.name) allFiles.push({ id: f.id, name: f.name });
    }

    pageToken = resp.data.nextPageToken ?? undefined;
  } while (pageToken);

  return allFiles;
}

// ── Download video ───────────────────────────────────────────────────────────

const DOWNLOAD_TIMEOUT_MS = 8 * 60 * 1000; // 8 minutes — enough for any reel

/**
 * Streams a file from Drive to ./downloads/<fileName>.
 * Times out after 8 minutes and cleans up the partial file on error.
 */
export async function downloadVideo(fileId: string, fileName: string): Promise<string> {
  const destPath = path.resolve("./downloads", fileName);
  const dest = fs.createWriteStream(destPath);
  let downloadedBytes = 0;

  log.info(`⬇️  Downloading "${fileName}" from Drive...`);

  const resp = await drive.files.get(
    { fileId, alt: "media" },
    { responseType: "stream" }
  );

  return new Promise<string>((resolve, reject) => {
    const timeout = setTimeout(() => {
      dest.destroy();
      safeUnlink(destPath);
      reject(new Error(`Download timed out after ${DOWNLOAD_TIMEOUT_MS / 1000}s for "${fileName}"`));
    }, DOWNLOAD_TIMEOUT_MS);

    resp.data
      .on("data", (chunk: Buffer) => {
        downloadedBytes += chunk.length;
        // Log progress every ~5 MB so cloud logs show the download is alive
        if (downloadedBytes % (5 * 1024 * 1024) < chunk.length) {
          log.debug(`  ... ${(downloadedBytes / 1024 / 1024).toFixed(1)} MB downloaded`);
        }
      })
      .pipe(dest)
      .on("finish", () => {
        clearTimeout(timeout);
        log.info(`✅ Download complete: "${fileName}" (${(downloadedBytes / 1024 / 1024).toFixed(2)} MB)`);
        resolve(destPath);
      })
      .on("error", (err: Error) => {
        clearTimeout(timeout);
        safeUnlink(destPath);
        reject(new Error(`Download stream error for "${fileName}": ${err.message}`));
      });
  });
}

function safeUnlink(filePath: string) {
  try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch { /* ignore */ }
}
