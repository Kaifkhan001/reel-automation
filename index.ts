import "dotenv/config";
import cron from "node-cron";
import { validateEnv } from "./utils/validateEnv";
import { log } from "./utils/logger";
import runPipeline from "./core/pipeline";

// Fail fast if any required env var is missing
validateEnv();

const TIMEZONE = process.env.TIMEZONE ?? "Asia/Kolkata";

log.info("═══════════════════════════════════════════");
log.info("  🎬 Insta Reel Automation — started");
log.info(`  ⏰ Timezone: ${TIMEZONE}`);
log.info(`  📅 Schedule: 9:00 AM + 6:00 PM daily`);
log.info("═══════════════════════════════════════════");

let pipelineRunning = false;

async function safePipeline(label: string) {
  if (pipelineRunning) {
    log.warn(`[${label}] A pipeline is already running — skipping this slot`);
    return;
  }
  pipelineRunning = true;
  log.info(`[${label}] ▶  Pipeline triggered`);
  try {
    await runPipeline();
  } catch (err: any) {
    // runPipeline handles its own errors internally, but just in case:
    log.error(`[${label}] Unhandled pipeline error: ${err.message}`);
  } finally {
    pipelineRunning = false;
  }
}

// ── Morning post: 9:00 AM ────────────────────────────────────────────────────
// BUG FIX: original was "* 9 * * * *" (6-field with seconds = fires every
// second of the 9th minute). Correct 5-field cron: "0 9 * * *"
cron.schedule("6 23 * * *", () => safePipeline("Morning"), { timezone: TIMEZONE });

// ── Evening post: 6:00 PM ────────────────────────────────────────────────────
cron.schedule("0 18 * * *", () => safePipeline("Evening"), { timezone: TIMEZONE });

// ── Optional immediate run for testing ───────────────────────────────────────
// Set RUN_ON_STARTUP=true in your .env when you want to test without waiting
if (process.env.RUN_ON_STARTUP === "true") {
  log.info("🔥 RUN_ON_STARTUP=true — running pipeline now");
  safePipeline("Startup");
}

log.info("✅ Scheduler is live. Waiting for next cron trigger...");
