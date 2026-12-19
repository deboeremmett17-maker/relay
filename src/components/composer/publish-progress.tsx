"use client";
import { motion } from "framer-motion";
import { AlertTriangle, CalendarCheck, ExternalLink, PartyPopper, Plus, RotateCw, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getPost, retryPost } from "@/lib/client";
import { formatDateTime } from "@/lib/format";
import { PLATFORMS } from "@/lib/platforms/meta";
import type { PostDTO } from "@/lib/types";
import { PlatformIcon } from "../platform-icon";
import { TARGET_LABEL, TargetStatusIcon } from "../status";
import { useToast } from "../toast";
import { Button, Modal } from "../ui";

/** Live per-platform status while a post publishes, with retry for failures. */
export function PublishProgress({ post: initial, onClose, onNew }: { post: PostDTO | null; onClose: () => void; onNew: () => void }) {
  const [post, setPost] = useState(initial);
  const [retrying, setRetrying] = useState(false);
  const toast = useToast();

  useEffect(() => setPost(initial), [initial]);

  useEffect(() => {
    if (!post || post.status !== "processing") return;
    const t = setTimeout(async () => {
      try {
        setPost((await getPost(post.id)).post);
      } catch {
        /* keep polling */
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [post]);

  if (!post) return null;
  const scheduled = post.status === "scheduled";
  const done = post.targets.filter((t) => t.status === "published").length;
  const failed = post.targets.filter((t) => t.status === "failed").length;
  const total = post.targets.length;
  const finished = !scheduled && post.status !== "processing";

  const title = scheduled
    ? "Scheduled"
    : !finished
      ? "Publishing…"
      : failed === 0
        ? "Published everywhere"
        : done === 0
          ? "Publishing failed"
          : `Published to ${done} of ${total}`;

  async function retry() {
    setRetrying(true);
    try {
      setPost((await retryPost(post!.id)).post);
    } catch (e) {
      toast.error("Couldn't retry", (e as Error).message);
    } finally {
      setRetrying(false);
    }
  }

  return (
    <Modal open={!!initial} onClose={onClose} size="md">
      <div className="px-6 pb-2 pt-7 text-center">
        <motion.div
          key={title}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 400, damping: 20 }}
          className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl ${
            finished && failed > 0 ? (done === 0 ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning") : finished ? "bg-success-soft text-success" : "bg-accent-soft text-accent"
          }`}
        >
          {scheduled ? (
            <CalendarCheck className="h-7 w-7" />
          ) : !finished ? (
            <PlatformsSpinner />
          ) : failed === 0 ? (
            <PartyPopper className="h-7 w-7" />
          ) : done === 0 ? (
            <XCircle className="h-7 w-7" />
          ) : (
            <AlertTriangle className="h-7 w-7" />
          )}
        </motion.div>
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        <p className="mt-1 text-sm text-muted">
          {scheduled
            ? `Goes out ${formatDateTime(post.scheduledAt!)} on ${total} platform${total === 1 ? "" : "s"}.`
            : finished
              ? failed
                ? "Successful posts stay live. Retry only re-sends to the platforms that failed."
                : "Your post is live on every selected platform."
              : "Each platform publishes independently. You can close this; it keeps going."}
        </p>
        {!scheduled && (
          <div className="mx-auto mt-5 h-1.5 max-w-xs overflow-hidden rounded-full bg-surface-2">
            <motion.div
              className="h-full gradient-accent"
              animate={{ width: `${((done + failed) / Math.max(total, 1)) * 100}%` }}
              transition={{ type: "spring", stiffness: 120, damping: 20 }}
            />
          </div>
        )}
      </div>
      <ul className="space-y-2 px-6 py-5">
        {post.targets.map((t, i) => (
          <motion.li
            key={t.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04 }}
            className="rounded-xl border border-border bg-surface-2/50 px-3.5 py-3"
          >
            <div className="flex items-center gap-3">
              <PlatformIcon platform={t.platform} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{PLATFORMS[t.platform].name}</p>
                <p className="truncate text-[12px] text-muted">{t.accountName}</p>
              </div>
              {t.externalUrl && t.status === "published" && (
                <a href={t.externalUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">
                  View <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              <span className="flex items-center gap-1.5 text-[13px] text-muted">
                <TargetStatusIcon status={scheduled ? "pending" : t.status} />
                <span className="hidden sm:inline">{scheduled ? "Scheduled" : TARGET_LABEL[t.status]}</span>
              </span>
            </div>
            {t.status === "failed" && t.error && <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] leading-relaxed text-danger">{t.error}</p>}
          </motion.li>
        ))}
      </ul>
      <div className="flex flex-col-reverse gap-2 border-t border-border px-6 py-4 sm:flex-row sm:justify-end">
        <Link href="/posts" className="sm:mr-auto">
          <Button variant="ghost" className="w-full">
            View all posts
          </Button>
        </Link>
        {finished && failed > 0 && (
          <Button variant="secondary" onClick={retry} loading={retrying} icon={<RotateCw className="h-4 w-4" />}>
            Retry {failed} failed
          </Button>
        )}
        <Button variant="primary" onClick={onNew} icon={<Plus className="h-4 w-4" />}>
          New post
        </Button>
      </div>
    </Modal>
  );
}

function PlatformsSpinner() {
  return (
    <div className="relative h-7 w-7">
      <span className="absolute inset-0 animate-spin rounded-full border-[3px] border-accent/25 border-t-accent" />
    </div>
  );
}
