import db from "../db/database";
import { getDriveVideos } from "../services/driveService";
import { log } from "../utils/logger";

export interface DriveFile {
  id: string;
  name: string;
}

/**
 * Pulls the full list of Drive videos (paginated — handles thousands),
 * filters out already-posted ones, and picks ONE at random from the
 * remaining pool. Random selection keeps the posting order unpredictable,
 * which looks more natural to Instagram's algorithm.
 */
export async function getNextReel(folderId: string): Promise<DriveFile | null> {
  let allVideos: DriveFile[];

  try {
    allVideos = await getDriveVideos(folderId);
  } catch (err: any) {
    log.error(`Failed to list Drive videos: ${err.message}`);
    throw err;
  }

  if (!allVideos || allVideos.length === 0) {
    log.warn("No videos found in the Drive folder at all.");
    return null;
  }

  log.info(`📂 Drive folder contains ${allVideos.length} video(s) total`);

  // Load every already-posted ID in one query
  const posted = db
    .query(`SELECT drive_file_id FROM uploaded_reels`)
    .all() as { drive_file_id: string }[];

  const postedIds = new Set(posted.map((r) => r.drive_file_id));
  const unposted = allVideos.filter((v) => !postedIds.has(v.id));

  if (unposted.length === 0) {
    log.warn("🎉 All videos in the Drive folder have been posted already.");
    return null;
  }

  log.info(`🎬 ${unposted.length} unposted video(s) available`);

  // Random pick — avoids always posting the oldest file first,
  // which could look repetitive if several accounts use the same folder.
  const pick = unposted[Math.floor(Math.random() * unposted.length)]!;
  log.info(`🎯 Selected: "${pick.name}" (${pick.id})`);

  return pick;
}

/**
 * Records a reel as successfully posted.
 * Call this ONLY after the Instagram publish succeeds.
 */
export function markReelUploaded(
  driveFileId: string,
  fileName: string,
  cloudinaryUrl: string,
  caption: string
): void {
  db.run(
    `INSERT OR REPLACE INTO uploaded_reels
       (drive_file_id, file_name, cloudinary_url, caption, posted_at)
     VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`,
    [driveFileId, fileName, cloudinaryUrl, caption]
  );
  log.info(`✅ Marked as posted in DB: "${fileName}"`);
}

/**
 * Writes a failure record to pipeline_errors for auditing.
 * Never throws — logging a failure must never cause another failure.
 */
export function recordPipelineError(
  driveFileId: string,
  fileName: string,
  stage: string,
  error: unknown
): void {
  const msg = error instanceof Error ? error.message : String(error);
  try {
    db.run(
      `INSERT INTO pipeline_errors (drive_file_id, file_name, stage, error_msg)
       VALUES (?, ?, ?, ?)`,
      [driveFileId, fileName, stage, msg]
    );
  } catch {
    // Swallow — we never want failure logging to propagate
  }
}