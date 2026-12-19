import "server-only";
import { cred, env } from "../env";
import { readMedia, isImage, isVideo } from "../media";
import type { MediaRow } from "../repo";
import { api, PlatformError } from "./http";
import type { PlatformProvider } from "./types";

// Facebook Pages via Facebook Login + Graph API.
// Docs: https://developers.facebook.com/docs/pages-api/posts

const graph = () => `https://graph.facebook.com/${env.metaGraphVersion}`;
const graphVideo = () => `https://graph-video.facebook.com/${env.metaGraphVersion}`;
const id = () => cred("FACEBOOK_CLIENT_ID");
const secret = () => cred("FACEBOOK_CLIENT_SECRET");

function fileForm(fields: Record<string, string>, m: MediaRow, buf: Buffer) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append("source", new Blob([new Uint8Array(buf)], { type: m.mime }), m.filename);
  return form;
}

export const facebook: PlatformProvider = {
  id: "facebook",
  scopes: ["pages_show_list", "pages_manage_posts", "pages_read_engagement", "business_management"],
  usesPkce: false,
  isConfigured: () => !!(id() && secret()),

  authUrl({ state, redirectUri }) {
    const u = new URL(`https://www.facebook.com/${env.metaGraphVersion}/dialog/oauth`);
    u.searchParams.set("client_id", id());
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("state", state);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", this.scopes.join(","));
    return u.toString();
  },

  async connect({ code, redirectUri }) {
    const short = await api(
      `${graph()}/oauth/access_token?` +
        new URLSearchParams({ client_id: id(), client_secret: secret(), redirect_uri: redirectUri, code }),
    );
    // Exchange for a long-lived user token so that Page tokens derived from it don't expire.
    const long = await api(
      `${graph()}/oauth/access_token?` +
        new URLSearchParams({
          grant_type: "fb_exchange_token",
          client_id: id(),
          client_secret: secret(),
          fb_exchange_token: short.access_token,
        }),
    );
    const perms = await api(`${graph()}/me/permissions`, { token: long.access_token });
    const granted: string[] = (perms.data ?? []).filter((p: any) => p.status === "granted").map((p: any) => p.permission);
    const pages = await api(`${graph()}/me/accounts?fields=id,name,access_token,picture{url},username&limit=100`, {
      token: long.access_token,
    });
    if (!pages.data?.length) throw new PlatformError("No Facebook Pages were shared with Relay. Reconnect and select at least one Page.");
    return pages.data.map((p: any) => ({
      externalId: p.id,
      name: p.name,
      username: p.username ?? null,
      avatarUrl: p.picture?.data?.url ?? null,
      accessToken: p.access_token,
      expiresAt: null, // Page tokens from a long-lived user token do not expire.
      scopes: granted,
    }));
  },

  async publish({ account, text, media }) {
    const token = account.accessToken!;
    const page = account.externalId;
    const videos = media.filter(isVideo);
    const images = media.filter(isImage);

    if (videos.length) {
      const v = videos[0];
      const res = await api(`${graphVideo()}/${page}/videos`, {
        method: "POST",
        token,
        body: fileForm({ description: text }, v, await readMedia(v)),
        timeoutMs: 30 * 60_000,
      });
      return { externalId: res.id, url: `https://www.facebook.com/${page}/videos/${res.id}` };
    }

    if (images.length === 1) {
      const img = images[0];
      const res = await api(`${graph()}/${page}/photos`, {
        method: "POST",
        token,
        body: fileForm({ message: text }, img, await readMedia(img)),
      });
      const postId = res.post_id ?? res.id;
      return { externalId: postId, url: `https://www.facebook.com/${postId}` };
    }

    if (images.length > 1) {
      // Upload each photo unpublished, then attach them all to one feed post.
      const ids: string[] = [];
      for (const img of images) {
        const r = await api(`${graph()}/${page}/photos`, {
          method: "POST",
          token,
          body: fileForm({ published: "false" }, img, await readMedia(img)),
        });
        ids.push(r.id);
      }
      const res = await api(`${graph()}/${page}/feed`, {
        method: "POST",
        token,
        json: { message: text, attached_media: ids.map((media_fbid) => ({ media_fbid })) },
      });
      return { externalId: res.id, url: `https://www.facebook.com/${res.id}` };
    }

    const res = await api(`${graph()}/${page}/feed`, { method: "POST", token, json: { message: text } });
    return { externalId: res.id, url: `https://www.facebook.com/${res.id}` };
  },
};
