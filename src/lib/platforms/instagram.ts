import "server-only";
import { cred, env } from "../env";
import { isVideo, signedMediaUrl } from "../media";
import type { MediaRow } from "../repo";
import { api, expiresIn, poll, PlatformError } from "./http";
import type { PlatformProvider } from "./types";

// Instagram API with Instagram Login (professional accounts).
// Docs: https://developers.facebook.com/docs/instagram-platform/content-publishing

const graph = () => `https://graph.instagram.com/${env.metaGraphVersion}`;
const id = () => cred("INSTAGRAM_CLIENT_ID");
const secret = () => cred("INSTAGRAM_CLIENT_SECRET");

async function waitForContainer(containerId: string, token: string) {
  await poll(
    async () => {
      const s = await api(`${graph()}/${containerId}?fields=status_code,status`, { token });
      if (s.status_code === "FINISHED") return true;
      if (s.status_code === "ERROR" || s.status_code === "EXPIRED")
        throw new PlatformError(`Instagram could not process the media: ${s.status ?? s.status_code}`);
      return null;
    },
    { intervalMs: 4000, timeoutMs: 15 * 60_000, what: "Instagram to process the media" },
  );
}

function assertPublicUrl() {
  const u = new URL(env.appUrl);
  if (u.protocol !== "https:" || ["localhost", "127.0.0.1"].includes(u.hostname))
    throw new PlatformError(
      "Instagram downloads media from Relay, so APP_URL must be a public https address (for local testing, use a tunnel such as ngrok).",
    );
}

async function createContainer(userId: string, token: string, m: MediaRow, extra: Record<string, string>) {
  const params: Record<string, string> = { ...extra };
  if (isVideo(m)) {
    params.media_type = extra.is_carousel_item ? "VIDEO" : "REELS";
    params.video_url = signedMediaUrl(m);
  } else {
    params.image_url = signedMediaUrl(m);
  }
  const res = await api(`${graph()}/${userId}/media`, { method: "POST", token, form: params });
  return res.id as string;
}

export const instagram: PlatformProvider = {
  id: "instagram",
  scopes: ["instagram_business_basic", "instagram_business_content_publish"],
  usesPkce: false,
  isConfigured: () => !!(id() && secret()),

  authUrl({ state, redirectUri }) {
    const u = new URL("https://www.instagram.com/oauth/authorize");
    u.searchParams.set("client_id", id());
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", this.scopes.join(","));
    u.searchParams.set("state", state);
    return u.toString();
  },

  async connect({ code, redirectUri }) {
    const short = await api("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      form: { client_id: id(), client_secret: secret(), grant_type: "authorization_code", redirect_uri: redirectUri, code },
    });
    const long = await api(
      "https://graph.instagram.com/access_token?" +
        new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: secret(), access_token: short.access_token }),
    );
    const me = await api(`${graph()}/me?fields=user_id,username,name,profile_picture_url`, { token: long.access_token });
    return [
      {
        externalId: String(me.user_id ?? short.user_id),
        name: me.name || me.username,
        username: me.username,
        avatarUrl: me.profile_picture_url ?? null,
        accessToken: long.access_token,
        // Long-lived tokens are refreshed with the token itself, so it doubles as the refresh credential.
        refreshToken: long.access_token,
        expiresAt: expiresIn(long.expires_in),
        scopes: String(short.permissions ?? this.scopes.join(",")).split(","),
      },
    ];
  },

  async refresh(account) {
    const r = await api(
      "https://graph.instagram.com/refresh_access_token?" +
        new URLSearchParams({ grant_type: "ig_refresh_token", access_token: account.accessToken! }),
    );
    return { accessToken: r.access_token, refreshToken: r.access_token, expiresAt: expiresIn(r.expires_in) };
  },

  async publish({ account, text, media }) {
    assertPublicUrl();
    const token = account.accessToken!;
    const userId = account.externalId;
    let creationId: string;

    if (media.length > 1) {
      const children: string[] = [];
      for (const m of media) {
        const c = await createContainer(userId, token, m, { is_carousel_item: "true" });
        if (isVideo(m)) await waitForContainer(c, token);
        children.push(c);
      }
      const res = await api(`${graph()}/${userId}/media`, {
        method: "POST",
        token,
        form: { media_type: "CAROUSEL", children: children.join(","), caption: text },
      });
      creationId = res.id;
    } else {
      creationId = await createContainer(userId, token, media[0], { caption: text });
    }
    await waitForContainer(creationId, token);

    const published = await api(`${graph()}/${userId}/media_publish`, {
      method: "POST",
      token,
      form: { creation_id: creationId },
    });
    const info = await api(`${graph()}/${published.id}?fields=permalink`, { token }).catch(() => ({}) as any);
    return { externalId: published.id, url: info.permalink ?? null };
  },
};
