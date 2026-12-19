import "server-only";
import { cred } from "../env";
import { isImage, isVideo, readMediaRange, signedMediaUrl } from "../media";
import { api, expiresIn, poll, PlatformError, request } from "./http";
import type { PlatformProvider } from "./types";

// TikTok Login Kit + Content Posting API (Direct Post).
// Docs: https://developers.tiktok.com/doc/content-posting-api-reference-direct-post

const API = "https://open.tiktokapis.com/v2";
const key = () => cred("TIKTOK_CLIENT_KEY");
const secret = () => cred("TIKTOK_CLIENT_SECRET");

const MB = 1024 * 1024;

/** TikTok chunk rules: 5–64 MB chunks; files under 64 MB go in one chunk; the last chunk absorbs the remainder. */
export function tiktokChunks(size: number) {
  if (size <= 64 * MB) return { chunkSize: size, count: 1 };
  const chunkSize = 10 * MB;
  return { chunkSize, count: Math.floor(size / chunkSize) };
}

function check(res: any) {
  if (res?.error?.code && res.error.code !== "ok") {
    throw new PlatformError(`${res.error.message || res.error.code}`, undefined, res.error.code === "access_token_invalid");
  }
  return res;
}

async function creatorInfo(token: string) {
  const r = check(await api(`${API}/post/publish/creator_info/query/`, { method: "POST", token, json: {} }));
  return r.data as { privacy_level_options: string[]; creator_username: string; max_video_post_duration_sec: number };
}

function pickPrivacy(preferred: string | undefined, options: string[]) {
  if (preferred && options.includes(preferred)) return preferred;
  if (options.includes("PUBLIC_TO_EVERYONE")) return "PUBLIC_TO_EVERYONE";
  return options[0] ?? "SELF_ONLY";
}

export const tiktok: PlatformProvider = {
  id: "tiktok",
  scopes: ["user.info.basic", "video.publish"],
  usesPkce: false,
  isConfigured: () => !!(key() && secret()),

  authUrl({ state, redirectUri }) {
    const u = new URL("https://www.tiktok.com/v2/auth/authorize/");
    u.searchParams.set("client_key", key());
    u.searchParams.set("scope", this.scopes.join(","));
    u.searchParams.set("response_type", "code");
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("state", state);
    return u.toString();
  },

  async connect({ code, redirectUri }) {
    const t = await api(`${API}/oauth/token/`, {
      method: "POST",
      form: { client_key: key(), client_secret: secret(), code, grant_type: "authorization_code", redirect_uri: redirectUri },
    });
    if (t.error) throw new PlatformError(t.error_description || t.error);
    const me = check(
      await api(`${API}/user/info/?fields=open_id,avatar_url,display_name,username`, { token: t.access_token }),
    ).data.user;
    let privacyLevels: string[] = [];
    try {
      privacyLevels = (await creatorInfo(t.access_token)).privacy_level_options;
    } catch {
      /* not fatal at connect time */
    }
    return [
      {
        externalId: t.open_id,
        name: me.display_name || me.username,
        username: me.username ?? null,
        avatarUrl: me.avatar_url ?? null,
        accessToken: t.access_token,
        refreshToken: t.refresh_token,
        expiresAt: expiresIn(t.expires_in),
        refreshExpiresAt: expiresIn(t.refresh_expires_in),
        scopes: String(t.scope).split(","),
        meta: { privacyLevels },
      },
    ];
  },

  async refresh(account) {
    const t = await api(`${API}/oauth/token/`, {
      method: "POST",
      form: { client_key: key(), client_secret: secret(), grant_type: "refresh_token", refresh_token: account.refreshToken! },
    });
    if (t.error) throw new PlatformError(t.error_description || t.error, 401, true);
    return {
      accessToken: t.access_token,
      refreshToken: t.refresh_token,
      expiresAt: expiresIn(t.expires_in),
      refreshExpiresAt: expiresIn(t.refresh_expires_in),
    };
  },

  async sync(account) {
    const info = await creatorInfo(account.accessToken!);
    return { ...account.meta, privacyLevels: info.privacy_level_options };
  },

  async publish({ account, text, media }) {
    const token = account.accessToken!;
    const info = await creatorInfo(token);
    const privacy = pickPrivacy(account.settings.privacy, info.privacy_level_options);
    let publishId: string;

    const video = media.find(isVideo);
    if (video) {
      const { chunkSize, count } = tiktokChunks(video.size);
      const init = check(
        await api(`${API}/post/publish/video/init/`, {
          method: "POST",
          token,
          json: {
            post_info: { title: text, privacy_level: privacy, disable_comment: false, disable_duet: false, disable_stitch: false },
            source_info: { source: "FILE_UPLOAD", video_size: video.size, chunk_size: chunkSize, total_chunk_count: count },
          },
        }),
      );
      publishId = init.data.publish_id;
      for (let i = 0; i < count; i++) {
        const start = i * chunkSize;
        const end = i === count - 1 ? video.size - 1 : start + chunkSize - 1;
        const chunk = await readMediaRange(video, start, end);
        const res = await request(init.data.upload_url, {
          method: "PUT",
          headers: {
            "Content-Type": video.mime === "video/quicktime" ? "video/quicktime" : video.mime,
            "Content-Range": `bytes ${start}-${end}/${video.size}`,
          },
          body: new Uint8Array(chunk),
          timeoutMs: 10 * 60_000,
        });
        if (!res.ok && res.status !== 206) throw new PlatformError(`TikTok upload failed (${res.status})`);
      }
    } else {
      const images = media.filter(isImage);
      const init = check(
        await api(`${API}/post/publish/content/init/`, {
          method: "POST",
          token,
          json: {
            post_info: { title: text.slice(0, 90), description: text, privacy_level: privacy, disable_comment: false },
            source_info: { source: "PULL_FROM_URL", photo_cover_index: 0, photo_images: images.map((m) => signedMediaUrl(m)) },
            post_mode: "DIRECT_POST",
            media_type: "PHOTO",
          },
        }),
      );
      publishId = init.data.publish_id;
    }

    const status = await poll(
      async () => {
        const s = check(
          await api(`${API}/post/publish/status/fetch/`, { method: "POST", token, json: { publish_id: publishId } }),
        ).data;
        if (s.status === "PUBLISH_COMPLETE") return s;
        if (s.status === "FAILED") throw new PlatformError(`TikTok rejected the post: ${s.fail_reason || "unknown reason"}`);
        return null;
      },
      { intervalMs: 5000, timeoutMs: 20 * 60_000, what: "TikTok to publish" },
    );
    const postId = status.publicaly_available_post_id?.[0] ?? null;
    const handle = account.username;
    return {
      externalId: postId ? String(postId) : publishId,
      url: postId && handle ? `https://www.tiktok.com/@${handle}/video/${postId}` : null,
    };
  },
};
