import fs from "fs";
import "dotenv/config";

import { downloadVideo } from "../services/driveService";
import { getNextReel, markReelUploaded, recordPipelineError } from "./reelSelector";
import { extractFrames } from "../services/frameExtractor";
import { generateCaption } from "../services/aiService";
import { uploadVideo } from "../services/cloudinaryService";
import { uploadWithRetry } from "../services/uploadWithRetry";
import { acquireLock, releaseLock } from "./uploadLock";
import { notifyFailure, notifySuccess } from "../services/notifyFailure";
import { cleanFrames, safeDeleteFile, ensureDir } from "../utils/cleanup";
import { log } from "../utils/logger";

// Read from env so you can change the folder without touching code
const FOLDER_ID = process.env.GOOGLE_DRIVE_FOLDER_ID!;

export default async function runPipeline(): Promise<void> {
  // ── Guard: prevent two pipelines running at the same time ─────────────────
  if (!acquireLock()) {
    log.warn("⏭️  Pipeline already running — skipping this slot");
    return;
  }

  // These will be set as we progress, so finally{} can clean up regardless
  // of where an error occurs.
  let videoPath: string | null = null;
  let currentReel: { id: string; name: string } | null = null;
  let stage = "init";

  try {
    // ── 1. Ensure directories exist ─────────────────────────────────────────
    ensureDir("./downloads");
    ensureDir("./frames");
    // Wipe stale frames from a previous run up front
    cleanFrames("./frames");

    // ── 2. Pick a reel from Drive ────────────────────────────────────────────
    stage = "reel-selection";
    currentReel = await getNextReel(FOLDER_ID);

    if (!currentReel) {
      // All reels posted OR Drive is empty — NOT an error, just log and wait.
      // DO NOT call process.exit() here — that would kill the whole container.
      log.info("💤 No unposted reels available right now. Waiting for the next scheduled run.");
      return;
    }

    log.info(`▶️  Starting pipeline for: "${currentReel.name}"`);

    // ── 3. Download ──────────────────────────────────────────────────────────
    stage = "download";
    const downloadedPath = await downloadVideo(currentReel.id, currentReel.name);
    videoPath = downloadedPath;

    // Sanity check — confirm file is on disk and non-empty
    const stat = fs.statSync(videoPath);
    if (stat.size === 0) throw new Error(`Downloaded file is empty: ${videoPath}`);
    log.info(`📁 Local file: ${videoPath} (${(stat.size / 1024 / 1024).toFixed(2)} MB)`);

    // ── 4. Extract frames ────────────────────────────────────────────────────
    stage = "frame-extraction";
    await extractFrames(videoPath);

    const frameFiles = fs
      .readdirSync("./frames")
      .filter((f) => f.endsWith(".jpg"))
      .sort()
      .slice(0, 4)
      .map((f) => `./frames/${f}`);

    if (frameFiles.length === 0) {
      throw new Error("ffmpeg ran but produced no frames — video may be corrupt or unreadable");
    }
    log.info(`🖼️  Using ${frameFiles.length} frame(s) for caption`);

    // ── 5. Generate caption ──────────────────────────────────────────────────
    stage = "caption-generation";
    const caption = await generateCaption(frameFiles);
    log.info(`✍️  Caption:\n${caption}`);

    // ── 6. Upload to Cloudinary ──────────────────────────────────────────────
    // (Cloudinary has its own internal retry — see cloudinaryService.ts)
    stage = "cloudinary-upload";
    const cloudinaryUrl = await uploadVideo(videoPath);
    log.info(`☁️  Cloudinary URL: ${cloudinaryUrl}`);

    // ── 7. Post to Instagram ─────────────────────────────────────────────────
    // uploadWithRetry handles exponential backoff and re-throws on final failure.
    stage = "instagram-post";
    const igResult = await uploadWithRetry(cloudinaryUrl, caption);

    // ── 8. Mark as posted in DB ──────────────────────────────────────────────
    // ONLY mark after a confirmed successful Instagram post.
    // If we marked before and Instagram failed, the reel would be permanently skipped.
    stage = "db-write";
    markReelUploaded(currentReel.id, currentReel.name, cloudinaryUrl, caption);

    // ── 9. Send success notification ─────────────────────────────────────────
    await notifySuccess(currentReel.name, igResult.id, caption);

    log.info(`🏁 Pipeline complete for "${currentReel.name}"`);
  } catch (err: any) {
    // ── Error handling ───────────────────────────────────────────────────────
    const errMsg = err.response?.data
      ? JSON.stringify(err.response.data)
      : err.message ?? String(err);

    log.error(`Pipeline crashed at stage "${stage}": ${errMsg}`);

    // Persist error to DB for auditing
    if (currentReel) {
      recordPipelineError(currentReel.id, currentReel.name, stage, errMsg);
    }

    // Send Telegram alert (never throws)
    await notifyFailure(
      stage,
      currentReel ? `File: ${currentReel.name}\n${errMsg}` : errMsg
    );
  } finally {
    // ── Cleanup: always runs, even on success ────────────────────────────────
    // Delete the local video to free disk space
    if (videoPath) {
      safeDeleteFile(videoPath);
    }
    // Clear frames directory for the next run
    cleanFrames("./frames");

    releaseLock();
    log.info("🔓 Pipeline lock released");
  }
}