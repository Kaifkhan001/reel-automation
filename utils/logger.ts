// Structured logger with timestamps and levels.
// In cloud environments (Railway, Fly, GCP) every log line gets ingested —
// having consistent timestamps + levels makes grep/filtering trivial.

function ts(): string {
  return new Date().toISOString();
}

export const log = {
  info:  (msg: string, ...args: any[]) => console.log( `[${ts()}] [INFO]  ${msg}`, ...args),
  warn:  (msg: string, ...args: any[]) => console.warn( `[${ts()}] [WARN]  ${msg}`, ...args),
  error: (msg: string, ...args: any[]) => console.error(`[${ts()}] [ERROR] ${msg}`, ...args),
  debug: (msg: string, ...args: any[]) => {
    if (process.env.DEBUG === "true") {
      console.log(`[${ts()}] [DEBUG] ${msg}`, ...args);
    }
  },
};
