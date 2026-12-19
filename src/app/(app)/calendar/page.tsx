"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PlatformIcon } from "@/components/platform-icon";
import { PostCard, PostThumb } from "@/components/post-card";
import { STATUS_DOT } from "@/components/status";
import { useToast } from "@/components/toast";
import { Button, Card, EmptyState, Modal, PageHeader, Skeleton } from "@/components/ui";
import { updatePost, usePosts } from "@/lib/client";
import { formatTime, relativeTime } from "@/lib/format";
import type { PostDTO } from "@/lib/types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const postTime = (p: PostDTO) => p.scheduledAt ?? p.publishedAt ?? p.createdAt;

function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // Monday-first
  const start = new Date(year, month, 1 - offset);
  return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

export default function CalendarPage() {
  const router = useRouter();
  const toast = useToast();
  const today = new Date();
  const [cursor, setCursor] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const [dir, setDir] = useState(0);
  const { posts, setPosts } = usePosts();
  const [openId, setOpenId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);

  const days = useMemo(() => monthGrid(cursor.y, cursor.m), [cursor]);
  const byDay = useMemo(() => {
    const map = new Map<string, PostDTO[]>();
    for (const p of posts ?? []) {
      const k = dayKey(new Date(postTime(p)));
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    for (const list of map.values()) list.sort((a, b) => postTime(a) - postTime(b));
    return map;
  }, [posts]);
  const upcoming = useMemo(
    () => (posts ?? []).filter((p) => p.status === "scheduled").sort((a, b) => (a.scheduledAt ?? 0) - (b.scheduledAt ?? 0)).slice(0, 8),
    [posts],
  );
  const openPost = posts?.find((p) => p.id === openId) ?? null;

  const move = (delta: number) => {
    setDir(delta);
    setCursor(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };

  async function reschedule(postId: string, day: Date) {
    const p = posts?.find((x) => x.id === postId);
    if (!p || p.status !== "scheduled" || !p.scheduledAt) return;
    const old = new Date(p.scheduledAt);
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), old.getHours(), old.getMinutes()).getTime();
    if (at === p.scheduledAt) return;
    if (at < Date.now()) return toast.error("Can't move a post into the past");
    setPosts((list) => list?.map((x) => (x.id === postId ? { ...x, scheduledAt: at } : x)) ?? null);
    try {
      const { post } = await updatePost(postId, { scheduledAt: at });
      setPosts((list) => list?.map((x) => (x.id === postId ? post : x)) ?? null);
      toast.success("Rescheduled", `Now goes out ${relativeTime(at)}.`);
    } catch (e) {
      setPosts((list) => list?.map((x) => (x.id === postId ? p : x)) ?? null);
      toast.error("Couldn't reschedule", (e as Error).message);
    }
  }

  const monthLabel = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(new Date(cursor.y, cursor.m, 1));
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Drag a scheduled post to another day to reschedule it."
        actions={
          <Link href="/">
            <Button variant="primary" icon={<Plus className="h-4 w-4" />}>
              New post
            </Button>
          </Link>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-5">
            <h2 className="text-[17px] font-semibold tracking-tight">{monthLabel}</h2>
            <div className="flex items-center gap-1">
              <Button size="sm" variant="ghost" onClick={() => { setDir(0); setCursor({ y: today.getFullYear(), m: today.getMonth() }); }}>
                Today
              </Button>
              <button onClick={() => move(-1)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Previous month">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button onClick={() => move(1)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Next month">
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 border-b border-border bg-surface-2/50">
            {WEEKDAYS.map((d) => (
              <div key={d} className="py-2 text-center text-[11.5px] font-medium uppercase tracking-wide text-subtle">
                {d}
              </div>
            ))}
          </div>
          {posts === null ? (
            <Skeleton className="m-4 h-[480px]" />
          ) : (
            <AnimatePresence mode="popLayout" initial={false} custom={dir}>
              <motion.div
                key={`${cursor.y}-${cursor.m}`}
                custom={dir}
                initial={{ opacity: 0, x: dir * 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: dir * -24 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-7"
              >
                {days.map((d) => {
                  const k = dayKey(d);
                  const list = byDay.get(k) ?? [];
                  const inMonth = d.getMonth() === cursor.m;
                  const isToday = k === dayKey(today);
                  const past = d.getTime() < startOfToday;
                  return (
                    <div
                      key={k}
                      onDragOver={(e) => {
                        if (past) return;
                        e.preventDefault();
                        setDragOver(k);
                      }}
                      onDragLeave={() => setDragOver((v) => (v === k ? null : v))}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOver(null);
                        const id = e.dataTransfer.getData("text/relay-post");
                        if (id) reschedule(id, d);
                      }}
                      onDoubleClick={() => !past && router.push(`/?date=${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)}
                      className={clsx(
                        "group relative min-h-[84px] border-b border-r border-border p-1.5 transition-colors sm:min-h-[118px] sm:p-2 [&:nth-child(7n)]:border-r-0",
                        !inMonth && "bg-surface-2/40",
                        dragOver === k && "bg-accent-soft",
                      )}
                    >
                      <div className="mb-1 flex items-center justify-between">
                        <span
                          className={clsx(
                            "flex h-6 w-6 items-center justify-center rounded-full text-[12.5px] font-medium",
                            isToday ? "gradient-accent text-white" : inMonth ? "text-text" : "text-subtle",
                          )}
                        >
                          {d.getDate()}
                        </span>
                        {!past && (
                          <Link
                            href={`/?date=${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`}
                            className="hidden rounded-md p-0.5 text-subtle opacity-0 transition hover:bg-surface-3 hover:text-accent group-hover:opacity-100 sm:block"
                            aria-label="Schedule a post on this day"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </div>
                      <div className="space-y-1">
                        {list.slice(0, 3).map((p) => (
                          <button
                            key={p.id}
                            draggable={p.status === "scheduled"}
                            onDragStart={(e) => {
                              e.dataTransfer.setData("text/relay-post", p.id);
                              e.dataTransfer.effectAllowed = "move";
                            }}
                            onClick={() => setOpenId(p.id)}
                            className={clsx(
                              "flex w-full items-center gap-1.5 overflow-hidden rounded-md border border-border bg-surface px-1 py-0.5 text-left text-[11.5px] shadow-sm transition hover:border-border-strong sm:px-1.5 sm:py-1",
                              p.status === "scheduled" && "cursor-grab active:cursor-grabbing",
                            )}
                            title={p.caption}
                          >
                            <span className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_DOT[p.status])} />
                            <span className="hidden shrink-0 tabular-nums text-muted sm:inline">{formatTime(postTime(p))}</span>
                            <span className="hidden min-w-0 flex-1 truncate xl:inline">{p.caption || "Media post"}</span>
                            <span className="ml-auto hidden shrink-0 -space-x-1 2xl:flex">
                              {[...new Set(p.targets.map((t) => t.platform))].slice(0, 3).map((pl) => (
                                <PlatformIcon key={pl} platform={pl} size="xs" className="ring-1 ring-surface" />
                              ))}
                            </span>
                          </button>
                        ))}
                        {list.length > 3 && <p className="px-1 text-[11px] font-medium text-muted">+{list.length - 3} more</p>}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1 px-5 py-3 text-[12px] text-muted">
            {(["scheduled", "processing", "published", "partial", "failed"] as const).map((s) => (
              <span key={s} className="flex items-center gap-1.5">
                <span className={clsx("h-2 w-2 rounded-full", STATUS_DOT[s])} />
                {s === "partial" ? "Partly failed" : s[0].toUpperCase() + s.slice(1)}
              </span>
            ))}
          </div>
        </Card>

        <Card className="h-fit overflow-hidden">
          <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
            <CalendarClock className="h-4 w-4 text-accent" />
            <h2 className="text-[15px] font-semibold tracking-tight">Upcoming</h2>
          </div>
          {posts === null ? (
            <div className="space-y-3 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          ) : upcoming.length === 0 ? (
            <EmptyState icon={<CalendarClock className="h-6 w-6" />} title="Nothing scheduled" body="Scheduled posts will show up here." />
          ) : (
            <ul className="divide-y divide-border">
              {upcoming.map((p) => (
                <li key={p.id}>
                  <button onClick={() => setOpenId(p.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-2">
                    <PostThumb post={p} className="h-11 w-11" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium">{p.caption || "Media post"}</p>
                      <p className="text-[12px] text-muted">{relativeTime(p.scheduledAt!)}</p>
                    </div>
                    <span className="flex -space-x-1">
                      {[...new Set(p.targets.map((t) => t.platform))].slice(0, 4).map((pl) => (
                        <PlatformIcon key={pl} platform={pl} size="xs" className="ring-2 ring-surface" />
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Modal open={!!openPost} onClose={() => setOpenId(null)} size="lg">
        {openPost && (
          <div className="p-2">
            <PostCard
              key={openPost.id}
              post={openPost}
              onChange={(np) => {
                setPosts((list) => (list ? (np ? list.map((x) => (x.id === openPost.id ? np : x)) : list.filter((x) => x.id !== openPost.id)) : list));
                if (!np) setOpenId(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
