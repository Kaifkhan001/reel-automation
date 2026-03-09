FROM oven/bun:1

WORKDIR /app

# Install ffmpeg (required for frame extraction)
RUN apt-get update && apt-get install -y ffmpeg --no-install-recommends && rm -rf /var/lib/apt/lists/*

# Install dependencies first (better layer caching)
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# Copy source
COPY . .

# Create directories that the pipeline writes to
# /data is where the persistent SQLite DB lives — mount a volume here
RUN mkdir -p /data downloads frames

# Tell the app where to store the DB (override with DB_PATH env var if needed)
ENV DB_PATH=/data/reels.db

# BUG FIX: original was "bun run /index.ts" — the leading "/" made it look
# for the file at the filesystem root instead of /app. Fixed to relative path.
CMD ["bun", "run", "index.ts"]

