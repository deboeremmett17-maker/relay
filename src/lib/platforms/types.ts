import type { Account, MediaRow } from "../repo";
import type { PlatformId } from "./meta";

export interface TokenSet {
  accessToken: string;
  refreshToken?: string | null;
  /** Epoch ms. */
  expiresAt?: number | null;
  refreshExpiresAt?: number | null;
  scopes?: string[];
}

export interface ConnectedProfile extends TokenSet {
  externalId: string;
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  scopes: string[];
  meta?: Record<string, unknown>;
  settings?: { boardId?: string; privacy?: string };
}

export interface PublishContext {
  account: Account;
  text: string;
  title?: string;
  link: string;
  media: MediaRow[];
}

export interface PublishResult {
  externalId: string | null;
  url: string | null;
}

export interface PlatformProvider {
  id: PlatformId;
  scopes: string[];
  usesPkce: boolean;
  isConfigured(): boolean;
  authUrl(p: { state: string; codeChallenge: string; redirectUri: string }): string;
  /** Exchange the code and return one or more accounts (Facebook returns one per Page). */
  connect(p: { code: string; codeVerifier: string; redirectUri: string }): Promise<ConnectedProfile[]>;
  /** Get a fresh access token. Omit if the platform has no refresh flow. */
  refresh?(account: Account): Promise<TokenSet>;
  /** Re-read account-level options such as Pinterest boards or TikTok privacy levels. */
  sync?(account: Account): Promise<Record<string, unknown>>;
  publish(ctx: PublishContext): Promise<PublishResult>;
}
