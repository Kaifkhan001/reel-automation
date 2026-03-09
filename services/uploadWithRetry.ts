import { uploadReel } from "./instagramService";
import { log } from "../utils/logger";

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 20_000; // 20 s base; grows exponentially

/**
 * Retries the Instagram reel publish up to MAX_RETRIES times.
 * Uses exponential backoff with jitter so we don't hammer the API
 * if Meta is having a bad time.
 *
 * Backoff schedule (approximate):
 *   attempt 1 fail → wait ~20s
 *   attempt 2 fail → wait ~40s
 *   attempt 3 fail → wait ~80s
 *   attempt 4 fail → wait ~160s
 *   attempt 5 fail → throw
 */
export async function uploadWithRetry(
  videoUrl: string,
  caption: string
): Promise<{ id: string }> {
  let lastErr: unknown;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      log.info(`📲 Instagram upload attempt ${attempt}/${MAX_RETRIES}`);
      const result = await uploadReel(videoUrl, caption);
      log.info(`✅ Instagram upload successful on attempt ${attempt}`);
      return result;
    } catch (err: any) {
      lastErr = err;

      const detail = err.response?.data
        ? JSON.stringify(err.response.data)
        : err.message;

      log.warn(`Attempt ${attempt} failed: ${detail}`);

      // Don't sleep after the last attempt
      if (attempt < MAX_RETRIES) {
        const delay = BASE_DELAY_MS * Math.pow(2, attempt - 1) + jitter();
        log.info(`   Retrying in ${Math.round(delay / 1000)}s...`);
        await sleep(delay);
      }
    }
  }

  log.error(`❌ Instagram upload failed after ${MAX_RETRIES} attempts`);
  throw lastErr;
}

/** ±20 % random jitter to spread out retries if multiple instances run */
function jitter() {
  return (Math.random() - 0.5) * BASE_DELAY_MS * 0.4;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}