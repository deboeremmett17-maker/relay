import "server-only";
import { cred } from "../env";
import { isVideo, readMediaRange } from "../media";
import type { MediaRow } from "../repo";
import { api, basicAuth, expiresIn, poll, PlatformError } from "./http";
import type { PlatformProvider } from "./types";

// X API v2: OAuth 2.0 Authorization Code with PKCE, v2 media upload, POST /2/tweets.
// Docs: https://docs.x.com/x-api/media/quickstart/media-upload-chunked

const API = "https://api.x.com/2";
const id = () => cred("X_CLIENT_ID");
const secret = () => cred("X_CLIENT_SECRET");
const CHUNK = 4 * 1024 * 1024;

async function token(form: Record<string, string>) {
  const t = await api(`${API}/oauth2/token`, {
    method: "POST",
    headers: { Authorization: basicAuth(id(), secret()) },
    form,
  });
  return {
    accessToken: t.access_token as string,
    refreshToken: (t.refresh_token as string) ?? null,
    expiresAt: expiresIn(t.expires_in),
    scopes: String(t.scope ?? "").split(" "),
  };
}

async function uploadMedia(m: MediaRow, accessToken: string): Promise<string> {
  const category = isVideo(m) ? "tweet_video" : m.mime === "image/gif" ? "tweet_gif" : "tweet_image";
  const init = await api(`${API}/media/upload/initialize`, {
    method: "POST",
    token: accessToken,
    json: { media_type: m.mime, total_bytes: m.size, media_category: category },
  });
  const mediaId: string = init.data.id;

  for (let i = 0, start = 0; start < m.size; i++, start += CHUNK) {
    const chunk = await readMediaRange(m, start, Math.min(start + CHUNK, m.size) - 1);
    const form = new FormData();
    form.append("segment_index", String(i));
    form.append("media", new Blob([new Uint8Array(chunk)], { type: "application/octet-stream" }));
    await api(`${API}/media/upload/${mediaId}/append`, { method: "POST", token: accessToken, body: form, timeoutMs: 5 * 60_000 });
  }

  const fin = await api(`${API}/media/upload/${mediaId}/finalize`, { method: "POST", token: accessToken });
  let info = fin.data?.processing_info;
  if (info) {
    await poll(
      async () => {
        if (info.state === "succeeded") return true;
        if (info.state === "failed") throw new PlatformError(`X could not process the media: ${info.error?.message ?? "unknown error"}`);
        await new Promise((r) => setTimeout(r, (info.check_after_secs ?? 2) * 1000));
        const s = await api(`${API}/media/upload?command=STATUS&media_id=${mediaId}`, { token: accessToken });
        info = s.data?.processing_info ?? { state: "succeeded" };
        return null;
      },
      { intervalMs: 0, timeoutMs: 10 * 60_000, what: "X to process the media" },
    );
  }
  return mediaId;
}

export const x: PlatformProvider = {
  id: "x",
  scopes: ["tweet.read", "tweet.write", "users.read", "media.write", "offline.access"],
  usesPkce: true,
  isConfigured: () => !!(id() && secret()),

  authUrl({ state, codeChallenge, redirectUri }) {
    const u = new URL("https://x.com/i/oauth2/authorize");
    u.searchParams.set("response_type", "code");
    u.searchParams.set("client_id", id());
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("scope", this.scopes.join(" "));
    u.searchParams.set("state", state);
    u.searchParams.set("code_challenge", codeChallenge);
    u.searchParams.set("code_challenge_method", "S256");
    return u.toString();
  },

  async connect({ code, codeVerifier, redirectUri }) {
    const t = await token({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: codeVerifier });
    const me = (await api(`${API}/users/me?user.fields=profile_image_url`, { token: t.accessToken })).data;
    return [
      {
        ...t,
        externalId: me.id,
        name: me.name,
        username: me.username,
        avatarUrl: me.profile_image_url ?? null,
      },
    ];
  },

  async refresh(account) {
    return token({ grant_type: "refresh_token", refresh_token: account.refreshToken! });
  },

  async publish({ account, text, media }) {
    const accessToken = account.accessToken!;
    const mediaIds: string[] = [];
    for (const m of media.slice(0, 4)) mediaIds.push(await uploadMedia(m, accessToken));
    const body: Record<string, unknown> = { text };
    if (mediaIds.length) body.media = { media_ids: mediaIds };
    const res = await api(`${API}/tweets`, { method: "POST", token: accessToken, json: body });
    const tweetId = res.data.id;
    return { externalId: tweetId, url: `https://x.com/${account.username ?? "i"}/status/${tweetId}` };
  },
};
