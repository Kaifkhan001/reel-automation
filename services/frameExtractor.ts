import { exec } from "child_process";
import path from "path";
import { log } from "../utils/logger";

const FFMPEG_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes is plenty for a reel

/**
 * Extracts up to 12 frames (1 per second) from the video into ./frames/.
 * Paths are quoted so filenames with spaces work correctly.
 * Kills ffmpeg if it hangs past the timeout.
 */
export function extractFrames(videoPath: string): Promise<void> {
  const absVideo  = path.resolve(videoPath);
  const absFrames = path.resolve("./frames");

  // -vframes 12 caps output so we never send more than 12 images to the AI,
  // keeping token costs predictable regardless of video length.
  const cmd = `ffmpeg -y -i "${absVideo}" -vf fps=1 -vframes 12 "${absFrames}/frame-%03d.jpg"`;

  log.info(`🎞️  Extracting frames from "${path.basename(videoPath)}"...`);

  return new Promise<void>((resolve, reject) => {
    const proc = exec(cmd, { timeout: FFMPEG_TIMEOUT_MS }, (error, _stdout, stderr) => {
      if (error) {
        log.error(`ffmpeg failed: ${stderr?.slice(0, 500)}`);
        reject(new Error(`ffmpeg error: ${error.message}`));
      } else {
        log.info("🎞️  Frame extraction complete");
        resolve();
      }
    });

    // Belt-and-suspenders: exec's timeout kills the child but may not reject
    // the promise if the callback races. This timer guarantees rejection.
    const guard = setTimeout(() => {
      try { proc.kill("SIGKILL"); } catch { /* already dead */ }
      reject(new Error(`ffmpeg timed out after ${FFMPEG_TIMEOUT_MS / 1000}s`));
    }, FFMPEG_TIMEOUT_MS + 5_000);

    proc.on("close", () => clearTimeout(guard));
  });
}