"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FlaskConical,
  KeyRound,
  Link2Off,
  Plus,
  RefreshCw,
  ShieldCheck,
  Unplug,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AccountAvatar, PlatformIcon } from "@/components/platform-icon";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, ConfirmModal, PageHeader, Skeleton } from "@/components/ui";
import { apiFetch, useAccounts, type PlatformInfo } from "@/lib/client";
import { formatDateTime, relativeTime } from "@/lib/format";
import { PLATFORM_IDS, PLATFORMS, type PlatformId } from "@/lib/platforms/meta";
import type { AccountDTO } from "@/lib/types";

const PRIVACY_LABEL: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "Everyone",
  MUTUAL_FOLLOW_FRIENDS: "Friends",
  FOLLOWER_OF_CREATOR: "Followers",
  SELF_ONLY: "Only me",
  public: "Public",
  unlisted: "Unlisted",
  private: "Private",
};

const shortScope = (s: string) => s.replace("https://www.googleapis.com/auth/", "");

function connect(platform: PlatformId, reconnectId?: string) {
  window.location.href = `/api/oauth/${platform}/start${reconnectId ? `?reconnect=${reconnectId}` : ""}`;
}

function AccountRow({ account, info, onChanged }: { account: AccountDTO; info?: PlatformInfo; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [showPerms, setShowPerms] = useState(false);
  const required = info?.scopes ?? [];
  const missing = account.isDemo ? [] : required.filter((s) => !account.scopes.includes(s) && !account.scopes.includes(shortScope(s)));
  const expiringSoon = account.expiresAt && !account.canRefresh && account.expiresAt - Date.now() < 7 * 86400_000 && account.expiresAt > Date.now();
  const status = account.status;

  async function refresh() {
    setBusy("refresh");
    try {
      const r = await apiFetch<{ ok?: boolean; reconnect?: boolean; error?: string }>(`/api/accounts/${account.id}/refresh`, { method: "POST" });
      if (r.reconnect) {
        if (info?.mode === "oauth") return connect(account.platform, account.id);
        toast.error("Reconnect required", r.error);
      } else toast.success("Authorization refreshed");
      onChanged();
    } catch (e) {
      toast.error("Refresh failed", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function disconnect() {
    setBusy("disconnect");
    try {
      await apiFetch(`/api/accounts/${account.id}`, { method: "DELETE" });
      toast.success(`${account.name} disconnected`, "Its tokens were deleted from Relay.");
      setConfirm(false);
      onChanged();
    } catch (e) {
      toast.error("Couldn't disconnect", (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function saveSetting(patch: { boardId?: string; privacy?: string }) {
    try {
      await apiFetch(`/api/accounts/${account.id}`, { method: "PATCH", json: patch });
      toast.success("Saved");
      onChanged();
    } catch (e) {
      toast.error("Couldn't save", (e as Error).message);
    }
  }

  const privacyOptions = account.platform === "youtube" ? ["public", "unlisted", "private"] : account.options.privacyLevels;

  return (
    <div className="rounded-xl border border-border bg-surface-2/40 p-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <AccountAvatar platform={account.platform} name={account.name} avatarUrl={account.avatarUrl} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-semibold">{account.name}</p>
            {status === "connected" ? (
              <Badge tone="success">
                <CheckCircle2 className="h-3 w-3" /> Connected
              </Badge>
            ) : status === "expired" ? (
              <Badge tone="warning">
                <KeyRound className="h-3 w-3" /> Expired
              </Badge>
            ) : (
              <Badge tone="danger">
                <AlertCircle className="h-3 w-3" /> Error
              </Badge>
            )}
            {account.isDemo && (
              <Badge tone="neutral">
                <FlaskConical className="h-3 w-3" /> Demo
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-[12.5px] text-muted">
            {account.username && `${account.username.startsWith("@") ? "" : "@"}${account.username} · `}
            {account.expiresAt
              ? account.canRefresh
                ? "Renews automatically"
                : account.expiresAt > Date.now()
                  ? `Access expires ${relativeTime(account.expiresAt)}`
                  : `Expired ${relativeTime(account.expiresAt)}`
              : "No expiry"}
          </p>
        </div>
        <div className="flex gap-1.5">
          {status === "connected" ? (
            <Button size="sm" variant="ghost" onClick={refresh} loading={busy === "refresh"} icon={<RefreshCw className="h-3.5 w-3.5" />}>
              Refresh
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              onClick={() => (account.canRefresh ? refresh() : connect(account.platform, account.id))}
              loading={busy === "refresh"}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Reconnect
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setConfirm(true)} icon={<Unplug className="h-3.5 w-3.5" />} className="hover:text-danger">
            <span className="hidden sm:inline">Disconnect</span>
          </Button>
        </div>
      </div>

      {account.lastError && status !== "connected" && (
        <div className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] leading-relaxed text-danger">
          {account.lastError}
          {account.lastErrorAt && <span className="opacity-70"> · {relativeTime(account.lastErrorAt)}</span>}
        </div>
      )}
      {expiringSoon && (
        <div className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-[12.5px] text-warning">
          {PLATFORMS[account.platform].name} doesn&apos;t allow silent renewal for this app. Reconnect before {formatDateTime(account.expiresAt!)} to avoid failed posts.
        </div>
      )}
      {missing.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning-soft px-3 py-2 text-[12.5px] text-warning">
          <span>Missing permission{missing.length > 1 ? "s" : ""}: {missing.map(shortScope).join(", ")}</span>
          {info?.mode === "oauth" && (
            <button onClick={() => connect(account.platform, account.id)} className="font-semibold underline">
              Grant access
            </button>
          )}
        </div>
      )}

      {(account.platform === "pinterest" || privacyOptions?.length) && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {account.platform === "pinterest" && (
            <div>
              <label className="label">Board for new Pins</label>
              <select className="input py-2" value={account.settings.boardId ?? ""} onChange={(e) => saveSetting({ boardId: e.target.value })}>
                {!account.settings.boardId && <option value="">Choose a board…</option>}
                {(account.options.boards ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {privacyOptions && privacyOptions.length > 0 && account.platform !== "pinterest" && (
            <div>
              <label className="label">Who can see new posts</label>
              <select
                className="input py-2"
                value={account.settings.privacy ?? (account.platform === "youtube" ? "public" : privacyOptions.includes("PUBLIC_TO_EVERYONE") ? "PUBLIC_TO_EVERYONE" : privacyOptions[0])}
                onChange={(e) => saveSetting({ privacy: e.target.value })}
              >
                {privacyOptions.map((p) => (
                  <option key={p} value={p}>
                    {PRIVACY_LABEL[p] ?? p}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      <button onClick={() => setShowPerms((s) => !s)} className="mt-3 flex items-center gap-1 text-[12px] font-medium text-muted hover:text-text">
        <ShieldCheck className="h-3.5 w-3.5" /> Permissions ({account.scopes.length})
        <ChevronDown className={clsx("h-3.5 w-3.5 transition-transform", showPerms && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {showPerms && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex flex-wrap gap-1.5 pt-2">
              {account.scopes.map((s) => (
                <code key={s} className="rounded-md bg-surface-3 px-1.5 py-0.5 font-mono text-[11px] text-muted">
                  {shortScope(s)}
                </code>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-subtle">
              To change permissions, revoke Relay in your {PLATFORMS[account.platform].name} settings, then reconnect and approve only what you want.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmModal
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={disconnect}
        loading={busy === "disconnect"}
        danger
        title={`Disconnect ${account.name}?`}
        confirmLabel="Disconnect"
        body={
          <>
            Relay will delete this account&apos;s access tokens. Scheduled posts that include it will fail on {PLATFORMS[account.platform].name} until you reconnect.
            {!account.isDemo && <> You can also remove Relay&apos;s access from your {PLATFORMS[account.platform].name} security settings.</>}
          </>
        }
      />
    </div>
  );
}

function AccountsInner() {
  const { accounts, platforms, reload } = useAccounts();
  const toast = useToast();
  const params = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const connected = params.get("connected");
    const error = params.get("error");
    if (connected && PLATFORMS[connected as PlatformId]) {
      const count = Number(params.get("count") || 1);
      toast.success(
        `${PLATFORMS[connected as PlatformId].name} connected`,
        params.get("demo") ? "Demo account: posts are simulated. Add API credentials to publish for real." : count > 1 ? `${count} accounts added.` : undefined,
      );
    }
    if (error) toast.error("Connection failed", error);
    if (connected || error) router.replace("/accounts");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const info = (id: PlatformId) => platforms.find((p) => p.id === id);
  const total = accounts?.length ?? 0;
  const needsAttention = (accounts ?? []).filter((a) => a.status !== "connected");
  const live = platforms.filter((p) => p.mode === "oauth").length;
  const demo = platforms.some((p) => p.mode === "demo");

  return (
    <>
      <PageHeader title="Accounts" description="Connect, refresh and manage the accounts Relay publishes to." />

      <div className="mb-6 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { label: "Connected accounts", value: accounts ? total : "–", tone: "text-text" },
          { label: "Need attention", value: accounts ? needsAttention.length : "–", tone: needsAttention.length ? "text-danger" : "text-text" },
          { label: "Platforms with live API keys", value: platforms.length ? `${live} / 7` : "–", tone: "text-text" },
        ].map((s) => (
          <Card key={s.label} className="px-3 py-3 sm:px-5 sm:py-4">
            <p className="text-[11.5px] font-medium leading-tight text-muted sm:text-[12.5px]">{s.label}</p>
            <p className={clsx("mt-1 text-xl sm:text-2xl font-semibold tabular-nums tracking-tight", s.tone)}>{s.value}</p>
          </Card>
        ))}
      </div>

      {demo && (
        <Card className="mb-6 flex items-start gap-3 border-accent/30 bg-accent-soft/40 p-4">
          <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
          <div className="text-[13.5px] leading-relaxed">
            <p className="font-medium">Demo mode is on for platforms without API credentials</p>
            <p className="text-muted">
              Connecting them adds a simulated account so you can try the whole workflow. Nothing is posted. To publish for real, create a developer app on each
              platform and add its client ID and secret to the server environment (see <code className="font-mono text-[12px]">.env.example</code>).
            </p>
          </div>
        </Card>
      )}

      {needsAttention.length > 0 && (
        <Card className="mb-6 border-danger/30 p-4">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-danger">
            <AlertCircle className="h-4 w-4" /> API connection errors
          </p>
          <ul className="space-y-1.5">
            {needsAttention.map((a) => (
              <li key={a.id} className="flex items-start gap-2 text-[13px] text-muted">
                <PlatformIcon platform={a.platform} size="xs" className="mt-0.5" />
                <span>
                  <span className="font-medium text-text">{a.name}:</span> {a.lastError ?? "Authorization expired. Reconnect to keep publishing."}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {PLATFORM_IDS.map((id, i) => {
          const meta = PLATFORMS[id];
          const pInfo = info(id);
          const list = (accounts ?? []).filter((a) => a.platform === id);
          return (
            <motion.div key={id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
              <Card className="h-full p-5">
                <div className="flex items-start gap-3.5">
                  <PlatformIcon platform={id} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[16px] font-semibold tracking-tight">{meta.name}</h2>
                      {pInfo?.mode === "oauth" && <Badge tone="success">Live API</Badge>}
                      {pInfo?.mode === "demo" && <Badge tone="accent">Demo</Badge>}
                      {pInfo?.mode === "unavailable" && (
                        <Badge tone="neutral">
                          <Link2Off className="h-3 w-3" /> Not configured
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-[13px] text-muted">
                      {list.length ? `${list.length} ${meta.accountNoun}${list.length > 1 ? "s" : ""} connected` : `Connect a ${meta.accountNoun}`}
                    </p>
                  </div>
                  {pInfo && pInfo.mode !== "unavailable" && (
                    <Button size="sm" variant={list.length ? "secondary" : "primary"} onClick={() => connect(id)} icon={<Plus className="h-3.5 w-3.5" />}>
                      {list.length ? "Add" : "Connect"}
                    </Button>
                  )}
                </div>

                {accounts === null ? (
                  <Skeleton className="mt-4 h-16" />
                ) : (
                  list.length > 0 && (
                    <div className="mt-4 space-y-2.5">
                      {list.map((a) => (
                        <AccountRow key={a.id} account={a} info={pInfo} onChanged={reload} />
                      ))}
                    </div>
                  )
                )}

                {pInfo?.mode === "unavailable" && (
                  <p className="mt-4 rounded-lg bg-surface-2 px-3 py-2.5 text-[12.5px] leading-relaxed text-muted">
                    Add <code className="font-mono">{meta.envVars[0]}</code> and <code className="font-mono">{meta.envVars[1]}</code> to the server environment to enable {meta.name}.
                  </p>
                )}

                <details className="group mt-4">
                  <summary className="flex cursor-pointer list-none items-center gap-1 text-[12px] font-medium text-subtle hover:text-muted">
                    <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" /> Platform notes
                  </summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-muted">
                    {meta.notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                  <a href={meta.docsUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent hover:underline">
                    API documentation <ExternalLink className="h-3 w-3" />
                  </a>
                </details>
              </Card>
            </motion.div>
          );
        })}
      </div>

      <Card className="mt-6 flex items-start gap-3 p-5">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
        <div className="text-[13px] leading-relaxed text-muted">
          <p className="font-medium text-text">How your credentials are protected</p>
          Accounts connect through each platform&apos;s official OAuth sign-in, so Relay never sees your passwords. Access tokens are encrypted with AES-256-GCM
          and stored only on the server. They never reach the browser, and API secrets live only in server environment variables.
        </div>
      </Card>
    </>
  );
}

export default function AccountsPage() {
  return (
    <Suspense>
      <AccountsInner />
    </Suspense>
  );
}
