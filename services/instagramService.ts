import axios from "axios";
import { log } from "../utils/logger";

const GRAPH_API = "https://graph.facebook.com/v22.0";
const PROCESSING_POLL_INTERVAL_MS = 6_000;   // check status every 6 s
const PROCESSING_TIMEOUT_MS       = 10 * 60 * 1000; // give Meta max 10 min

/**
 * Polls the container status until it's FINISHED or errors out.
 * Has a hard timeout so it never loops forever.
 */
async function waitForProcessing(creationId: string, accessToken: string): Promise<void> {
  const deadline = Date.now() + PROCESSING_TIMEOUT_MS;
  let attempt = 0;

  while (Date.now() < deadline) {
    attempt++;
    const res = await axios.get(`${GRAPH_API}/${creationId}`, {
      params: { fields: "status_code", access_token: accessToken },
      timeout: 15_000,
    });

    const status: string = res.data.status_code ?? "UNKNOWN";
    log.info(`   Meta processing status [${attempt}]: ${status}`);

    if (status === "FINISHED") return;

    if (status === "ERROR" || status === "EXPIRED") {
      throw new Error(`Instagram container processing failed with status: ${status}`);
    }

    // IN_PROGRESS or PUBLISHED — keep waiting
    await sleep(PROCESSING_POLL_INTERVAL_MS);
  }

  throw new Error(
    `Instagram processing timed out after ${PROCESSING_TIMEOUT_MS / 1000}s for container ${creationId}`
  );
}

/**
 * Full 3-step Instagram Reels publish flow:
 *  1. Create media container
 *  2. Poll until Meta finishes processing the video
 *  3. Publish the container
 *
 * IMPORTANT: errors are always re-thrown so uploadWithRetry() can decide
 * whether to retry. The old code swallowed errors silently, which meant
 * retries never actually worked.
 */
export async function uploadReel(videoUrl: string, caption: string): Promise<{ id: string }> {
  const igUserId    = process.env.IG_USER_ID!;
  const accessToken = process.env.IG_ACCESS_TOKEN!;

  // Step 1 — create container
  log.info("📤 Creating Instagram media container...");
  const containerRes = await axios.post(
    `${GRAPH_API}/${igUserId}/media`,
    new URLSearchParams({
      media_type:   "REELS",
      video_url:    videoUrl,
      caption:      caption,
      access_token: accessToken,
    }),
    {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 30_000,
    }
  );

  const creationId: string = containerRes.data.id;
  if (!creationId) throw new Error("Instagram did not return a creation ID");
  log.info(`   Container created: ${creationId}`);

  // Step 2 — wait for Meta to process the video
  log.info("⏳ Waiting for Meta to process the video...");
  await waitForProcessing(creationId, accessToken);

  // Step 3 — publish
  log.info("🚀 Publishing reel...");
  const publishRes = await axios.post(
    `${GRAPH_API}/${igUserId}/media_publish`,
    null,
    {
      params:  { creation_id: creationId, access_token: accessToken },
      timeout: 30_000,
    }
  );

  const result = publishRes.data;
  if (!result?.id) throw new Error("Instagram publish succeeded but returned no post ID");

  log.info(`🎉 Reel published! Post ID: ${result.id}`);
  return result;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}