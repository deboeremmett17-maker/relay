"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ExternalLink, FileText, Film, Pencil, RotateCw, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { deletePost, retryPost, updatePost } from "@/lib/client";
import { formatDateTime, relativeTime } from "@/lib/format";
import { PLATFORMS } from "@/lib/platforms/meta";
import type { PostDTO } from "@/lib/types";
import { PlatformIcon } from "./platform-icon";
import { PostStatusBadge, TARGET_LABEL, TargetStatusIcon } from "./status";
import { useToast } from "./toast";
import { Button, Card, ConfirmModal } from "./ui";

export function PostThumb({ post, className = "h-16 w-16" }: { post: PostDTO; className?: string }) {
  const m = post.media[0];
  return (
    <div className={clsx("relative shrink-0 overflow-hidden rounded-xl border border-border bg-surface-2", className)}>
      {!m ? (
        <div className="flex h-full w-full items-center justify-center text-subtle">
          <FileText className="h-5 w-5" />
        </div>
      ) : m.mime.startsWith("video/") ? (
        <>
          <video src={`${m.url}#t=0.5`} className="h-full w-full object-cover" muted preload="metadata" playsInline />
          <Film className="absolute bottom-1 right-1 h-3.5 w-3.5 text-white drop-shadow" />
        </>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={m.url} alt="" className="h-full w-full object-cover" loading="lazy" />
      )}
      {post.media.length > 1 && (
        <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] font-semibold text-white">{post.media.length}</span>
      )}
    </div>
  );
}

export function PostCard({ post, onChange }: { post: PostDTO; onChange: (p: PostDTO | null) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(post.status === "failed" || post.status === "partial");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const failed = post.targets.filter((t) => t.status === "failed");

  async function act(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast.error("Something went wrong", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const retry = (targetIds?: string[]) =>
    act(targetIds ? targetIds[0] : "retry", async () => {
      const { post: p } = await retryPost(post.id, targetIds);
      onChange(p);
      toast.info("Retrying", "Only the failed platforms are being re-sent.");
    });

  const when =
    post.status === "scheduled" && post.scheduledAt
      ? { label: "Scheduled for", at: post.scheduledAt }
      : post.publishedAt
        ? { label: "Published", at: post.publishedAt }
        : { label: "Created", at: post.createdAt };

  return (
    <Card className="overflow-hidden">
      <div className="flex gap-4 p-4 sm:p-5">
        <PostThumb post={post} className="h-16 w-16 sm:h-20 sm:w-20" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <PostStatusBadge status={post.status} />
            <span className="text-[12.5px] text-muted" title={formatDateTime(when.at)}>
              {when.label} {relativeTime(when.at)}
            </span>
          </div>
          <p className={clsx("mt-2 line-clamp-2 text-[14px] leading-relaxed", !post.caption && "italic text-subtle")}>{post.caption || "No caption"}</p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {post.targets.map((t) => (
              <span
                key={t.id}
                title={`${PLATFORMS[t.platform].name} · ${t.accountName}: ${post.status === "scheduled" ? "Scheduled" : TARGET_LABEL[t.status]}`}
                className={clsx(
                  "inline-flex items-center gap-1.5 rounded-lg border py-1 pl-1 pr-2 text-[12px] font-medium",
                  t.status === "failed" ? "border-danger/30 bg-danger-soft" : t.status === "published" ? "border-success/25 bg-success-soft" : "border-border bg-surface-2",
                )}
              >
                <PlatformIcon platform={t.platform} size="xs" />
                <TargetStatusIcon status={post.status === "scheduled" ? "pending" : t.status} className="h-3.5 w-3.5" />
              </span>
            ))}
          </div>
        </div>
        <button
          onClick={() => setOpen((o) => !o)}
          className="self-start rounded-lg p-1.5 text-subtle hover:bg-surface-2 hover:text-text"
          aria-expanded={open}
          aria-label="Details"
        >
          <ChevronDown className={clsx("h-5 w-5 transition-transform", open && "rotate-180")} />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="border-t border-border bg-surface-2/40 px-4 py-3 sm:px-5">
              <ul className="divide-y divide-border">
                {post.targets.map((t) => (
                  <li key={t.id} className="py-2.5">
                    <div className="flex items-center gap-3">
                      <PlatformIcon platform={t.platform} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-medium">
                          {PLATFORMS[t.platform].name} <span className="font-normal text-muted">· {t.accountName}</span>
                        </p>
                        {t.captionOverride !== null && <p className="text-[11.5px] text-accent">Custom caption</p>}
                      </div>
                      {t.status === "published" && t.externalUrl && (
                        <a href={t.externalUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[12.5px] font-medium text-accent hover:underline">
                          Open <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      {t.status === "failed" && post.status !== "processing" && (
                        <Button size="sm" variant="ghost" loading={busy === t.id} onClick={() => retry([t.id])} icon={<RotateCw className="h-3.5 w-3.5" />}>
                          Retry
                        </Button>
                      )}
                      <span className="flex w-24 items-center justify-end gap-1.5 text-[12.5px] text-muted">
                        <TargetStatusIcon status={post.status === "scheduled" ? "pending" : t.status} className="h-4 w-4" />
                        {post.status === "scheduled" ? "Scheduled" : TARGET_LABEL[t.status]}
                      </span>
                    </div>
                    {t.status === "failed" && t.error && (
                      <p className="ml-9 mt-2 rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] leading-relaxed text-danger">
                        {t.error}
                        {t.attempts > 1 && <span className="opacity-70"> · {t.attempts} attempts</span>}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
              {(post.hashtags.length > 0 || post.link) && (
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-[12.5px] text-muted">
                  {post.hashtags.length > 0 && <span>{post.hashtags.map((h) => `#${h}`).join(" ")}</span>}
                  {post.link && (
                    <a href={post.link} target="_blank" rel="noreferrer" className="truncate text-accent hover:underline">
                      {post.link}
                    </a>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-2.5 sm:px-5">
        {post.status !== "processing" && (
          <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)} icon={<Trash2 className="h-3.5 w-3.5" />} className="mr-auto hover:text-danger">
            Delete
          </Button>
        )}
        {post.status === "scheduled" && (
          <>
            <Link href={`/?edit=${post.id}`}>
              <Button size="sm" variant="secondary" icon={<Pencil className="h-3.5 w-3.5" />}>
                Edit
              </Button>
            </Link>
            <Button
              size="sm"
              variant="soft"
              loading={busy === "now"}
              icon={<Send className="h-3.5 w-3.5" />}
              onClick={() =>
                act("now", async () => {
                  const { post: p } = await updatePost(post.id, { publishNow: true });
                  onChange(p);
                  toast.success("Publishing now");
                })
              }
            >
              Publish now
            </Button>
          </>
        )}
        {(post.status === "failed" || post.status === "partial") && failed.length > 0 && (
          <Button size="sm" variant="primary" loading={busy === "retry"} onClick={() => retry()} icon={<RotateCw className="h-3.5 w-3.5" />}>
            Retry {failed.length} failed
          </Button>
        )}
        {post.status === "processing" && <span className="text-[12.5px] text-muted">Publishing to each platform…</span>}
      </div>

      <ConfirmModal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        danger
        loading={busy === "delete"}
        title="Delete this post?"
        confirmLabel="Delete"
        body={
          post.status === "scheduled"
            ? "It will be removed from the schedule and won't be published."
            : "This removes it from Relay only. Anything already published stays live on each platform."
        }
        onConfirm={() =>
          act("delete", async () => {
            await deletePost(post.id);
            setConfirmDelete(false);
            onChange(null);
            toast.success("Post deleted");
          })
        }
      />
    </Card>
  );
}
