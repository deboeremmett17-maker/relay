"use client";
import clsx from "clsx";
import {
  Bookmark,
  Globe2,
  Heart,
  ImageIcon,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Repeat2,
  Send,
  Share,
  ThumbsUp,
} from "lucide-react";
import { PLATFORMS, type PlatformId } from "@/lib/platforms/meta";

export interface PreviewMedia {
  url: string;
  mime: string;
}

interface Props {
  platform: PlatformId;
  name: string;
  username: string;
  avatarUrl: string | null;
  text: string;
  title?: string;
  link: string;
  media: PreviewMedia[];
}

function Avatar({ name, url, size = 36 }: { name: string; url: string | null; size?: number }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} referrerPolicy="no-referrer" />
  ) : (
    <div
      className="gradient-accent flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
}

function Media({ m, className, cover = true }: { m?: PreviewMedia; className?: string; cover?: boolean }) {
  if (!m)
    return (
      <div className={clsx("flex items-center justify-center bg-surface-2 text-subtle", className)}>
        <ImageIcon className="h-8 w-8" />
      </div>
    );
  return m.mime.startsWith("video/") ? (
    <video src={m.url} className={clsx(cover ? "object-cover" : "object-contain", "bg-black", className)} muted loop autoPlay playsInline />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={m.url} alt="" className={clsx(cover ? "object-cover" : "object-contain", className)} />
  );
}

/** Text with #hashtags, @mentions and links highlighted. */
function Rich({ text, color, clamp, prefix }: { text: string; color: string; clamp?: number; prefix?: React.ReactNode }) {
  const parts = text.split(/(#[\p{L}\p{N}_]+|@[\w.]+|https?:\/\/\S+)/gu);
  return (
    <p className="whitespace-pre-wrap break-words" style={clamp ? { display: "-webkit-box", WebkitLineClamp: clamp, WebkitBoxOrient: "vertical", overflow: "hidden" } : undefined}>
      {prefix}
      {parts.map((p, i) =>
        /^(#|@|https?:\/\/)/.test(p) ? (
          <span key={i} style={{ color }}>
            {p}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </p>
  );
}

function Grid({ media }: { media: PreviewMedia[] }) {
  if (media.length <= 1) return <Media m={media[0]} className="aspect-[4/3] w-full" />;
  const shown = media.slice(0, 4);
  return (
    <div className={clsx("grid gap-0.5", shown.length === 2 ? "grid-cols-2" : "grid-cols-2 grid-rows-2")}>
      {shown.map((m, i) => (
        <Media key={i} m={m} className={clsx("h-full w-full", shown.length === 3 && i === 0 ? "row-span-2 aspect-auto" : "aspect-square")} />
      ))}
    </div>
  );
}

export function PostPreview(p: Props) {
  const handle = p.username || p.name.toLowerCase().replace(/\s+/g, "");
  const empty = !p.text.trim();
  const body = empty ? "Your caption will appear here…" : p.text;
  const muted = empty ? "text-subtle italic" : "";

  switch (p.platform) {
    case "instagram":
      return (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface text-[13px]">
          <div className="flex items-center gap-2.5 px-3 py-2.5">
            <div className="rounded-full bg-gradient-to-tr from-[#feda75] via-[#d62976] to-[#4f5bd5] p-[2px]">
              <div className="rounded-full bg-surface p-[2px]">
                <Avatar name={p.name} url={p.avatarUrl} size={28} />
              </div>
            </div>
            <span className="font-semibold">{handle}</span>
            <MoreHorizontal className="ml-auto h-4 w-4" />
          </div>
          <div className="relative">
            <Media m={p.media[0]} className={clsx("w-full", p.media[0]?.mime.startsWith("video/") ? "aspect-[4/5]" : "aspect-square")} />
            {p.media.length > 1 && (
              <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">1/{p.media.length}</span>
            )}
          </div>
          <div className="flex items-center gap-3.5 px-3 pt-3">
            <Heart className="h-[22px] w-[22px]" />
            <MessageCircle className="h-[22px] w-[22px] -scale-x-100" />
            <Send className="h-[21px] w-[21px]" />
            {p.media.length > 1 && (
              <div className="mx-auto flex gap-1">
                {p.media.slice(0, 10).map((_, i) => (
                  <span key={i} className={clsx("h-1.5 w-1.5 rounded-full", i === 0 ? "bg-[#0095f6]" : "bg-surface-3")} />
                ))}
              </div>
            )}
            <Bookmark className="ml-auto h-[22px] w-[22px]" />
          </div>
          <div className={clsx("px-3 pb-3 pt-2 leading-snug", muted)}>
            <Rich text={body} color="var(--info)" clamp={4} prefix={<span className="mr-1.5 font-semibold not-italic text-text">{handle}</span>} />
          </div>
        </div>
      );

    case "x":
      return (
        <div className="rounded-2xl border border-border bg-surface p-4 text-[15px]">
          <div className="flex gap-3">
            <Avatar name={p.name} url={p.avatarUrl} size={40} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 text-[15px]">
                <span className="truncate font-bold">{p.name}</span>
                <span className="truncate text-muted">@{handle} · now</span>
              </div>
              <div className={clsx("mt-0.5 leading-snug", muted)}>
                <Rich text={body} color="#1d9bf0" />
              </div>
              {p.media.length > 0 && (
                <div className="mt-3 overflow-hidden rounded-2xl border border-border">
                  <Grid media={p.media.slice(0, 4)} />
                </div>
              )}
              <div className="mt-3 flex justify-between pr-8 text-muted">
                <MessageCircle className="h-[18px] w-[18px]" />
                <Repeat2 className="h-[18px] w-[18px]" />
                <Heart className="h-[18px] w-[18px]" />
                <Share className="h-[18px] w-[18px]" />
              </div>
            </div>
          </div>
        </div>
      );

    case "facebook":
      return (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface text-[15px]">
          <div className="flex items-center gap-2.5 px-4 pt-3">
            <Avatar name={p.name} url={p.avatarUrl} size={40} />
            <div>
              <p className="font-semibold leading-tight">{p.name}</p>
              <p className="flex items-center gap-1 text-[13px] text-muted">
                Just now · <Globe2 className="h-3 w-3" />
              </p>
            </div>
            <MoreHorizontal className="ml-auto h-5 w-5 text-muted" />
          </div>
          <div className={clsx("px-4 py-3 leading-snug", muted)}>
            <Rich text={body} color="#1877F2" clamp={6} />
          </div>
          {p.media.length > 0 && <Grid media={p.media} />}
          <div className="mx-4 flex justify-around border-t border-border py-2 text-[14px] font-medium text-muted">
            <span className="flex items-center gap-1.5"><ThumbsUp className="h-4 w-4" /> Like</span>
            <span className="flex items-center gap-1.5"><MessageCircle className="h-4 w-4" /> Comment</span>
            <span className="flex items-center gap-1.5"><Share className="h-4 w-4" /> Share</span>
          </div>
        </div>
      );

    case "linkedin":
      return (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface text-[14px]">
          <div className="flex items-start gap-2.5 px-4 pt-3">
            <Avatar name={p.name} url={p.avatarUrl} size={44} />
            <div className="min-w-0">
              <p className="font-semibold leading-tight">{p.name}</p>
              <p className="text-[12px] text-muted">Posting with Relay</p>
              <p className="flex items-center gap-1 text-[12px] text-muted">
                now · <Globe2 className="h-3 w-3" />
              </p>
            </div>
          </div>
          <div className={clsx("px-4 py-3 leading-snug", muted)}>
            <Rich text={body} color="#0a66c2" clamp={3} />
          </div>
          {p.media[0] && <Media m={p.media.find((m) => m.mime.startsWith("video/")) ?? p.media[0]} className="aspect-[4/3] w-full" />}
          <div className="mx-4 flex justify-around border-t border-border py-2.5 text-[13px] font-medium text-muted">
            <span className="flex items-center gap-1.5"><ThumbsUp className="h-4 w-4" /> Like</span>
            <span className="flex items-center gap-1.5"><MessageCircle className="h-4 w-4" /> Comment</span>
            <span className="flex items-center gap-1.5"><Repeat2 className="h-4 w-4" /> Repost</span>
            <span className="flex items-center gap-1.5"><Send className="h-4 w-4" /> Send</span>
          </div>
        </div>
      );

    case "tiktok":
      return (
        <div className="mx-auto w-full max-w-[280px]">
          <div className="relative aspect-[9/16] overflow-hidden rounded-[28px] border-[6px] border-neutral-900 bg-black text-white shadow-pop">
            <Media m={p.media[0]} className="absolute inset-0 h-full w-full" />
            <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/80 to-transparent" />
            <div className="absolute bottom-24 right-2.5 flex flex-col items-center gap-4 text-[11px]">
              <Avatar name={p.name} url={p.avatarUrl} size={36} />
              <span className="flex flex-col items-center"><Heart className="h-7 w-7 fill-white" />12.4K</span>
              <span className="flex flex-col items-center"><MessageCircle className="h-7 w-7 fill-white" />318</span>
              <span className="flex flex-col items-center"><Bookmark className="h-6 w-6 fill-white" />2K</span>
            </div>
            <div className="absolute bottom-4 left-3 right-14 text-[12.5px] leading-snug">
              <p className="mb-1 font-semibold">@{handle}</p>
              <div className={empty ? "italic opacity-70" : ""}>
                <Rich text={body} color="#ffffff" clamp={3} />
              </div>
              <p className="mt-1.5 flex items-center gap-1.5 text-[11.5px] opacity-90">
                <Music2 className="h-3 w-3" /> original sound — {handle}
              </p>
            </div>
          </div>
        </div>
      );

    case "pinterest":
      return (
        <div className="mx-auto w-full max-w-[280px]">
          <div className="overflow-hidden rounded-3xl">
            <Media m={p.media[0]} className="aspect-[2/3] w-full rounded-3xl" />
          </div>
          <p className="mt-2.5 line-clamp-2 px-1 text-[15px] font-semibold leading-tight">
            {p.title || body.split("\n")[0]}
          </p>
          <div className={clsx("mt-1 px-1 text-[13px] text-muted", muted)}>
            <Rich text={body} color="var(--muted)" clamp={2} />
          </div>
          <div className="mt-2 flex items-center gap-2 px-1">
            <Avatar name={p.name} url={p.avatarUrl} size={24} />
            <span className="text-[13px] font-medium">{p.name}</span>
          </div>
          {p.link && <p className="mt-1.5 truncate px-1 text-[12px] text-muted">🔗 {p.link.replace(/^https?:\/\//, "")}</p>}
        </div>
      );

    case "youtube": {
      const title = p.title?.trim() || body.split("\n").find((l) => l.trim()) || "Untitled video";
      return (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          <Media m={p.media.find((m) => m.mime.startsWith("video/"))} className="aspect-video w-full" cover={false} />
          <div className="flex gap-3 p-3.5">
            <Avatar name={p.name} url={p.avatarUrl} size={36} />
            <div className="min-w-0">
              <p className="line-clamp-2 text-[15px] font-semibold leading-snug">{title.slice(0, 100)}</p>
              <p className="mt-0.5 text-[13px] text-muted">{p.name} · 0 views · just now</p>
              <div className={clsx("mt-2 rounded-lg bg-surface-2 p-2.5 text-[12.5px] leading-snug", muted)}>
                <Rich text={body} color="#3ea6ff" clamp={3} />
              </div>
            </div>
          </div>
        </div>
      );
    }
  }
}

export function previewLabel(platform: PlatformId) {
  return PLATFORMS[platform].name;
}
