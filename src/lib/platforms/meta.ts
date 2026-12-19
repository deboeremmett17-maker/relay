// Client-safe platform metadata: limits, capabilities and display info.

export const PLATFORM_IDS = [
  "instagram",
  "facebook",
  "tiktok",
  "x",
  "linkedin",
  "pinterest",
  "youtube",
] as const;

export type PlatformId = (typeof PLATFORM_IDS)[number];

export interface PlatformMeta {
  id: PlatformId;
  name: string;
  color: string;
  /** Max characters for the main text field. */
  maxCaption: number;
  requiresMedia: boolean;
  supportsImage: boolean;
  supportsVideo: boolean;
  /** Max number of media items in one post. */
  maxMedia: number;
  /** Whether the link is a separate field (otherwise appended to the text). */
  separateLink: boolean;
  /** Platform has a separate title field. */
  hasTitle: boolean;
  maxTitle?: number;
  accountNoun: string;
  envVars: [string, string];
  docsUrl: string;
  notes: string[];
}

export const PLATFORMS: Record<PlatformId, PlatformMeta> = {
  instagram: {
    id: "instagram",
    name: "Instagram",
    color: "#E1306C",
    maxCaption: 2200,
    requiresMedia: true,
    supportsImage: true,
    supportsVideo: true,
    maxMedia: 10,
    separateLink: false,
    hasTitle: false,
    accountNoun: "Business or Creator account",
    envVars: ["INSTAGRAM_CLIENT_ID", "INSTAGRAM_CLIENT_SECRET"],
    docsUrl: "https://developers.facebook.com/docs/instagram-platform/content-publishing",
    notes: [
      "Instagram fetches media from your server, so APP_URL must be a public https URL.",
      "Multiple images are published as a carousel. Videos are published as Reels.",
      "Links in captions are not clickable on Instagram.",
    ],
  },
  facebook: {
    id: "facebook",
    name: "Facebook",
    color: "#1877F2",
    maxCaption: 63206,
    requiresMedia: false,
    supportsImage: true,
    supportsVideo: true,
    maxMedia: 10,
    separateLink: false,
    hasTitle: false,
    accountNoun: "Page",
    envVars: ["FACEBOOK_CLIENT_ID", "FACEBOOK_CLIENT_SECRET"],
    docsUrl: "https://developers.facebook.com/docs/pages-api/posts",
    notes: ["Publishes to Facebook Pages you manage (personal profiles are not supported by the API)."],
  },
  tiktok: {
    id: "tiktok",
    name: "TikTok",
    color: "#010101",
    maxCaption: 2200,
    requiresMedia: true,
    supportsImage: true,
    supportsVideo: true,
    maxMedia: 35,
    separateLink: false,
    hasTitle: false,
    accountNoun: "account",
    envVars: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
    docsUrl: "https://developers.tiktok.com/doc/content-posting-api-get-started",
    notes: [
      "Until TikTok audits your app, posts can only be published as private (Only me).",
      "Photo posts are pulled from a URL, so APP_URL must be a domain verified with TikTok.",
    ],
  },
  x: {
    id: "x",
    name: "X",
    color: "#000000",
    maxCaption: 280,
    requiresMedia: false,
    supportsImage: true,
    supportsVideo: true,
    maxMedia: 4,
    separateLink: false,
    hasTitle: false,
    accountNoun: "account",
    envVars: ["X_CLIENT_ID", "X_CLIENT_SECRET"],
    docsUrl: "https://docs.x.com/x-api/posts/creation-of-a-post",
    notes: ["Up to 4 images or 1 video per post. Links count as 23 characters."],
  },
  linkedin: {
    id: "linkedin",
    name: "LinkedIn",
    color: "#0A66C2",
    maxCaption: 3000,
    requiresMedia: false,
    supportsImage: true,
    supportsVideo: true,
    maxMedia: 1,
    separateLink: false,
    hasTitle: false,
    accountNoun: "profile",
    envVars: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
    docsUrl: "https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api",
    notes: [
      "Posts to your personal profile. The first media file is attached.",
      "LinkedIn does not issue refresh tokens to most apps; reconnect every 60 days.",
    ],
  },
  pinterest: {
    id: "pinterest",
    name: "Pinterest",
    color: "#E60023",
    maxCaption: 800,
    requiresMedia: true,
    supportsImage: true,
    supportsVideo: true,
    maxMedia: 1,
    separateLink: true,
    hasTitle: true,
    maxTitle: 100,
    accountNoun: "account",
    envVars: ["PINTEREST_CLIENT_ID", "PINTEREST_CLIENT_SECRET"],
    docsUrl: "https://developers.pinterest.com/docs/api/v5/pins-create/",
    notes: ["Pins go to the board chosen in Accounts. Your link becomes the Pin's destination."],
  },
  youtube: {
    id: "youtube",
    name: "YouTube",
    color: "#FF0000",
    maxCaption: 5000,
    requiresMedia: true,
    supportsImage: false,
    supportsVideo: true,
    maxMedia: 1,
    separateLink: false,
    hasTitle: true,
    maxTitle: 100,
    accountNoun: "channel",
    envVars: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET"],
    docsUrl: "https://developers.google.com/youtube/v3/guides/uploading_a_video",
    notes: [
      "Video only. Vertical videos under 3 minutes appear as Shorts.",
      "Videos uploaded by unverified Google Cloud projects are locked to private until the project passes an audit.",
    ],
  },
};

export function isPlatformId(v: string): v is PlatformId {
  return (PLATFORM_IDS as readonly string[]).includes(v);
}

export interface ComposeTextInput {
  caption: string;
  hashtags: string[];
  link: string;
}

/** Builds the final text sent to a platform from caption, link and hashtags. */
export function buildText(platform: PlatformId, input: ComposeTextInput, override?: string | null) {
  const meta = PLATFORMS[platform];
  const base = (override ?? input.caption).trim();
  const parts = [base];
  if (input.link && !meta.separateLink && !base.includes(input.link)) parts.push(input.link);
  const tags = input.hashtags
    .map((t) => t.replace(/^#/, "").trim())
    .filter(Boolean)
    .filter((t) => !new RegExp(`#${t}\\b`, "i").test(base))
    .map((t) => `#${t}`);
  if (tags.length) parts.push(tags.join(" "));
  return parts.filter(Boolean).join("\n\n");
}

/** Character count as the platform measures it (X counts every URL as 23). */
export function measureText(platform: PlatformId, text: string) {
  if (platform === "x") {
    const urlRe = /https?:\/\/\S+/g;
    const urls = text.match(urlRe) ?? [];
    const withoutUrls = text.replace(urlRe, "");
    return [...withoutUrls].length + urls.length * 23;
  }
  return [...text].length;
}

export interface MediaLike {
  mime: string;
}

export interface TitleOptions {
  title?: string;
}

/** Returns human-readable problems that would stop a post on a platform. */
export function validateForPlatform(
  platform: PlatformId,
  text: string,
  media: MediaLike[],
  opts: TitleOptions = {},
): string[] {
  const m = PLATFORMS[platform];
  const issues: string[] = [];
  const images = media.filter((x) => x.mime.startsWith("image/"));
  const videos = media.filter((x) => x.mime.startsWith("video/"));
  const len = measureText(platform, text);
  if (len > m.maxCaption) issues.push(`Text is ${len - m.maxCaption} characters over the ${m.maxCaption} limit.`);
  if (m.requiresMedia && media.length === 0) issues.push(`${m.name} requires ${m.supportsImage ? "an image or video" : "a video"}.`);
  if (!m.supportsImage && images.length > 0 && videos.length === 0) issues.push(`${m.name} only accepts video.`);
  if (videos.length > 1) issues.push(`${m.name} accepts one video per post.`);
  if (videos.length > 0 && images.length > 0 && !["linkedin", "pinterest", "youtube"].includes(platform))
    issues.push(`${m.name} can't mix images and video in one post.`);
  if (media.length > m.maxMedia && !["linkedin", "pinterest", "youtube"].includes(platform))
    issues.push(`${m.name} allows up to ${m.maxMedia} media files.`);
  if (platform === "youtube" && !text.trim() && !opts.title?.trim()) issues.push("Add a caption or title for YouTube.");
  if (m.maxTitle && opts.title && opts.title.length > m.maxTitle) issues.push(`Title is over ${m.maxTitle} characters.`);
  return issues;
}
