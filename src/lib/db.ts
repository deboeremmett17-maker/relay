import "server-only";
import Database from "better-sqlite3";
import path from "node:path";
import { DATA_DIR, ensureDataDirs } from "./env";

declare global {
  // eslint-disable-next-line no-var
  var __relayDb: Database.Database | undefined;
}

function open() {
  ensureDataDirs();
  const db = new Database(path.join(DATA_DIR, "relay.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  migrate(db);
  return db;
}

function migrate(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      external_id TEXT NOT NULL,
      name TEXT NOT NULL,
      username TEXT,
      avatar_url TEXT,
      access_token_enc TEXT,
      refresh_token_enc TEXT,
      expires_at INTEGER,
      refresh_expires_at INTEGER,
      scopes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'connected',
      last_error TEXT,
      last_error_at INTEGER,
      settings TEXT NOT NULL DEFAULT '{}',
      meta TEXT NOT NULL DEFAULT '{}',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE (platform, external_id)
    );

    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      path TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      caption TEXT NOT NULL DEFAULT '',
      hashtags TEXT NOT NULL DEFAULT '[]',
      link TEXT NOT NULL DEFAULT '',
      media_ids TEXT NOT NULL DEFAULT '[]',
      options TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL,
      scheduled_at INTEGER,
      published_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS posts_status_sched ON posts (status, scheduled_at);

    CREATE TABLE IF NOT EXISTS post_targets (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
      platform TEXT NOT NULL,
      account_name TEXT NOT NULL DEFAULT '',
      caption_override TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      external_id TEXT,
      external_url TEXT,
      error TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      started_at INTEGER,
      published_at INTEGER,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS targets_post ON post_targets (post_id);

    CREATE TABLE IF NOT EXISTS oauth_states (
      state TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      code_verifier TEXT NOT NULL,
      reconnect_account_id TEXT,
      created_at INTEGER NOT NULL
    );
  `);
}

export function db(): Database.Database {
  if (!globalThis.__relayDb) globalThis.__relayDb = open();
  return globalThis.__relayDb;
}

export const now = () => Date.now();
