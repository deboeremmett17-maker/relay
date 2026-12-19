import "server-only";
import { cred } from "../env";
import { isVideo, readMediaRange } from "../media";
import { api, expiresIn, PlatformError, request } from "./http";
import type { PlatformProvider } from "./types";

// YouTube Data API v3 with Google OAuth. Resumable upload.
// Docs: https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol

const id = () => cred("YOUTUBE_CLIENT_ID");
const secret = () => cred("YOUTUBE_CLIENT_SECRET");

async function tokenRequest(form: Record<string, string>) {
  const t = await api("https://oauth2.googleapis.com/token", {
    method: "POST",
    form: { client_id: id(), client_secret: secret(), ...form },
  });
  return {
    accessToken: t.access_token as string,
    refreshToken: (t.refresh_token as string) ?? null,
    expiresAt: expiresIn(t.expires_in),
    scopes: String(t.scope ?? "").split(" "),
  };
}

export const youtube: PlatformProvider = {
  id: "youtube",
  scopes: ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"],
  usesPkce: true,
  isConfigured: () => !!(id() && secret()),

  authUrl({ state, codeChallenge, redirectUri }) {
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.searchParams.set("client_id", id());
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", this.scopes.join(" "));
    u.searchParams.set("access_type", "offline");
    u.searchParams.set("prompt", "consent");
    u.searchParams.set("include_granted_scopes", "true");
    u.searchParams.set("state", state);
    u.searchParams.set("code_challenge", codeChallenge);
    u.searchParams.set("code_challenge_method", "S256");
    return u.toString();
  },

  async connect({ code, codeVerifier, redirectUri }) {
    const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: codeVerifier });
    const ch = await api("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { token: t.accessToken });
    if (!ch.items?.length) throw new PlatformError("This Google account has no YouTube channel.");
    return ch.items.map((c: any) => ({
      ...t,
      externalId: c.id,
      name: c.snippet.title,
      username: c.snippet.customUrl ?? null,
      avatarUrl: c.snippet.thumbnails?.default?.url ?? null,
      settings: { privacy: "public" },
    }));
  },

  async refresh(account) {
    const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: account.refreshToken! });
    return { ...t, refreshToken: t.refreshToken ?? account.refreshToken };
  },

  async publish({ account, text, title, media }) {
    const token = account.accessToken!;
    const video = media.find(isVideo);
    if (!video) throw new PlatformError("YouTube requires a video.");
    const firstLine = text.split("\n").find((l) => l.trim()) ?? video.filename;
    const metadata = {
      snippet: {
        title: (title?.trim() || firstLine).replace(/[<>]/g, "").slice(0, 100),
        description: text.replace(/[<>]/g, "").slice(0, 5000),
        categoryId: "22",
      },
      status: { privacyStatus: account.settings.privacy || "public", selfDeclaredMadeForKids: false },
    };
    const init = await request(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        token,
        json: metadata,
        headers: { "X-Upload-Content-Length": String(video.size), "X-Upload-Content-Type": video.mime },
      },
    );
    if (!init.ok) {
      const err = await init.json().catch(() => ({}));
      throw new PlatformError(err.error?.message || `YouTube upload could not start (${init.status})`, init.status, init.status === 401);
    }
    const location = init.headers.get("location");
    if (!location) throw new PlatformError("YouTube did not return an upload URL.");

    // Upload in 8 MB pieces (a multiple of 256 KB, as the resumable protocol requires).
    const CHUNK = 32 * 256 * 1024;
    let body: any = {};
    for (let start = 0; start < video.size; start += CHUNK) {
      const end = Math.min(start + CHUNK, video.size) - 1;
      const chunk = await readMediaRange(video, start, end);
      const res = await request(location, {
        method: "PUT",
        body: new Uint8Array(chunk),
        headers: { "Content-Type": video.mime, "Content-Range": `bytes ${start}-${end}/${video.size}` },
        timeoutMs: 10 * 60_000,
        redirect: "manual", // 308 here means "resume incomplete", not a redirect
      });
      if (res.status === 308) continue; // more to send
      body = await res.json().catch(() => ({}));
      if (!res.ok) throw new PlatformError(body.error?.message || `YouTube upload failed (${res.status})`, res.status);
    }
    if (!body.id) throw new PlatformError("YouTube did not confirm the upload.");
    return { externalId: body.id, url: `https://www.youtube.com/watch?v=${body.id}` };
  },
};
