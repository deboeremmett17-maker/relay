import "server-only";
import { cred } from "../env";
import { isImage, isVideo, readMedia } from "../media";
import { api, basicAuth, expiresIn, poll, PlatformError, request } from "./http";
import type { PlatformProvider } from "./types";

// Pinterest API v5. Docs: https://developers.pinterest.com/docs/api/v5/

const API = "https://api.pinterest.com/v5";
const id = () => cred("PINTEREST_CLIENT_ID");
const secret = () => cred("PINTEREST_CLIENT_SECRET");

async function boards(token: string) {
  const all: { id: string; name: string }[] = [];
  let bookmark: string | undefined;
  do {
    const r = await api(`${API}/boards?page_size=100${bookmark ? `&bookmark=${bookmark}` : ""}`, { token });
    all.push(...r.items.map((b: any) => ({ id: b.id, name: b.name })));
    bookmark = r.bookmark ?? undefined;
  } while (bookmark && all.length < 1000);
  return all;
}

async function tokenRequest(form: Record<string, string>) {
  const t = await api(`${API}/oauth/token`, {
    method: "POST",
    headers: { Authorization: basicAuth(id(), secret()) },
    form,
  });
  return {
    accessToken: t.access_token as string,
    refreshToken: (t.refresh_token as string) ?? null,
    expiresAt: expiresIn(t.expires_in),
    refreshExpiresAt: expiresIn(t.refresh_token_expires_in),
    scopes: String(t.scope ?? "").split(/[ ,]/),
  };
}

export const pinterest: PlatformProvider = {
  id: "pinterest",
  scopes: ["boards:read", "pins:read", "pins:write", "user_accounts:read"],
  usesPkce: false,
  isConfigured: () => !!(id() && secret()),

  authUrl({ state, redirectUri }) {
    const u = new URL("https://www.pinterest.com/oauth/");
    u.searchParams.set("client_id", id());
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", this.scopes.join(","));
    u.searchParams.set("state", state);
    return u.toString();
  },

  async connect({ code, redirectUri }) {
    const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
    const me = await api(`${API}/user_account`, { token: t.accessToken });
    const list = await boards(t.accessToken);
    return [
      {
        ...t,
        externalId: me.id ?? me.username,
        name: me.business_name || me.username,
        username: me.username,
        avatarUrl: me.profile_image ?? null,
        meta: { boards: list },
        settings: { boardId: list[0]?.id },
      },
    ];
  },

  async refresh(account) {
    return tokenRequest({ grant_type: "refresh_token", refresh_token: account.refreshToken! });
  },

  async sync(account) {
    return { ...account.meta, boards: await boards(account.accessToken!) };
  },

  async publish({ account, text, title, link, media }) {
    const token = account.accessToken!;
    const boardId = account.settings.boardId;
    if (!boardId) throw new PlatformError("Choose a Pinterest board for this account in Accounts.");
    let mediaSource: Record<string, unknown>;

    const video = media.find(isVideo);
    const image = media.find(isImage);
    if (video) {
      const reg = await api(`${API}/media`, { method: "POST", token, json: { media_type: "video" } });
      const form = new FormData();
      for (const [k, v] of Object.entries(reg.upload_parameters as Record<string, string>)) form.append(k, v);
      form.append("file", new Blob([new Uint8Array(await readMedia(video))], { type: video.mime }), video.filename);
      const up = await request(reg.upload_url, { method: "POST", body: form, timeoutMs: 30 * 60_000 });
      if (!up.ok) throw new PlatformError(`Pinterest video upload failed (${up.status})`);
      await poll(
        async () => {
          const s = await api(`${API}/media/${reg.media_id}`, { token });
          if (s.status === "succeeded") return true;
          if (s.status === "failed") throw new PlatformError("Pinterest could not process the video.");
          return null;
        },
        { intervalMs: 4000, timeoutMs: 20 * 60_000, what: "Pinterest to process the video" },
      );
      mediaSource = { source_type: "video_id", media_id: reg.media_id, cover_image_key_frame_time: 1 };
    } else if (image) {
      mediaSource = {
        source_type: "image_base64",
        content_type: image.mime === "image/png" ? "image/png" : "image/jpeg",
        data: (await readMedia(image)).toString("base64"),
      };
    } else {
      throw new PlatformError("Pinterest requires an image or video.");
    }

    const pin = await api(`${API}/pins`, {
      method: "POST",
      token,
      json: {
        board_id: boardId,
        title: (title || text.split("\n")[0]).slice(0, 100),
        description: text.slice(0, 800),
        link: link || undefined,
        media_source: mediaSource,
      },
      timeoutMs: 5 * 60_000,
    });
    return { externalId: pin.id, url: `https://www.pinterest.com/pin/${pin.id}/` };
  },
};
