// Shapes shared by the API and the UI. Never contains tokens.
import type { PlatformId } from "./platforms/meta";

export type AccountStatus = "connected" | "expired" | "error";

export interface AccountDTO {
  id: string;
  platform: PlatformId;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  status: AccountStatus;
  scopes: string[];
  expiresAt: number | null;
  canRefresh: boolean;
  lastError: string | null;
  lastErrorAt: number | null;
  settings: AccountSettings;
  /** Choices for settings, e.g. Pinterest boards or TikTok privacy levels. */
  options: { boards?: { id: string; name: string }[]; privacyLevels?: string[] };
  isDemo: boolean;
  createdAt: number;
}

export interface AccountSettings {
  boardId?: string;
  privacy?: string;
}

export type PostStatus = "draft" | "scheduled" | "processing" | "published" | "partial" | "failed";
export type TargetStatus = "pending" | "processing" | "published" | "failed";

export interface MediaDTO {
  id: string;
  filename: string;
  mime: string;
  size: number;
  url: string;
}

export interface PostOptions {
  /** Per-platform titles (YouTube, Pinterest). */
  titles?: Partial<Record<PlatformId, string>>;
}

export interface TargetDTO {
  id: string;
  accountId: string | null;
  platform: PlatformId;
  accountName: string;
  captionOverride: string | null;
  status: TargetStatus;
  externalUrl: string | null;
  error: string | null;
  attempts: number;
  publishedAt: number | null;
}

export interface PostDTO {
  id: string;
  caption: string;
  hashtags: string[];
  link: string;
  media: MediaDTO[];
  options: PostOptions;
  status: PostStatus;
  scheduledAt: number | null;
  publishedAt: number | null;
  createdAt: number;
  updatedAt: number;
  targets: TargetDTO[];
}

export interface PostInput {
  caption: string;
  hashtags: string[];
  link: string;
  mediaIds: string[];
  options: PostOptions;
  targets: { accountId: string; captionOverride: string | null }[];
  /** null = publish now. */
  scheduledAt: number | null;
}
