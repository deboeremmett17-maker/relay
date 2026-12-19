import "server-only";
import { getAccount, getMediaMany, type Account } from "./repo";
import { buildText, validateForPlatform } from "./platforms/meta";
import type { PostInput } from "./types";

export type ParsedInput = { ok: true; input: PostInput; accounts: Account[] } | { ok: false; error: string; issues?: Record<string, string[]> };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Validates a post from the client: types, ownership of accounts and media, and platform rules. */
export function parsePostInput(body: any): ParsedInput {
  if (!body || typeof body !== "object") return { ok: false, error: "Invalid request." };
  const input: PostInput = {
    caption: str(body.caption, 70000),
    hashtags: Array.isArray(body.hashtags)
      ? [...new Set(body.hashtags.map((h: unknown) => str(h, 100).replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean))].slice(0, 60) as string[]
      : [],
    link: str(body.link, 2000).trim(),
    mediaIds: Array.isArray(body.mediaIds) ? body.mediaIds.map((m: unknown) => str(m, 64)).slice(0, 35) : [],
    options: {
      titles:
        body.options?.titles && typeof body.options.titles === "object"
          ? Object.fromEntries(Object.entries(body.options.titles).map(([k, v]) => [k, str(v, 200)]))
          : {},
    },
    targets: Array.isArray(body.targets)
      ? body.targets.map((t: any) => ({
          accountId: str(t?.accountId, 64),
          captionOverride: typeof t?.captionOverride === "string" ? t.captionOverride.slice(0, 70000) : null,
        }))
      : [],
    scheduledAt: body.scheduledAt === null || body.scheduledAt === undefined ? null : Number(body.scheduledAt),
  };

  if (input.link && !/^https?:\/\/[^\s]+$/i.test(input.link)) return { ok: false, error: "The link must start with http:// or https://." };
  if (input.scheduledAt !== null) {
    if (!Number.isFinite(input.scheduledAt)) return { ok: false, error: "Invalid schedule time." };
    if (input.scheduledAt < Date.now() - 60_000) return { ok: false, error: "The scheduled time is in the past." };
  }
  if (input.targets.length === 0) return { ok: false, error: "Select at least one account to post to." };

  const media = getMediaMany(input.mediaIds);
  if (media.length !== input.mediaIds.length) return { ok: false, error: "One or more media files could not be found. Upload them again." };
  if (!input.caption.trim() && media.length === 0) return { ok: false, error: "Add a caption or some media." };

  const accounts: Account[] = [];
  const issues: Record<string, string[]> = {};
  for (const t of input.targets) {
    const acc = getAccount(t.accountId);
    if (!acc) return { ok: false, error: "One of the selected accounts is no longer connected." };
    if (accounts.some((a) => a.id === acc.id)) continue;
    accounts.push(acc);
    const text = buildText(acc.platform, input, t.captionOverride);
    const problems = validateForPlatform(acc.platform, text, media, { title: input.options.titles?.[acc.platform] });
    if (problems.length) issues[acc.platform] = problems;
  }
  if (Object.keys(issues).length) return { ok: false, error: "Some platforms can't accept this post yet.", issues };
  return { ok: true, input, accounts };
}
