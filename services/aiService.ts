import OpenAI from "openai";
import fs from "fs";
import { log } from "../utils/logger";

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const AI_TIMEOUT_MS = 60_000; // 60 s — Vision calls can be slower than text-only

/**
 * Sends up to 4 reel frames to GPT-4o-mini Vision and returns
 * a hook-style caption + 25 targeted hashtags for a study/motivation page.
 *
 * Caption strategy:
 *  • Short psychological hook (students stop scrolling)
 *  • Saves-bait phrasing ("screenshot this", relatable truth)
 *  • Mix of broad reach (#studymotivation) + niche depth (#iitjeepreparation)
 *    which is what actually compounds followers on theme pages.
 */
export async function generateCaption(imagePaths: string[]): Promise<string> {
  const validPaths = imagePaths.slice(0, 4).filter((p) => fs.existsSync(p));

  if (validPaths.length === 0) {
    throw new Error("No frame files found on disk — cannot generate caption");
  }

  log.info(`🤖 Generating caption from ${validPaths.length} frame(s)...`);

  const images = validPaths.map((p) => ({
    type: "input_image" as const,
    image_url: `data:image/jpeg;base64,${fs.readFileSync(p, "base64")}`,
    detail: "low" as const,
  }));

  const systemPrompt = `You are the content strategist behind some of the fastest-growing Indian study motivation pages on Instagram.
Your job is to write captions that make students stop scrolling, save the post, and follow the page.

CAPTION RULES:
- 1–2 lines maximum, under 25 words total
- Must start with a psychological hook — a relatable truth, a fear, or a bold statement
- Write in second person ("you", "your") to feel personal
- NO generic phrases like "work hard", "stay focused", "believe in yourself"
- NO emojis in the caption body
- Tone: raw, honest, a little intense — the feeling of 2 AM before an exam

HASHTAG RULES:
- Exactly 25 hashtags on a single line after one blank line
- Mix: 5 broad (#studymotivation, #studentlife), 10 mid-tier (#iitjee, #neet2025, #upscaspirant, #studygrind), 10 niche (#iitjeepreparation, #studywithaim, #selfstudy, #examwarrior, #studyroutine)
- Do not repeat hashtags
- All lowercase

OUTPUT FORMAT — output ONLY this, nothing else, no labels:
<caption line 1>
<caption line 2 if needed>

#tag1 #tag2 ... #tag25`;

  // Use AbortController to enforce our own timeout
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

  try {
    const response = await (client.responses.create as any)(
      {
        model: "gpt-4.1-mini",
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: systemPrompt },
              ...images,
            ],
          },
        ],
      },
      { signal: controller.signal }
    );

    clearTimeout(timer);
    const caption: string = response.output_text?.trim() ?? "";

    if (!caption) throw new Error("AI returned an empty response");

    log.info(`✍️  Caption ready (${caption.length} chars)`);
    return caption;
  } catch (err: any) {
    clearTimeout(timer);
    if (err.name === "AbortError") {
      throw new Error(`AI caption timed out after ${AI_TIMEOUT_MS / 1000}s`);
    }
    throw err;
  }
}