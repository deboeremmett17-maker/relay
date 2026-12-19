import "server-only";
import {
  claimPost,
  getAccount,
  getMediaMany,
  getPost,
  markTargetFailed,
  markTargetProcessing,
  markTargetPublished,
  recomputePostStatus,
  setAccountError,
  updateAccountTokens,
  type Account,
  type Post,
  type TargetRow,
} from "./repo";
import { demoPublish, getProvider } from "./platforms";
import { buildText, PLATFORMS } from "./platforms/meta";
import { PlatformError } from "./platforms/http";
import type { PublishContext, PublishResult } from "./platforms/types";
import type { PostStatus } from "./types";

const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const refreshLocks = new Map<string, Promise<Account>>();

/** Returns the account with a valid access token, refreshing it first if it is about to expire. */
export async function ensureFreshToken(account: Account): Promise<Account> {
  if (account.isDemo) return account;
  if (!account.expiresAt || account.expiresAt > Date.now() + REFRESH_MARGIN_MS) return account;
  const provider = getProvider(account.platform);
  if (!provider.refresh || !account.refreshToken) {
    const msg = `${PLATFORMS[account.platform].name} authorization expired. Reconnect the account in Accounts.`;
    setAccountError(account.id, msg, "expired");
    throw new PlatformError(msg, 401, true);
  }
  // One refresh per account at a time: several platforms rotate refresh tokens on use.
  const running = refreshLocks.get(account.id);
  if (running) return running;
  const job = (async () => {
    try {
      const t = await provider.refresh!(account);
      updateAccountTokens(account.id, t);
      return getAccount(account.id)!;
    } catch (e) {
      const msg = `Couldn't refresh ${PLATFORMS[account.platform].name} authorization: ${(e as Error).message}. Reconnect the account.`;
      setAccountError(account.id, msg, "expired");
      throw new PlatformError(msg, 401, true);
    } finally {
      refreshLocks.delete(account.id);
    }
  })();
  refreshLocks.set(account.id, job);
  return job;
}

export type PublishFn = (ctx: PublishContext) => Promise<PublishResult>;

function defaultPublish(ctx: PublishContext) {
  return ctx.account.isDemo ? demoPublish(ctx) : getProvider(ctx.account.platform).publish(ctx);
}

async function publishTarget(post: Post, target: TargetRow, publish: PublishFn) {
  markTargetProcessing(target.id);
  try {
    if (!target.account_id) throw new PlatformError("This account was disconnected. Reconnect it to retry.");
    let account = getAccount(target.account_id);
    if (!account) throw new PlatformError("This account was disconnected. Reconnect it to retry.");
    account = await ensureFreshToken(account);
    const media = getMediaMany(post.mediaIds);
    if (media.length !== post.mediaIds.length) throw new PlatformError("One or more media files are missing.");
    const text = buildText(target.platform, post, target.caption_override);
    const result = await publish({
      account,
      text,
      title: post.options.titles?.[target.platform],
      link: post.link,
      media,
    });
    markTargetPublished(target.id, result.externalId, result.url);
  } catch (e) {
    const err = e as Error;
    const message = err instanceof PlatformError ? err.message : `Unexpected error: ${err.message}`;
    if (err instanceof PlatformError && err.authError && target.account_id) {
      setAccountError(target.account_id, message, "expired");
    }
    console.error(`[relay] publish ${post.id} → ${target.platform} failed:`, err.message);
    markTargetFailed(target.id, message);
  } finally {
    recomputePostStatus(post.id);
  }
}

const running = new Set<string>();

/**
 * Publishes every target of a post that hasn't been published yet, all at once.
 * A failure on one platform never affects the others, and targets that already
 * succeeded are never posted again — that is what makes retries safe.
 */
export async function runPost(postId: string, opts: { publish?: PublishFn; onlyTargetIds?: string[] } = {}) {
  if (running.has(postId)) return;
  running.add(postId);
  try {
    const post = getPost(postId);
    if (!post) return;
    const todo = post.targets.filter(
      (t) => t.status !== "published" && (!opts.onlyTargetIds || opts.onlyTargetIds.includes(t.id)),
    );
    await Promise.allSettled(todo.map((t) => publishTarget(post, t, opts.publish ?? defaultPublish)));
    recomputePostStatus(postId);
  } finally {
    running.delete(postId);
  }
}

/** Claims a post (so no other worker runs it) and publishes it. Returns false if it couldn't be claimed. */
export function startPublishing(
  postId: string,
  from: PostStatus[],
  opts: { publish?: PublishFn; onlyTargetIds?: string[] } = {},
): Promise<void> | false {
  if (!claimPost(postId, from)) return false;
  return runPost(postId, opts);
}
