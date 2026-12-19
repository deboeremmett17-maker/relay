"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { Inbox, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PostCard } from "@/components/post-card";
import { Button, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { usePosts } from "@/lib/client";
import type { PostDTO } from "@/lib/types";

const FILTERS = [
  { id: "all", label: "All", match: () => true },
  { id: "processing", label: "Processing", match: (p: PostDTO) => p.status === "processing" },
  { id: "scheduled", label: "Scheduled", match: (p: PostDTO) => p.status === "scheduled" },
  { id: "published", label: "Published", match: (p: PostDTO) => p.status === "published" },
  { id: "failed", label: "Failed", match: (p: PostDTO) => p.status === "failed" || p.status === "partial" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

export default function PostsPage() {
  const { posts, setPosts } = usePosts();
  const [filter, setFilter] = useState<FilterId>("all");
  const [q, setQ] = useState("");

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, (posts ?? []).filter(f.match).length])), [posts]);
  const visible = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter)!;
    const needle = q.trim().toLowerCase();
    const list = (posts ?? []).filter(f.match).filter((p) => !needle || p.caption.toLowerCase().includes(needle) || p.hashtags.some((h) => h.toLowerCase().includes(needle)));
    // Scheduled: soonest first. Everything else: newest first (server order).
    return filter === "scheduled" ? [...list].sort((a, b) => (a.scheduledAt ?? 0) - (b.scheduledAt ?? 0)) : list;
  }, [posts, filter, q]);

  const update = (id: string, p: PostDTO | null) =>
    setPosts((list) => (list ? (p ? list.map((x) => (x.id === id ? p : x)) : list.filter((x) => x.id !== id)) : list));

  return (
    <>
      <PageHeader
        title="Posts"
        description="Every post and its status on each platform."
        actions={
          <Link href="/">
            <Button variant="primary" icon={<Plus className="h-4 w-4" />}>
              New post
            </Button>
          </Link>
        }
      />

      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 md:pb-0">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={clsx("relative flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors", filter === f.id ? "text-text" : "text-muted hover:text-text")}
            >
              {filter === f.id && <motion.span layoutId="posts-filter" className="absolute inset-0 rounded-xl bg-surface shadow-card ring-1 ring-border" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
              <span className="relative">{f.label}</span>
              <span
                className={clsx(
                  "relative rounded-md px-1.5 text-[11.5px] tabular-nums",
                  f.id === "failed" && counts.failed > 0 ? "bg-danger-soft text-danger" : f.id === "processing" && counts.processing > 0 ? "bg-accent-soft text-accent" : "bg-surface-2 text-subtle",
                )}
              >
                {counts[f.id] ?? 0}
              </span>
            </button>
          ))}
        </div>
        <div className="relative md:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search captions and hashtags" className="input pl-10" />
        </div>
      </div>

      {posts === null ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40 w-full rounded-2xl" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Inbox className="h-6 w-6" />}
          title={posts.length === 0 ? "No posts yet" : "Nothing here"}
          body={posts.length === 0 ? "Create your first post and publish it everywhere at once." : "No posts match this filter."}
          action={
            posts.length === 0 ? (
              <Link href="/">
                <Button variant="primary">Create a post</Button>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <motion.div layout className="space-y-4">
          <AnimatePresence initial={false}>
            {visible.map((p) => (
              <motion.div key={p.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }}>
                <PostCard post={p} onChange={(np) => update(p.id, np)} />
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      )}
    </>
  );
}
