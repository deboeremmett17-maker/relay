import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

function bool(v: string | undefined, fallback: boolean) {
  if (v === undefined || v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

export const DATA_DIR = path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || "./data");

/**
 * Creates the data folders on first use. This is deliberately not done at
 * import time: hosts such as Render attach the persistent disk only when the
 * app runs, not during the build, which imports these modules.
 */
export function ensureDataDirs() {
  fs.mkdirSync(path.join(DATA_DIR, "uploads"), { recursive: true });
}

/**
 * The app secret signs sessions and media URLs and derives the token
 * encryption key. If none is configured we generate one and keep it in the
 * data directory (mode 600) so encrypted tokens survive restarts.
 */
function loadSecret(): string {
  const fromEnv = process.env.APP_SECRET;
  if (fromEnv && fromEnv.length >= 32) return fromEnv;
  if (fromEnv) throw new Error("APP_SECRET must be at least 32 characters long.");
  const file = path.join(DATA_DIR, ".app-secret");
  if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").trim();
  const generated = crypto.randomBytes(48).toString("base64url");
  ensureDataDirs();
  fs.writeFileSync(file, generated, { mode: 0o600 });
  console.warn(`[relay] APP_SECRET not set; generated one in ${file}. Set APP_SECRET in production.`);
  return generated;
}

export const env = {
  // On Render, RENDER_EXTERNAL_URL is the service's public https address.
  appUrl: (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000").replace(/\/$/, ""),
  appPassword: process.env.APP_PASSWORD || "",
  appSecret: loadSecret(),
  maxUploadBytes: Number(process.env.MAX_UPLOAD_MB || 1024) * 1024 * 1024,
  demoMode: bool(process.env.DEMO_MODE, true),
  demoFailureRate: Math.min(1, Math.max(0, Number(process.env.DEMO_FAILURE_RATE ?? 0.15))),
  cronSecret: process.env.CRON_SECRET || "",
  metaGraphVersion: process.env.META_GRAPH_VERSION || "v23.0",
  linkedinVersion: process.env.LINKEDIN_API_VERSION || "202511",
};

export function cred(name: string): string {
  return process.env[name] || "";
}

export function redirectUri(platform: string) {
  return `${env.appUrl}/api/oauth/${platform}/callback`;
}
