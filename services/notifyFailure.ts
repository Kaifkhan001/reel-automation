import axios from "axios";
import { log } from "../utils/logger";

const TELEGRAM_TIMEOUT_MS = 10_000;

/**
 * Sends a Telegram message to the configured chat.
 * NEVER throws — Telegram being down must not crash the pipeline or mask the real error.
 * If Telegram creds are not configured, just logs locally.
 */
async function sendTelegram(text: string): Promise<void> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId   = process.env.TELEGRAM_CHAT_ID;

  if (!botToken || !chatId) {
    // Telegram not configured — degrade gracefully
    log.warn(`[Telegram not configured] ${text}`);
    return;
  }

  try {
    await axios.post(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      { chat_id: chatId, text, parse_mode: "HTML" },
      { timeout: TELEGRAM_TIMEOUT_MS }
    );
  } catch (err: any) {
    // Log the Telegram error but DO NOT propagate it
    log.warn(`Telegram notification failed (non-fatal): ${err.message}`);
  }
}

/** Notify about a pipeline failure. Safe to call from any catch block. */
export async function notifyFailure(
  stage: string,
  details: string = ""
): Promise<void> {
  const msg = [
    `❌ <b>Reel pipeline failed</b>`,
    `📍 Stage: <code>${stage}</code>`,
    details ? `💬 ${details}` : "",
    `🕐 ${new Date().toISOString()}`,
  ]
    .filter(Boolean)
    .join("\n");

  log.error(`Pipeline failure — ${stage}: ${details}`);
  await sendTelegram(msg);
}

/** Notify about a successful post — great for peace of mind monitoring. */
export async function notifySuccess(
  fileName: string,
  postId: string,
  caption: string
): Promise<void> {
  const preview = caption.slice(0, 120) + (caption.length > 120 ? "…" : "");
  const msg = [
    `✅ <b>Reel posted!</b>`,
    `🎬 File: <code>${fileName}</code>`,
    `📄 Post ID: <code>${postId}</code>`,
    `✍️ Caption preview: ${preview}`,
    `🕐 ${new Date().toISOString()}`,
  ].join("\n");

  log.info(`Reel posted successfully — ${fileName} (${postId})`);
  await sendTelegram(msg);
}

export default notifyFailure;