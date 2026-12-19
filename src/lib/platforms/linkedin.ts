import "server-only";
import { cred, env } from "../env";
import { isImage, isVideo, readMedia, readMediaRange } from "../media";
import type { MediaRow } from "../repo";
import { api, expiresIn, poll, PlatformError, request } from "./http";
import type { PlatformProvider } from "./types";

// LinkedIn: Sign In with LinkedIn (OIDC) + Share on LinkedIn, Posts/Images/Videos APIs.
// Docs: https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api

const id = () => cred("LINKEDIN_CLIENT_ID");
const secret = () => cred("LINKEDIN_CLIENT_SECRET");
const headers = () => ({ "LinkedIn-Version": env.linkedinVersion, "X-Restli-Protocol-Version": "2.0.0" });

/**
 * LinkedIn's "little text" format reserves several characters. Escape them,
 * but keep #hashtags working by emitting LinkedIn's hashtag template.
 */
export function toLittleText(text: string) {
  const escaped = text.replace(/[\\|{}@[\]()<>#*_~]/g, (c) => `\\${c}`);
  return escaped.replace(/\\#([\p{L}\p{N}_]+)/gu, (_m, tag) => `{hashtag|\\#|${tag}}`);
}

async function uploadImage(m: MediaRow, token: string, owner: string) {
  const init = await api("https://api.linkedin.com/rest/images?action=initializeUpload", {
    method: "POST",
    token,
    headers: headers(),
    json: { initializeUploadRequest: { owner } },
  });
  const res = await request(init.value.uploadUrl, {
    method: "PUT",
    token,
    body: new Uint8Array(await readMedia(m)),
    headers: { "Content-Type": m.mime },
  });
  if (!res.ok) throw new PlatformError(`LinkedIn image upload failed (${res.status})`);
  return init.value.image as string;
}

async function uploadVideo(m: MediaRow, token: string, owner: string) {
  const init = await api("https://api.linkedin.com/rest/videos?action=initializeUpload", {
    method: "POST",
    token,
    headers: headers(),
    json: { initializeUploadRequest: { owner, fileSizeBytes: m.size, uploadCaptions: false, uploadThumbnail: false } },
  });
  const { video, uploadToken, uploadInstructions } = init.value;
  const etags: string[] = [];
  for (const part of uploadInstructions as { uploadUrl: string; firstByte: number; lastByte: number }[]) {
    const chunk = await readMediaRange(m, part.firstByte, part.lastByte);
    const res = await request(part.uploadUrl, {
      method: "PUT",
      body: new Uint8Array(chunk),
      headers: { "Content-Type": "application/octet-stream" },
      timeoutMs: 10 * 60_000,
    });
    if (!res.ok) throw new PlatformError(`LinkedIn video upload failed (${res.status})`);
    etags.push(res.headers.get("etag") ?? "");
  }
  await api("https://api.linkedin.com/rest/videos?action=finalizeUpload", {
    method: "POST",
    token,
    headers: headers(),
    json: { finalizeUploadRequest: { video, uploadToken: uploadToken ?? "", uploadedPartIds: etags } },
  });
  await poll(
    async () => {
      const s = await api(`https://api.linkedin.com/rest/videos/${encodeURIComponent(video)}`, { token, headers: headers() });
      if (s.status === "AVAILABLE") return true;
      if (s.status === "PROCESSING_FAILED") throw new PlatformError("LinkedIn could not process the video.");
      return null;
    },
    { intervalMs: 5000, timeoutMs: 20 * 60_000, what: "LinkedIn to process the video" },
  );
  return video as string;
}

export const linkedin: PlatformProvider = {
  id: "linkedin",
  scopes: ["openid", "profile", "w_member_social"],
  usesPkce: false,
  isConfigured: () => !!(id() && secret()),

  authUrl({ state, redirectUri }) {
    const u = new URL("https://www.linkedin.com/oauth/v2/authorization");
    u.searchParams.set("response_type", "code");
    u.searchParams.set("client_id", id());
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("state", state);
    u.searchParams.set("scope", this.scopes.join(" "));
    return u.toString();
  },

  async connect({ code, redirectUri }) {
    const t = await api("https://www.linkedin.com/oauth/v2/accessToken", {
      method: "POST",
      form: { grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: id(), client_secret: secret() },
    });
    const me = await api("https://api.linkedin.com/v2/userinfo", { token: t.access_token });
    return [
      {
        externalId: me.sub,
        name: me.name,
        username: me.email ?? null,
        avatarUrl: me.picture ?? null,
        accessToken: t.access_token,
        refreshToken: t.refresh_token ?? null,
        expiresAt: expiresIn(t.expires_in),
        refreshExpiresAt: expiresIn(t.refresh_token_expires_in),
        scopes: String(t.scope ?? "").split(/[ ,]/),
      },
    ];
  },

  // Refresh tokens are only issued to approved Marketing partners; when absent the user reconnects.
  async refresh(account) {
    if (!account.refreshToken) throw new PlatformError("LinkedIn did not issue a refresh token. Reconnect the account.", 401, true);
    const t = await api("https://www.linkedin.com/oauth/v2/accessToken", {
      method: "POST",
      form: { grant_type: "refresh_token", refresh_token: account.refreshToken, client_id: id(), client_secret: secret() },
    });
    return {
      accessToken: t.access_token,
      refreshToken: t.refresh_token,
      expiresAt: expiresIn(t.expires_in),
      refreshExpiresAt: expiresIn(t.refresh_token_expires_in),
    };
  },

  async publish({ account, text, media }) {
    const token = account.accessToken!;
    const author = `urn:li:person:${account.externalId}`;
    const body: Record<string, unknown> = {
      author,
      commentary: toLittleText(text),
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    };
    const first = media.find(isVideo) ?? media.find(isImage);
    if (first) {
      const mediaUrn = isVideo(first) ? await uploadVideo(first, token, author) : await uploadImage(first, token, author);
      body.content = { media: { id: mediaUrn } };
    }
    const res = await request("https://api.linkedin.com/rest/posts", { method: "POST", token, headers: headers(), json: body });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new PlatformError(err.message || `LinkedIn rejected the post (${res.status})`, res.status, res.status === 401);
    }
    const urn = res.headers.get("x-restli-id");
    return { externalId: urn, url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : null };
  },
};
