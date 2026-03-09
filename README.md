# 🎬 Insta Reel Automation

Fully automated Instagram Reels poster. Picks videos from a Google Drive folder, generates viral captions with GPT-4o Vision, uploads to Cloudinary, posts to Instagram — on a schedule, forever.

---

## Architecture

```
Google Drive Folder
       │  (paginated list → random pick)
       ▼
  Download video locally
       │
       ▼
  ffmpeg → extract frames (up to 12 JPEGs)
       │
       ▼
  GPT-4o-mini Vision → caption + 25 hashtags
       │
       ▼
  Cloudinary upload (3 retries)
       │
       ▼
  Instagram Graph API → create container → poll → publish (5 retries, exp. backoff)
       │
       ▼
  Mark as posted in SQLite DB
  Delete local video + frames
  Send Telegram success notification
```

---

## Quick Start

### 1. Copy env file

```bash
cp .env.sample .env
# Fill in every value — the app will refuse to start with missing vars
```

### 2. Add your Google service account

Place your `service-account.json` in the project root **or** paste the JSON as `GOOGLE_SERVICE_ACCOUNT_JSON` in your `.env`.

Make sure the service account has **Viewer** access to the Drive folder.

### 3. Run locally

```bash
bun install
bun run index.ts
```

Set `RUN_ON_STARTUP=true` to trigger immediately instead of waiting for 9 AM.

---

## Docker (recommended for cloud)

```bash
# Build
docker build -t insta-reel-automation .

# Run with a persistent volume for the DB so it survives restarts
docker run -d \
  --name reel-bot \
  --restart unless-stopped \
  --env-file .env \
  -v reel-db:/data \
  insta-reel-automation
```

The SQLite database lives at `/data/reels.db` inside the container.  
**Always mount a volume at `/data`** or the DB resets on every restart and you'll re-post old reels.

---

## Schedule

| Slot    | Time     | Cron        |
|---------|----------|-------------|
| Morning | 9:00 AM  | `0 9 * * *` |
| Evening | 6:00 PM  | `0 18 * * *`|

Change `TIMEZONE` in `.env` to adjust (default: `Asia/Kolkata`).

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `GOOGLE_DRIVE_FOLDER_ID` | ✅ | ID from the Drive folder URL |
| `SERVICE_ACCOUNT_PATH` | ✅* | Path to service-account.json |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | ✅* | Or paste the JSON directly |
| `OPENAI_API_KEY` | ✅ | For GPT-4o Vision caption |
| `CLOUDINARY_CLOUD_NAME` | ✅ | Your Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | ✅ | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | ✅ | Cloudinary API secret |
| `IG_USER_ID` | ✅ | Instagram professional account ID |
| `IG_ACCESS_TOKEN` | ✅ | Long-lived page access token |
| `TELEGRAM_BOT_TOKEN` | ⚪ | For failure/success alerts |
| `TELEGRAM_CHAT_ID` | ⚪ | Your Telegram chat ID |
| `TIMEZONE` | ⚪ | Cron timezone (default: Asia/Kolkata) |
| `DB_PATH` | ⚪ | SQLite path (default: ./reels.db) |
| `RUN_ON_STARTUP` | ⚪ | Set `true` to run immediately |
| `DEBUG` | ⚪ | Set `true` for verbose logs |

*One of `SERVICE_ACCOUNT_PATH` or `GOOGLE_SERVICE_ACCOUNT_JSON` must be set.

---

## Bugs Fixed (vs original)

| # | Bug | Fix |
|---|-----|-----|
| 1 | Cron `"* 9 * * * *"` fired every second of the 9th minute | Fixed to `"0 9 * * *"` |
| 2 | `process.exit()` when no reels left killed the container | Now logs and returns gracefully |
| 3 | `markReelUploaded()` called before Instagram post succeeded | Moved to after confirmed publish |
| 4 | Failed upload left video file on disk forever | `finally{}` always cleans up |
| 5 | Failed upload left stale frames for the next run | `finally{}` cleans frames too |
| 6 | Instagram errors swallowed silently — retries never triggered | Errors now always re-thrown |
| 7 | `waitForProcessing()` had no timeout — infinite loop possible | Hard 10-minute deadline added |
| 8 | Drive list API: only fetched first 100 files (no pagination) | Full pagination loop added |
| 9 | Download had no timeout — could hang forever | 8-minute timeout + partial file cleanup |
| 10 | Cloudinary signature included `eager=` causing signature errors | Signature now uses only required params |
| 11 | `notifyFailure()` threw if Telegram was down, masking real error | Wrapped in try/catch, never propagates |
| 12 | Dockerfile CMD `bun run /index.ts` used wrong absolute path | Fixed to `bun run index.ts` |
| 13 | Always picked the same (oldest) unseen file — predictable | Random selection from unposted pool |
| 14 | ffmpeg paths unquoted — crashed on filenames with spaces | All paths now quoted |
| 15 | `cleanFrames()` threw if frames dir contained a subdirectory | Checks `isFile()` before unlinking |
| 16 | SQLite stored in cwd, wiped on container restart | Configurable `DB_PATH`, defaults to `/data` in Docker |
| 17 | Flat 15s retry delay — hammers API on persistent failures | Exponential backoff with jitter |
| 18 | No env validation — cryptic errors mid-pipeline | Startup validator exits early with clear message |

---

## Monitoring

Set up Telegram alerts:
1. Create a bot with [@BotFather](https://t.me/BotFather) — get `TELEGRAM_BOT_TOKEN`
2. Get your chat ID from [@userinfobot](https://t.me/userinfobot) — set `TELEGRAM_CHAT_ID`

You'll get a ✅ message on every successful post and a ❌ message with the failure stage on errors.

---

## IG Access Token Renewal

Instagram long-lived tokens expire after **60 days**. Set a calendar reminder to refresh yours at:
```
https://developers.facebook.com/tools/explorer/
```
or use Meta's token refresh endpoint before it expires.

