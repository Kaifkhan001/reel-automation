import axios from "axios";
import fs from "fs";
import FormData from "form-data";
import crypto from "crypto";
import { log } from "../utils/logger";

const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes — reels can be large
const MAX_CLOUDINARY_RETRIES = 3;

/**
 * Uploads a video to Cloudinary and returns its public secure_url.
 *
 * Signature fix: the signed param string must contain ONLY the params
 * you actually send in the request, in alphabetical order, with no extras.
 * The original code included "eager=" in the signature but that can cause
 * "Invalid Signature" errors on accounts without eager enabled.
 *
 * Retries up to 3 times with exponential backoff before throwing.
 */
export async function uploadVideo(videoPath: string): Promise<string> {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME!;
  const apiKey    = process.env.CLOUDINARY_API_KEY!;
  const apiSecret = process.env.CLOUDINARY_API_SECRET!;

  for (let attempt = 1; attempt <= MAX_CLOUDINARY_RETRIES; attempt++) {
    try {
      const url = await attemptCloudinaryUpload(videoPath, cloudName, apiKey, apiSecret);
      log.info(`☁️  Cloudinary upload succeeded: ${url}`);
      return url;
    } catch (err: any) {
      log.warn(`Cloudinary upload attempt ${attempt}/${MAX_CLOUDINARY_RETRIES} failed: ${err.message}`);
      if (attempt === MAX_CLOUDINARY_RETRIES) throw err;
      const delay = 10_000 * attempt; // 10s, 20s
      log.info(`   Retrying in ${delay / 1000}s...`);
      await sleep(delay);
    }
  }

  // TypeScript: unreachable, but satisfies the return type
  throw new Error("Cloudinary upload failed after all retries");
}

async function attemptCloudinaryUpload(
  videoPath: string,
  cloudName: string,
  apiKey: string,
  apiSecret: string
): Promise<string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();

  // Signature: alphabetically sorted params joined with &, then apiSecret appended.
  // Only include params that are actually sent in the form. "resource_type" is NOT signed.
  const sigString = `timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash("sha1").update(sigString).digest("hex");

  const form = new FormData();
  form.append("file", fs.createReadStream(videoPath));
  form.append("api_key", apiKey);
  form.append("timestamp", timestamp);
  form.append("signature", signature);
  form.append("resource_type", "video");

  log.info(`☁️  Uploading to Cloudinary: "${videoPath}"`);

  const response = await axios.post(
    `https://api.cloudinary.com/v1_1/${cloudName}/video/upload`,
    form,
    {
      headers: form.getHeaders(),
      timeout: UPLOAD_TIMEOUT_MS,
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
    }
  );

  const url: string | undefined = response.data?.secure_url;
  if (!url) throw new Error("Cloudinary response missing secure_url");
  return url;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}