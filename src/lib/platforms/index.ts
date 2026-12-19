import "server-only";
import { env } from "../env";
import { randomId } from "../crypto";
import { facebook } from "./facebook";
import { instagram } from "./instagram";
import { linkedin } from "./linkedin";
import { PLATFORMS, type PlatformId } from "./meta";
import { pinterest } from "./pinterest";
import { tiktok } from "./tiktok";
import type { ConnectedProfile, PlatformProvider, PublishContext, PublishResult } from "./types";
import { PlatformError, sleep } from "./http";
import { x } from "./x";
import { youtube } from "./youtube";

export const providers: Record<PlatformId, PlatformProvider> = {
  instagram,
  facebook,
  tiktok,
  x,
  linkedin,
  pinterest,
  youtube,
};

export function getProvider(id: PlatformId) {
  return providers[id];
}

export type ConnectMode = "oauth" | "demo" | "unavailable";

export function connectMode(id: PlatformId): ConnectMode {
  if (providers[id].isConfigured()) return "oauth";
  return env.demoMode ? "demo" : "unavailable";
}

// ───────────── Demo mode: simulated accounts and publishing ─────────────

const DEMO_NAMES: Record<PlatformId, { name: string; username: string }> = {
  instagram: { name: "Studio North", username: "studionorth" },
  facebook: { name: "Studio North", username: "studionorth" },
  tiktok: { name: "Studio North", username: "studionorth" },
  x: { name: "Studio North", username: "studionorth" },
  linkedin: { name: "Studio North", username: "studio-north" },
  pinterest: { name: "Studio North", username: "studionorth" },
  youtube: { name: "Studio North", username: "@studionorth" },
};

export function demoProfile(id: PlatformId): ConnectedProfile {
  const base = DEMO_NAMES[id];
  return {
    externalId: `demo-${id}`,
    name: base.name,
    username: base.username,
    avatarUrl: null,
    accessToken: `demo-${randomId()}`,
    refreshToken: `demo-${randomId()}`,
    expiresAt: id === "facebook" ? null : Date.now() + 1000 * 60 * 60 * 24 * 60,
    scopes: providers[id].scopes,
    meta:
      id === "pinterest"
        ? { boards: [{ id: "b1", name: "Inspiration" }, { id: "b2", name: "Product launches" }] }
        : id === "tiktok"
          ? { privacyLevels: ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "SELF_ONLY"] }
          : {},
    settings: id === "pinterest" ? { boardId: "b1" } : id === "youtube" ? { privacy: "public" } : {},
  };
}

const DEMO_ERRORS: Partial<Record<PlatformId, string>> = {
  instagram: "The media could not be fetched (simulated): Instagram timed out downloading the file.",
  tiktok: "spam_risk_too_many_posts (simulated): TikTok limits how many posts an account can make per day.",
  x: "Too Many Requests (simulated): rate limit reached, try again in a few minutes.",
  facebook: "(#200) Permissions error (simulated).",
  linkedin: "Unable to validate media (simulated).",
  pinterest: "Board not found (simulated).",
  youtube: "quotaExceeded (simulated): the request cannot be completed because you have exceeded your quota.",
};

export async function demoPublish(ctx: PublishContext): Promise<PublishResult> {
  const p = ctx.account.platform;
  const hasVideo = ctx.media.some((m) => m.mime.startsWith("video/"));
  await sleep(1200 + Math.random() * (hasVideo ? 4000 : 2200));
  if (Math.random() < env.demoFailureRate) throw new PlatformError(DEMO_ERRORS[p] ?? "Simulated failure");
  // Simulated posts have no public URL.
  return { externalId: `demo-${randomId(8)}`, url: null };
}

export function platformName(id: PlatformId) {
  return PLATFORMS[id].name;
}
