import { log } from "./logger";

// These MUST be set or the process exits immediately with a clear message.
const REQUIRED_VARS = [
  "OPENAI_API_KEY",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
  "IG_USER_ID",
  "IG_ACCESS_TOKEN",
  "GOOGLE_DRIVE_FOLDER_ID",
];

export function validateEnv(): void {
  const missing: string[] = [];

  for (const key of REQUIRED_VARS) {
    const val = process.env[key];
    if (!val || val.trim() === "") {
      missing.push(key);
    }
  }

  if (missing.length > 0) {
    console.error("\n❌  STARTUP FAILED — missing required environment variables:\n");
    for (const key of missing) {
      console.error(`   • ${key}`);
    }
    console.error("\nAdd them to your .env file or container env config and restart.\n");
    process.exit(1);
  }

  // Soft warnings for optional-but-useful vars
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID) {
    log.warn("TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID not set — failure alerts will be logged only, not sent.");
  }

  log.info("✅  All required env vars present");
}
