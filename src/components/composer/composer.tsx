"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  Eye,
  Link2,
  RotateCcw,
  Send,
  Sparkles,
  UserPlus,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, createPost, getPost, updatePost, uploadFile, useAccounts } from "@/lib/client";
import { formatDateTime, toLocalInput } from "@/lib/format";
import { buildText, measureText, PLATFORMS, validateForPlatform, type PlatformId } from "@/lib/platforms/meta";
import type { AccountDTO, PostDTO, PostInput } from "@/lib/types";
import { AccountAvatar, PlatformIcon } from "../platform-icon";
import { useToast } from "../toast";
import { Badge, Button, Card, Skeleton, Switch } from "../ui";
import { HashtagInput } from "./hashtag-input";
import { MediaDropzone, type MediaItem } from "./media-dropzone";
import { PostPreview } from "./post-preview";
import { PublishProgress } from "./publish-progress";

const DRAFT_KEY = "relay:draft:v1";
const MAX_FILE_MB = 1024;

interface Draft {
  caption: string;
  hashtags: string[];
  link: string;
  media: { mediaId: string; url: string; mime: string; name: string; size: number }[];
  selected: string[];
  customize: boolean;
  overrides: Partial<Record<PlatformId, string>>;
  titles: Partial<Record<PlatformId, string>>;
}

function Section({ step, title, description, children, action }: { step: number; title: string; description?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[12px] font-semibold text-muted ring-1 ring-border">
            {step}
          </span>
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
            {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

export function Composer() {
  const router = useRouter();
  const params = useSearchParams();
  const editId = params.get("edit");
  const toast = useToast();
  const { accounts } = useAccounts();

  const [items, setItems] = useState<MediaItem[]>([]);
  const [caption, setCaption] = useState("");
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [link, setLink] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [customize, setCustomize] = useState(false);
  const [overrides, setOverrides] = useState<Partial<Record<PlatformId, string>>>({});
  const [titles, setTitles] = useState<Partial<Record<PlatformId, string>>>({});
  const [mode, setMode] = useState<"now" | "schedule">("now");
  const [scheduledAt, setScheduledAt] = useState(() => toLocalInput(Date.now() + 60 * 60 * 1000));
  const [activeTab, setActiveTab] = useState<PlatformId | null>(null);
  const [previewPlatform, setPreviewPlatform] = useState<PlatformId | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [serverIssues, setServerIssues] = useState<Record<string, string[]>>({});
  const [result, setResult] = useState<PostDTO | null>(null);
  const [editLoaded, setEditLoaded] = useState(!editId);
  const hydrated = useRef(false);
  const uploads = useRef(new Map<string, () => void>());

  // ── Load the post being edited, or restore the autosaved draft ──
  useEffect(() => {
    if (editId) {
      getPost(editId)
        .then(({ post }) => {
          if (post.status !== "scheduled") {
            toast.error("Only scheduled posts can be edited");
            router.replace("/posts");
            return;
          }
          setItems(post.media.map((m) => ({ key: m.id, previewUrl: m.url, mime: m.mime, name: m.filename, size: m.size, progress: 100, status: "done", mediaId: m.id })));
          setCaption(post.caption);
          setHashtags(post.hashtags);
          setLink(post.link);
          setSelected(post.targets.map((t) => t.accountId).filter((x): x is string => !!x));
          const ov: Partial<Record<PlatformId, string>> = {};
          for (const t of post.targets) if (t.captionOverride !== null) ov[t.platform] = t.captionOverride;
          setOverrides(ov);
          setCustomize(Object.keys(ov).length > 0);
          setTitles(post.options.titles ?? {});
          setMode("schedule");
          setScheduledAt(toLocalInput(post.scheduledAt!));
          setEditLoaded(true);
        })
        .catch(() => {
          toast.error("Post not found");
          router.replace("/posts");
        });
      return;
    }
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Draft;
        setCaption(d.caption ?? "");
        setHashtags(d.hashtags ?? []);
        setLink(d.link ?? "");
        setItems((d.media ?? []).map((m) => ({ key: m.mediaId, previewUrl: m.url, mime: m.mime, name: m.name, size: m.size, progress: 100, status: "done", mediaId: m.mediaId })));
        setSelected(d.selected ?? []);
        setCustomize(!!d.customize);
        setOverrides(d.overrides ?? {});
        setTitles(d.titles ?? {});
      }
    } catch {
      /* ignore corrupt drafts */
    }
    // Arriving from the calendar with ?date=YYYY-MM-DD: schedule for 9:00 that day.
    const date = params.get("date");
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const at = new Date(`${date}T09:00`).getTime();
      setMode("schedule");
      setScheduledAt(toLocalInput(at > Date.now() ? at : Date.now() + 60 * 60 * 1000));
    }
    hydrated.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  // ── Autosave the draft (new posts only) ──
  useEffect(() => {
    if (editId || !hydrated.current) return;
    const d: Draft = {
      caption,
      hashtags,
      link,
      media: items.filter((m) => m.status === "done" && m.mediaId).map((m) => ({ mediaId: m.mediaId!, url: `/api/media/${m.mediaId}`, mime: m.mime, name: m.name, size: m.size })),
      selected,
      customize,
      overrides,
      titles,
    };
    const t = setTimeout(() => localStorage.setItem(DRAFT_KEY, JSON.stringify(d)), 400);
    return () => clearTimeout(t);
  }, [editId, caption, hashtags, link, items, selected, customize, overrides, titles]);

  // Drop selections for accounts that no longer exist.
  useEffect(() => {
    if (!accounts) return;
    setSelected((s) => s.filter((id) => accounts.some((a) => a.id === id)));
  }, [accounts]);

  const selectedAccounts = useMemo(() => (accounts ?? []).filter((a) => selected.includes(a.id)), [accounts, selected]);
  const selectedPlatforms = useMemo(() => [...new Set(selectedAccounts.map((a) => a.platform))], [selectedAccounts]);

  useEffect(() => {
    if (!previewPlatform || !selectedPlatforms.includes(previewPlatform)) setPreviewPlatform(selectedPlatforms[0] ?? null);
    if (!activeTab || !selectedPlatforms.includes(activeTab)) setActiveTab(selectedPlatforms[0] ?? null);
  }, [selectedPlatforms, previewPlatform, activeTab]);

  // ── Uploads ──
  const addFiles = useCallback(
    (files: File[]) => {
      for (const file of files) {
        const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const okType = /^(image\/(jpeg|png|webp|gif)|video\/(mp4|quicktime|webm))$/.test(file.type);
        const item: MediaItem = { key, previewUrl: URL.createObjectURL(file), mime: file.type, name: file.name, size: file.size, progress: 0, status: "uploading" };
        if (!okType) {
          toast.error(`${file.name} isn't supported`, "Use JPG, PNG, WebP, GIF, MP4, MOV or WebM.");
          continue;
        }
        if (file.size > MAX_FILE_MB * 1024 * 1024) {
          toast.error(`${file.name} is too large`, `The limit is ${MAX_FILE_MB} MB.`);
          continue;
        }
        setItems((prev) => [...prev, item]);
        const { promise, abort } = uploadFile(file, (pct) => setItems((prev) => prev.map((m) => (m.key === key ? { ...m, progress: pct } : m))));
        uploads.current.set(key, abort);
        promise
          .then((media) => setItems((prev) => prev.map((m) => (m.key === key ? { ...m, status: "done", progress: 100, mediaId: media.id } : m))))
          .catch((e: Error) => {
            if (e.message !== "Upload cancelled") setItems((prev) => prev.map((m) => (m.key === key ? { ...m, status: "error", error: e.message } : m)));
          })
          .finally(() => uploads.current.delete(key));
      }
    },
    [toast],
  );

  const removeItem = (key: string) => {
    uploads.current.get(key)?.();
    setItems((prev) => prev.filter((m) => m.key !== key));
  };

  // ── Derived: per-platform text and validation ──
  const doneMedia = items.filter((m) => m.status === "done");
  const previewMedia = doneMedia.length ? doneMedia : items.filter((m) => m.status === "uploading");
  const textInput = { caption, hashtags, link };
  const textFor = (p: PlatformId) => buildText(p, textInput, customize && overrides[p] !== undefined ? overrides[p] : null);

  const issues = useMemo(() => {
    const out: Partial<Record<PlatformId, string[]>> = {};
    for (const p of selectedPlatforms) {
      const list = validateForPlatform(p, textFor(p), doneMedia, { title: titles[p] });
      if (list.length) out[p] = list;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPlatforms, caption, hashtags, link, overrides, customize, items, titles]);

  const uploading = items.some((m) => m.status === "uploading");
  const uploadErrors = items.some((m) => m.status === "error");
  const issueCount = Object.values(issues).reduce((n, l) => n + (l?.length ?? 0), 0);
  const scheduleMs = new Date(scheduledAt).getTime();
  const scheduleInvalid = mode === "schedule" && (!Number.isFinite(scheduleMs) || scheduleMs < Date.now());
  const nothing = !caption.trim() && doneMedia.length === 0;
  const blocked = selected.length === 0 || uploading || uploadErrors || issueCount > 0 || scheduleInvalid || nothing;

  const blockReason = selected.length === 0
    ? "Select at least one account"
    : nothing
      ? "Add a caption or media"
      : uploading
        ? "Waiting for uploads to finish…"
        : uploadErrors
          ? "Remove files that failed to upload"
          : issueCount
            ? `Fix ${issueCount} issue${issueCount === 1 ? "" : "s"} below`
            : scheduleInvalid
              ? "Choose a time in the future"
              : null;

  function reset() {
    setItems([]);
    setCaption("");
    setHashtags([]);
    setLink("");
    setOverrides({});
    setTitles({});
    setCustomize(false);
    setMode("now");
    setServerIssues({});
    localStorage.removeItem(DRAFT_KEY);
  }

  async function submit() {
    if (blocked) return;
    setSubmitting(true);
    setServerIssues({});
    const input: PostInput = {
      caption,
      hashtags,
      link,
      mediaIds: doneMedia.map((m) => m.mediaId!),
      options: { titles: Object.fromEntries(Object.entries(titles).filter(([p, v]) => v && selectedPlatforms.includes(p as PlatformId))) },
      targets: selectedAccounts.map((a) => ({
        accountId: a.id,
        captionOverride: customize && overrides[a.platform] !== undefined && overrides[a.platform]!.trim() !== "" ? overrides[a.platform]! : null,
      })),
      scheduledAt: mode === "schedule" ? scheduleMs : null,
    };
    try {
      const { post } = editId ? await updatePost(editId, input) : await createPost(input);
      if (editId) {
        toast.success(mode === "schedule" ? "Scheduled post updated" : "Publishing now");
        router.push(mode === "schedule" ? "/calendar" : "/posts");
        return;
      }
      setResult(post);
      localStorage.removeItem(DRAFT_KEY);
    } catch (e) {
      const err = e as ApiError;
      if (err.issues) setServerIssues(err.issues);
      toast.error(editId ? "Couldn't save" : "Couldn't publish", err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const toggleAccount = (a: AccountDTO) => setSelected((s) => (s.includes(a.id) ? s.filter((x) => x !== a.id) : [...s, a.id]));
  const usable = (accounts ?? []).filter((a) => a.status === "connected");
  const allSelected = usable.length > 0 && usable.every((a) => selected.includes(a.id));

  const customTabs = customize ? selectedPlatforms : selectedPlatforms.filter((p) => PLATFORMS[p].hasTitle);
  const tab = activeTab && customTabs.includes(activeTab) ? activeTab : (customTabs[0] ?? null);
  const previewAccount = selectedAccounts.find((a) => a.platform === previewPlatform);
  const primaryLabel = editId ? (mode === "schedule" ? "Save changes" : "Publish now") : mode === "schedule" ? "Schedule for all" : "Post to all";

  if (!editLoaded) {
    return (
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-5">
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
        <Skeleton className="h-[520px] w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <>
      <div className="mb-6 flex flex-col gap-3 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{editId ? "Edit scheduled post" : "Create a post"}</h1>
          <p className="mt-1 text-sm text-muted sm:text-[15px]">
            {editId ? "Changes apply to every platform this post is scheduled for." : "Upload once, write once, publish everywhere."}
          </p>
        </div>
        {!editId && (caption || items.length > 0 || hashtags.length > 0) && (
          <Button variant="ghost" size="sm" onClick={reset} icon={<RotateCcw className="h-3.5 w-3.5" />}>
            Clear draft
          </Button>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        {/* ───────── Left: compose ───────── */}
        <div className="min-w-0 space-y-5">
          <Section step={1} title="Media" description="Images or a video. Drag in several images for a carousel.">
            <MediaDropzone items={items} onFiles={addFiles} onRemove={removeItem} />
          </Section>

          <Section step={2} title="Caption" description="Used on every platform unless you customize it.">
            <div className="relative">
              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                rows={6}
                placeholder="What do you want to share?"
                className="input min-h-[150px] resize-y py-3 text-[15px] leading-relaxed"
              />
              <span className="pointer-events-none absolute bottom-3 right-3.5 text-[12px] tabular-nums text-subtle">{[...caption].length}</span>
            </div>
            {selectedPlatforms.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {selectedPlatforms.map((p) => {
                  const used = measureText(p, textFor(p));
                  const max = PLATFORMS[p].maxCaption;
                  const over = used > max;
                  const near = !over && used > max * 0.9;
                  return (
                    <span
                      key={p}
                      title={`${PLATFORMS[p].name}: ${used} / ${max} characters`}
                      className={clsx(
                        "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[12px] font-medium tabular-nums",
                        over ? "border-danger/40 bg-danger-soft text-danger" : near ? "border-warning/40 bg-warning-soft text-warning" : "border-border text-muted",
                      )}
                    >
                      <PlatformIcon platform={p} size="xs" />
                      {max - used}
                    </span>
                  );
                })}
              </div>
            )}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Hashtags</label>
                <HashtagInput value={hashtags} onChange={setHashtags} />
              </div>
              <div>
                <label className="label" htmlFor="link">
                  Link
                </label>
                <div className="relative">
                  <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
                  <input id="link" type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value.trim())} placeholder="https://" className="input h-[46px] pl-10" />
                </div>
              </div>
            </div>
            <p className="mt-2.5 text-[12px] text-subtle">Hashtags and the link are added to the end of every caption. On Pinterest the link becomes the Pin&apos;s destination.</p>
          </Section>

          <Section
            step={3}
            title="Where to post"
            description="Select the accounts to publish to."
            action={
              usable.length > 1 ? (
                <Button size="sm" variant="ghost" onClick={() => setSelected(allSelected ? [] : usable.map((a) => a.id))}>
                  {allSelected ? "Clear" : "Select all"}
                </Button>
              ) : undefined
            }
          >
            {accounts === null ? (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-[62px] rounded-xl" />
                ))}
              </div>
            ) : accounts.length === 0 ? (
              <div className="flex flex-col items-center rounded-2xl border border-dashed border-border-strong px-6 py-8 text-center">
                <UserPlus className="mb-3 h-6 w-6 text-accent" />
                <p className="text-sm font-medium">No accounts connected yet</p>
                <p className="mt-1 text-[13px] text-muted">Connect Instagram, TikTok, YouTube and more to start publishing.</p>
                <Link href="/accounts" className="mt-4">
                  <Button variant="primary" size="sm">
                    Connect accounts
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {accounts.map((a) => {
                  const on = selected.includes(a.id);
                  const disabled = a.status !== "connected";
                  return (
                    <motion.button
                      key={a.id}
                      type="button"
                      whileTap={disabled ? undefined : { scale: 0.98 }}
                      onClick={() => !disabled && toggleAccount(a)}
                      aria-pressed={on}
                      disabled={disabled}
                      className={clsx(
                        "flex items-center gap-3 rounded-xl border p-3 text-left transition-all",
                        on ? "border-accent bg-accent-soft/60 ring-1 ring-accent" : "border-border hover:border-border-strong hover:bg-surface-2",
                        disabled && "cursor-not-allowed opacity-60",
                      )}
                    >
                      <AccountAvatar platform={a.platform} name={a.name} avatarUrl={a.avatarUrl} size={36} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{a.name}</p>
                        <p className="truncate text-[12px] text-muted">
                          {disabled ? (
                            <span className="text-danger">Needs reconnecting</span>
                          ) : (
                            <>
                              {PLATFORMS[a.platform].name}
                              {a.username ? ` · ${a.username.startsWith("@") ? a.username : "@" + a.username}` : ""}
                            </>
                          )}
                        </p>
                      </div>
                      <span
                        className={clsx(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors",
                          on ? "border-accent bg-accent text-white" : "border-border-strong",
                        )}
                      >
                        {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            )}
          </Section>

          {selectedPlatforms.length > 0 && (
            <Section
              step={4}
              title="Customize per platform"
              description={customize ? "Edit the caption for individual platforms. Leave blank to use the main caption." : "Optional. Same caption everywhere by default."}
              action={<Switch checked={customize} onChange={setCustomize} label="Customize per platform" />}
            >
              <AnimatePresence initial={false}>
                {(customize || selectedPlatforms.some((p) => PLATFORMS[p].hasTitle)) && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                    <div className="-mx-1 mb-4 flex gap-1 overflow-x-auto px-1 pb-1 scrollbar-thin">
                      {customTabs.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setActiveTab(p)}
                          className={clsx(
                            "relative flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors",
                            tab === p ? "text-text" : "text-muted hover:text-text",
                          )}
                        >
                          {tab === p && <motion.span layoutId="custom-tab" className="absolute inset-0 rounded-lg bg-surface-2 ring-1 ring-border" />}
                          <span className="relative flex items-center gap-2">
                            <PlatformIcon platform={p} size="xs" />
                            {PLATFORMS[p].name}
                            {customize && overrides[p]?.trim() && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
                            {issues[p] && <span className="h-1.5 w-1.5 rounded-full bg-danger" />}
                          </span>
                        </button>
                      ))}
                    </div>
                    {tab && (customize || PLATFORMS[tab].hasTitle) && (
                      <div className="space-y-3">
                        {PLATFORMS[tab].hasTitle && (
                          <div>
                            <label className="label">{PLATFORMS[tab].name} title</label>
                            <input
                              value={titles[tab] ?? ""}
                              onChange={(e) => setTitles((t) => ({ ...t, [tab]: e.target.value }))}
                              maxLength={PLATFORMS[tab].maxTitle}
                              placeholder={(caption.split("\n").find((l) => l.trim()) || "Defaults to the first line of your caption").slice(0, 100)}
                              className="input"
                            />
                          </div>
                        )}
                        {customize && (
                          <div>
                            <div className="mb-1.5 flex items-center justify-between">
                              <label className="label mb-0">{PLATFORMS[tab].name} caption</label>
                              {overrides[tab] !== undefined && (
                                <button
                                  type="button"
                                  onClick={() => setOverrides((o) => {
                                    const n = { ...o };
                                    delete n[tab];
                                    return n;
                                  })}
                                  className="text-[12px] font-medium text-accent hover:underline"
                                >
                                  Reset to main caption
                                </button>
                              )}
                            </div>
                            <textarea
                              value={overrides[tab] ?? ""}
                              onChange={(e) => setOverrides((o) => ({ ...o, [tab]: e.target.value }))}
                              onFocus={() => overrides[tab] === undefined && caption && setOverrides((o) => ({ ...o, [tab]: caption }))}
                              rows={4}
                              placeholder={caption || "Uses the main caption"}
                              className="input resize-y leading-relaxed"
                            />
                            <p className="mt-1.5 text-right text-[12px] tabular-nums text-subtle">
                              {measureText(tab, textFor(tab))} / {PLATFORMS[tab].maxCaption} with hashtags and link
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </Section>
          )}

          <Section step={selectedPlatforms.length ? 5 : 4} title="When to publish">
            <div className="grid gap-2.5 sm:grid-cols-2">
              {(
                [
                  { id: "now", icon: Zap, title: "Publish now", body: "Goes out to all platforms immediately" },
                  { id: "schedule", icon: CalendarClock, title: "Schedule", body: "Pick a date and time" },
                ] as const
              ).map(({ id, icon: Icon, title, body }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMode(id)}
                  className={clsx(
                    "flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all",
                    mode === id ? "border-accent bg-accent-soft/60 ring-1 ring-accent" : "border-border hover:border-border-strong hover:bg-surface-2",
                  )}
                >
                  <Icon className={clsx("mt-0.5 h-5 w-5", mode === id ? "text-accent" : "text-subtle")} />
                  <div>
                    <p className="text-sm font-medium">{title}</p>
                    <p className="text-[12.5px] text-muted">{body}</p>
                  </div>
                </button>
              ))}
            </div>
            <AnimatePresence initial={false}>
              {mode === "schedule" && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                  <div className="pt-4">
                    <label className="label" htmlFor="when">
                      Date and time ({Intl.DateTimeFormat().resolvedOptions().timeZone})
                    </label>
                    <input id="when" type="datetime-local" value={scheduledAt} min={toLocalInput(Date.now())} onChange={(e) => setScheduledAt(e.target.value)} className="input sm:max-w-xs" />
                    {scheduleInvalid && <p className="mt-1.5 text-[12.5px] text-danger">Choose a time in the future.</p>}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Section>
        </div>

        {/* ───────── Right: preview + publish ───────── */}
        <div className="min-w-0">
          <div className="space-y-5 xl:sticky xl:top-10">
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
                  <Eye className="h-4 w-4 text-muted" /> Preview
                </h2>
                {selectedPlatforms.length > 1 && (
                  <div className="flex gap-1">
                    {selectedPlatforms.map((p) => (
                      <button
                        key={p}
                        onClick={() => setPreviewPlatform(p)}
                        className={clsx("rounded-lg p-1 transition", previewPlatform === p ? "bg-surface-2 ring-1 ring-border" : "opacity-50 hover:opacity-100")}
                        aria-label={`Preview on ${PLATFORMS[p].name}`}
                      >
                        <PlatformIcon platform={p} size="xs" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="bg-surface-2/40 p-5">
                {previewPlatform && previewAccount ? (
                  <AnimatePresence mode="wait">
                    <motion.div key={previewPlatform} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
                      <PostPreview
                        platform={previewPlatform}
                        name={previewAccount.name}
                        username={(previewAccount.username ?? "").replace(/^@/, "")}
                        avatarUrl={previewAccount.avatarUrl}
                        text={textFor(previewPlatform)}
                        title={titles[previewPlatform]}
                        link={link}
                        media={previewMedia.map((m) => ({ url: m.previewUrl, mime: m.mime }))}
                      />
                    </motion.div>
                  </AnimatePresence>
                ) : (
                  <div className="flex flex-col items-center justify-center py-14 text-center">
                    <Sparkles className="mb-3 h-6 w-6 text-accent" />
                    <p className="text-sm font-medium">Select an account to preview</p>
                    <p className="mt-1 text-[13px] text-muted">See exactly how your post looks on each platform.</p>
                  </div>
                )}
              </div>
            </Card>

            {/* Issues */}
            <AnimatePresence>
              {(issueCount > 0 || Object.keys(serverIssues).length > 0) && (
                <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
                  <Card className="border-warning/40 p-4">
                    <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-warning">
                      <AlertTriangle className="h-4 w-4" /> Needs attention
                    </p>
                    <ul className="space-y-1.5">
                      {Object.entries({ ...serverIssues, ...issues }).map(([p, list]) =>
                        (list ?? []).map((msg, i) => (
                          <li key={p + i} className="flex items-start gap-2 text-[13px] text-muted">
                            <PlatformIcon platform={p as PlatformId} size="xs" className="mt-0.5" />
                            {msg}
                          </li>
                        )),
                      )}
                    </ul>
                  </Card>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Publish */}
            <Card className="p-5">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex -space-x-1.5">
                  {selectedPlatforms.length ? (
                    selectedPlatforms.map((p) => <PlatformIcon key={p} platform={p} size="sm" className="ring-2 ring-surface" />)
                  ) : (
                    <span className="text-[13px] text-muted">No platforms selected</span>
                  )}
                </div>
                {selected.length > 0 && (
                  <Badge tone="accent">
                    {selected.length} account{selected.length === 1 ? "" : "s"}
                  </Badge>
                )}
              </div>
              <motion.div whileHover={blocked ? undefined : { scale: 1.01 }} whileTap={blocked ? undefined : { scale: 0.985 }}>
                <Button
                  variant="primary"
                  size="lg"
                  onClick={submit}
                  loading={submitting}
                  disabled={blocked}
                  className={clsx("h-14 w-full text-base font-semibold uppercase tracking-wide", !blocked && "pulse-ring")}
                  icon={mode === "schedule" ? <CalendarClock className="h-5 w-5" /> : <Send className="h-5 w-5" />}
                >
                  {primaryLabel}
                </Button>
              </motion.div>
              <p className="mt-2.5 text-center text-[12.5px] text-muted">
                {blockReason ??
                  (mode === "schedule"
                    ? `Publishes ${formatDateTime(scheduleMs)}`
                    : `Publishes to ${selected.length} account${selected.length === 1 ? "" : "s"} at once`)}
              </p>
            </Card>
          </div>
        </div>
      </div>

      {/* Mobile sticky publish bar */}
      <div className="h-24 xl:hidden" />
      <div className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-20 border-t border-border bg-surface/90 px-4 py-3 backdrop-blur-xl lg:bottom-0 lg:left-64 xl:hidden">
        <Button
          variant="primary"
          size="lg"
          onClick={submit}
          loading={submitting}
          disabled={blocked}
          className="w-full font-semibold uppercase tracking-wide lg:mx-auto lg:max-w-md"
          icon={mode === "schedule" ? <CalendarClock className="h-5 w-5" /> : <Send className="h-5 w-5" />}
        >
          {primaryLabel}
          {selected.length > 0 && <span className="ml-1 rounded-md bg-white/20 px-1.5 text-[12px]">{selected.length}</span>}
        </Button>
        {blockReason && <p className="mt-1.5 flex items-center justify-center gap-1 text-[12px] text-muted"><ChevronDown className="h-3 w-3" />{blockReason}</p>}
      </div>

      <PublishProgress
        post={result}
        onClose={() => {
          setResult(null);
          reset();
        }}
        onNew={() => {
          setResult(null);
          reset();
        }}
      />
    </>
  );
}

