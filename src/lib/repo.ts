import "server-only";
import { db, now } from "./db";
import { decryptNullable, encryptNullable, randomId } from "./crypto";
import type {
  AccountDTO,
  AccountSettings,
  AccountStatus,
  MediaDTO,
  PostDTO,
  PostInput,
  PostOptions,
  PostStatus,
  TargetDTO,
  TargetStatus,
} from "./types";
import type { PlatformId } from "./platforms/meta";

// ───────────────────────── Accounts ─────────────────────────

export interface AccountRow {
  id: string;
  platform: PlatformId;
  external_id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  expires_at: number | null;
  refresh_expires_at: number | null;
  scopes: string;
  status: AccountStatus;
  last_error: string | null;
  last_error_at: number | null;
  settings: string;
  meta: string;
  is_demo: number;
  created_at: number;
  updated_at: number;
}

/** Server-side account with decrypted tokens. Never send to the client. */
export interface Account {
  id: string;
  platform: PlatformId;
  externalId: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: number | null;
  refreshExpiresAt: number | null;
  scopes: string[];
  status: AccountStatus;
  settings: AccountSettings;
  meta: Record<string, unknown>;
  isDemo: boolean;
}

function toAccount(r: AccountRow): Account {
  return {
    id: r.id,
    platform: r.platform,
    externalId: r.external_id,
    name: r.name,
    username: r.username,
    avatarUrl: r.avatar_url,
    accessToken: decryptNullable(r.access_token_enc),
    refreshToken: decryptNullable(r.refresh_token_enc),
    expiresAt: r.expires_at,
    refreshExpiresAt: r.refresh_expires_at,
    scopes: r.scopes ? r.scopes.split(/[ ,]+/).filter(Boolean) : [],
    status: r.status,
    settings: JSON.parse(r.settings),
    meta: JSON.parse(r.meta),
    isDemo: !!r.is_demo,
  };
}

function accountDTO(r: AccountRow, canRefresh: boolean): AccountDTO {
  const meta = JSON.parse(r.meta) as Record<string, unknown>;
  // An access token past its expiry with no way to refresh is shown as expired.
  const expired = r.expires_at !== null && r.expires_at < now() && (!r.refresh_token_enc || !canRefresh);
  return {
    id: r.id,
    platform: r.platform,
    name: r.name,
    username: r.username,
    avatarUrl: r.avatar_url,
    status: r.status === "connected" && expired ? "expired" : r.status,
    scopes: r.scopes ? r.scopes.split(/[ ,]+/).filter(Boolean) : [],
    expiresAt: r.expires_at,
    canRefresh: canRefresh && !!r.refresh_token_enc,
    lastError: r.last_error,
    lastErrorAt: r.last_error_at,
    settings: JSON.parse(r.settings),
    options: {
      boards: meta.boards as { id: string; name: string }[] | undefined,
      privacyLevels: meta.privacyLevels as string[] | undefined,
    },
    isDemo: !!r.is_demo,
    createdAt: r.created_at,
  };
}

export function listAccountDTOs(canRefresh: (p: PlatformId) => boolean): AccountDTO[] {
  const rows = db().prepare("SELECT * FROM accounts ORDER BY platform, created_at").all() as AccountRow[];
  return rows.map((r) => accountDTO(r, canRefresh(r.platform)));
}

export function getAccount(id: string): Account | null {
  const r = db().prepare("SELECT * FROM accounts WHERE id = ?").get(id) as AccountRow | undefined;
  return r ? toAccount(r) : null;
}

export interface UpsertAccount {
  platform: PlatformId;
  externalId: string;
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  accessToken: string | null;
  refreshToken?: string | null;
  expiresAt?: number | null;
  refreshExpiresAt?: number | null;
  scopes: string[];
  meta?: Record<string, unknown>;
  settings?: AccountSettings;
  isDemo?: boolean;
}

/** Inserts an account, or updates tokens and profile when it is reconnected. */
export function upsertAccount(a: UpsertAccount): string {
  const existing = db()
    .prepare("SELECT id, settings FROM accounts WHERE platform = ? AND external_id = ?")
    .get(a.platform, a.externalId) as { id: string; settings: string } | undefined;
  const t = now();
  const params = {
    platform: a.platform,
    external_id: a.externalId,
    name: a.name,
    username: a.username ?? null,
    avatar_url: a.avatarUrl ?? null,
    access_token_enc: encryptNullable(a.accessToken),
    refresh_token_enc: encryptNullable(a.refreshToken ?? null),
    expires_at: a.expiresAt ?? null,
    refresh_expires_at: a.refreshExpiresAt ?? null,
    scopes: a.scopes.join(" "),
    meta: JSON.stringify(a.meta ?? {}),
    is_demo: a.isDemo ? 1 : 0,
    t,
  };
  if (existing) {
    const settings = { ...(a.settings ?? {}), ...JSON.parse(existing.settings) };
    db()
      .prepare(
        `UPDATE accounts SET name=@name, username=@username, avatar_url=@avatar_url,
          access_token_enc=@access_token_enc,
          refresh_token_enc=COALESCE(@refresh_token_enc, refresh_token_enc),
          expires_at=@expires_at, refresh_expires_at=COALESCE(@refresh_expires_at, refresh_expires_at),
          scopes=@scopes, meta=@meta, settings=@settings, is_demo=@is_demo,
          status='connected', last_error=NULL, last_error_at=NULL, updated_at=@t
         WHERE id=@id`,
      )
      .run({ ...params, settings: JSON.stringify(settings), id: existing.id });
    return existing.id;
  }
  const id = randomId(12);
  db()
    .prepare(
      `INSERT INTO accounts (id, platform, external_id, name, username, avatar_url, access_token_enc,
        refresh_token_enc, expires_at, refresh_expires_at, scopes, status, settings, meta, is_demo, created_at, updated_at)
       VALUES (@id, @platform, @external_id, @name, @username, @avatar_url, @access_token_enc,
        @refresh_token_enc, @expires_at, @refresh_expires_at, @scopes, 'connected', @settings, @meta, @is_demo, @t, @t)`,
    )
    .run({ ...params, id, settings: JSON.stringify(a.settings ?? {}) });
  return id;
}

export function updateAccountTokens(
  id: string,
  t: { accessToken: string; refreshToken?: string | null; expiresAt?: number | null; refreshExpiresAt?: number | null },
) {
  db()
    .prepare(
      `UPDATE accounts SET access_token_enc=?, refresh_token_enc=COALESCE(?, refresh_token_enc), expires_at=?,
        refresh_expires_at=COALESCE(?, refresh_expires_at), status='connected', last_error=NULL, last_error_at=NULL, updated_at=?
       WHERE id=?`,
    )
    .run(encryptNullable(t.accessToken), encryptNullable(t.refreshToken), t.expiresAt ?? null, t.refreshExpiresAt ?? null, now(), id);
}

export function updateAccountMeta(id: string, meta: Record<string, unknown>) {
  db().prepare("UPDATE accounts SET meta=?, updated_at=? WHERE id=?").run(JSON.stringify(meta), now(), id);
}

export function setAccountError(id: string, error: string, status: AccountStatus = "error") {
  db()
    .prepare("UPDATE accounts SET status=?, last_error=?, last_error_at=?, updated_at=? WHERE id=?")
    .run(status, error.slice(0, 2000), now(), now(), id);
}

export function updateAccountSettings(id: string, settings: AccountSettings) {
  db().prepare("UPDATE accounts SET settings=?, updated_at=? WHERE id=?").run(JSON.stringify(settings), now(), id);
}

export function deleteAccount(id: string) {
  db().prepare("DELETE FROM accounts WHERE id=?").run(id);
}

// ───────────────────────── Media ─────────────────────────

export interface MediaRow {
  id: string;
  filename: string;
  mime: string;
  size: number;
  path: string;
  created_at: number;
}

export function insertMedia(m: Omit<MediaRow, "created_at">) {
  db()
    .prepare("INSERT INTO media (id, filename, mime, size, path, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(m.id, m.filename, m.mime, m.size, m.path, now());
}

export function getMedia(id: string): MediaRow | null {
  return (db().prepare("SELECT * FROM media WHERE id=?").get(id) as MediaRow | undefined) ?? null;
}

export function getMediaMany(ids: string[]): MediaRow[] {
  const rows = ids.map(getMedia).filter((m): m is MediaRow => !!m);
  return rows;
}

export function mediaDTO(m: MediaRow): MediaDTO {
  return { id: m.id, filename: m.filename, mime: m.mime, size: m.size, url: `/api/media/${m.id}` };
}

// ───────────────────────── Posts ─────────────────────────

interface PostRow {
  id: string;
  caption: string;
  hashtags: string;
  link: string;
  media_ids: string;
  options: string;
  status: PostStatus;
  scheduled_at: number | null;
  published_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface TargetRow {
  id: string;
  post_id: string;
  account_id: string | null;
  platform: PlatformId;
  account_name: string;
  caption_override: string | null;
  status: TargetStatus;
  external_id: string | null;
  external_url: string | null;
  error: string | null;
  attempts: number;
  started_at: number | null;
  published_at: number | null;
  updated_at: number;
}

export interface Post {
  id: string;
  caption: string;
  hashtags: string[];
  link: string;
  mediaIds: string[];
  options: PostOptions;
  status: PostStatus;
  scheduledAt: number | null;
  publishedAt: number | null;
  targets: TargetRow[];
}

function toPost(r: PostRow): Post {
  return {
    id: r.id,
    caption: r.caption,
    hashtags: JSON.parse(r.hashtags),
    link: r.link,
    mediaIds: JSON.parse(r.media_ids),
    options: JSON.parse(r.options),
    status: r.status,
    scheduledAt: r.scheduled_at,
    publishedAt: r.published_at,
    targets: getTargets(r.id),
  };
}

function targetDTO(t: TargetRow): TargetDTO {
  return {
    id: t.id,
    accountId: t.account_id,
    platform: t.platform,
    accountName: t.account_name,
    captionOverride: t.caption_override,
    status: t.status,
    externalUrl: t.external_url,
    error: t.error,
    attempts: t.attempts,
    publishedAt: t.published_at,
  };
}

function postDTO(r: PostRow): PostDTO {
  const mediaIds = JSON.parse(r.media_ids) as string[];
  return {
    id: r.id,
    caption: r.caption,
    hashtags: JSON.parse(r.hashtags),
    link: r.link,
    media: getMediaMany(mediaIds).map(mediaDTO),
    options: JSON.parse(r.options),
    status: r.status,
    scheduledAt: r.scheduled_at,
    publishedAt: r.published_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    targets: getTargets(r.id).map(targetDTO),
  };
}

export function getTargets(postId: string): TargetRow[] {
  return db().prepare("SELECT * FROM post_targets WHERE post_id=? ORDER BY rowid").all(postId) as TargetRow[];
}

export function getPost(id: string): Post | null {
  const r = db().prepare("SELECT * FROM posts WHERE id=?").get(id) as PostRow | undefined;
  return r ? toPost(r) : null;
}

export function getPostDTO(id: string): PostDTO | null {
  const r = db().prepare("SELECT * FROM posts WHERE id=?").get(id) as PostRow | undefined;
  return r ? postDTO(r) : null;
}

export function listPostDTOs(opts: { from?: number; to?: number; limit?: number } = {}): PostDTO[] {
  const where: string[] = [];
  const params: number[] = [];
  if (opts.from !== undefined && opts.to !== undefined) {
    where.push("COALESCE(scheduled_at, published_at, created_at) BETWEEN ? AND ?");
    params.push(opts.from, opts.to);
  }
  const sql = `SELECT * FROM posts ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY COALESCE(scheduled_at, published_at, created_at) DESC LIMIT ${Math.min(opts.limit ?? 500, 2000)}`;
  return (db().prepare(sql).all(...params) as PostRow[]).map(postDTO);
}

export function createPost(input: PostInput, accounts: Account[]): string {
  const id = randomId(12);
  const t = now();
  const status: PostStatus = input.scheduledAt ? "scheduled" : "processing";
  const tx = db().transaction(() => {
    db()
      .prepare(
        `INSERT INTO posts (id, caption, hashtags, link, media_ids, options, status, scheduled_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.caption,
        JSON.stringify(input.hashtags),
        input.link,
        JSON.stringify(input.mediaIds),
        JSON.stringify(input.options ?? {}),
        status,
        input.scheduledAt,
        t,
        t,
      );
    insertTargets(id, input, accounts);
  });
  tx();
  return id;
}

function insertTargets(postId: string, input: PostInput, accounts: Account[]) {
  const stmt = db().prepare(
    `INSERT INTO post_targets (id, post_id, account_id, platform, account_name, caption_override, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
  );
  for (const target of input.targets) {
    const acc = accounts.find((a) => a.id === target.accountId);
    if (!acc) continue;
    stmt.run(randomId(12), postId, acc.id, acc.platform, acc.username || acc.name, target.captionOverride, now());
  }
}

/** Replaces a scheduled post's content and targets. Only valid while nothing has been published. */
export function updateScheduledPost(id: string, input: PostInput, accounts: Account[]) {
  const tx = db().transaction(() => {
    db()
      .prepare(
        `UPDATE posts SET caption=?, hashtags=?, link=?, media_ids=?, options=?, scheduled_at=?, status=?, updated_at=?
         WHERE id=?`,
      )
      .run(
        input.caption,
        JSON.stringify(input.hashtags),
        input.link,
        JSON.stringify(input.mediaIds),
        JSON.stringify(input.options ?? {}),
        input.scheduledAt,
        input.scheduledAt ? "scheduled" : "processing",
        now(),
        id,
      );
    db().prepare("DELETE FROM post_targets WHERE post_id=?").run(id);
    insertTargets(id, input, accounts);
  });
  tx();
}

export function reschedulePost(id: string, scheduledAt: number) {
  db().prepare("UPDATE posts SET scheduled_at=?, updated_at=? WHERE id=? AND status='scheduled'").run(scheduledAt, now(), id);
}

export function deletePost(id: string) {
  db().prepare("DELETE FROM posts WHERE id=?").run(id);
}

/** Atomically moves a post from `from` to `processing`. Returns false if another worker got it. */
export function claimPost(id: string, from: PostStatus[]): boolean {
  const placeholders = from.map(() => "?").join(",");
  const r = db()
    .prepare(`UPDATE posts SET status='processing', updated_at=? WHERE id=? AND status IN (${placeholders})`)
    .run(now(), id, ...from);
  return r.changes === 1;
}

export function dueScheduledPostIds(at: number): string[] {
  return (
    db().prepare("SELECT id FROM posts WHERE status='scheduled' AND scheduled_at <= ? ORDER BY scheduled_at").all(at) as {
      id: string;
    }[]
  ).map((r) => r.id);
}

export function markTargetProcessing(id: string) {
  db()
    .prepare("UPDATE post_targets SET status='processing', error=NULL, attempts=attempts+1, started_at=?, updated_at=? WHERE id=?")
    .run(now(), now(), id);
}

export function markTargetPublished(id: string, externalId: string | null, externalUrl: string | null) {
  db()
    .prepare(
      "UPDATE post_targets SET status='published', external_id=?, external_url=?, error=NULL, published_at=?, updated_at=? WHERE id=?",
    )
    .run(externalId, externalUrl, now(), now(), id);
}

export function markTargetFailed(id: string, error: string) {
  db().prepare("UPDATE post_targets SET status='failed', error=?, updated_at=? WHERE id=?").run(error.slice(0, 2000), now(), id);
}

/** Derives a post's overall status from its targets and stores it. */
export function recomputePostStatus(id: string): PostStatus {
  const targets = getTargets(id);
  const post = db().prepare("SELECT status FROM posts WHERE id=?").get(id) as { status: PostStatus } | undefined;
  if (!post) return "failed";
  let status: PostStatus;
  const count = (s: TargetStatus) => targets.filter((t) => t.status === s).length;
  if (targets.length === 0) status = "failed";
  else if (count("processing") > 0 || (count("pending") > 0 && post.status === "processing")) status = "processing";
  else if (count("pending") === targets.length) status = post.status === "scheduled" ? "scheduled" : "processing";
  else if (count("published") === targets.length) status = "published";
  else if (count("published") > 0) status = "partial";
  else status = "failed";
  const publishedAt = targets.some((t) => t.published_at)
    ? Math.max(...targets.map((t) => t.published_at ?? 0))
    : null;
  db().prepare("UPDATE posts SET status=?, published_at=?, updated_at=? WHERE id=?").run(status, publishedAt, now(), id);
  return status;
}

/** After a crash or restart, targets stuck in "processing" are marked failed so they can be retried. */
export function recoverInterruptedTargets(olderThanMs = 15 * 60 * 1000) {
  // Targets mid-publish, plus targets still waiting inside a post that was already being published.
  const stuck = db()
    .prepare(
      `SELECT t.id, t.post_id FROM post_targets t JOIN posts p ON p.id = t.post_id
       WHERE (t.status='processing' AND t.started_at < ?)
          OR (t.status='pending' AND p.status='processing' AND p.updated_at < ?)`,
    )
    .all(now() - olderThanMs, now() - olderThanMs) as { id: string; post_id: string }[];
  for (const t of stuck) markTargetFailed(t.id, "Publishing was interrupted (server restart or timeout). Retry to try again.");
  for (const postId of new Set(stuck.map((t) => t.post_id))) recomputePostStatus(postId);
  return stuck.length;
}

// ───────────────────────── OAuth state ─────────────────────────

export function saveOAuthState(state: string, platform: PlatformId, verifier: string, reconnectAccountId: string | null) {
  db().prepare("DELETE FROM oauth_states WHERE created_at < ?").run(now() - 15 * 60 * 1000);
  db()
    .prepare("INSERT INTO oauth_states (state, platform, code_verifier, reconnect_account_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(state, platform, verifier, reconnectAccountId, now());
}

export function consumeOAuthState(state: string, platform: PlatformId) {
  const row = db().prepare("SELECT * FROM oauth_states WHERE state=? AND platform=?").get(state, platform) as
    | { code_verifier: string; reconnect_account_id: string | null; created_at: number }
    | undefined;
  db().prepare("DELETE FROM oauth_states WHERE state=?").run(state);
  if (!row || row.created_at < now() - 15 * 60 * 1000) return null;
  return { verifier: row.code_verifier, reconnectAccountId: row.reconnect_account_id };
}
