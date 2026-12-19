import "server-only";

/** An error from a platform API, with a message suitable to show the user. */
export class PlatformError extends Error {
  constructor(
    message: string,
    public status?: number,
    /** True when the token is invalid/revoked and the user must reconnect. */
    public authError = false,
  ) {
    super(message);
    this.name = "PlatformError";
  }
}

function extractMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return typeof body === "string" && body ? body.slice(0, 500) : null;
  const b = body as Record<string, any>;
  return (
    b.error?.message ||
    b.error?.error_user_msg ||
    b.error_description ||
    (typeof b.error === "string" ? b.error : null) ||
    b.message ||
    b.detail ||
    b.title ||
    b.errors?.[0]?.message ||
    b.errors?.[0]?.detail ||
    null
  );
}

export interface RequestOptions extends Omit<RequestInit, "body"> {
  json?: unknown;
  form?: Record<string, string>;
  body?: BodyInit;
  token?: string;
  timeoutMs?: number;
}

export async function request(url: string, opts: RequestOptions = {}): Promise<Response> {
  const headers = new Headers(opts.headers);
  let body = opts.body;
  if (opts.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(opts.json);
  } else if (opts.form) {
    headers.set("Content-Type", "application/x-www-form-urlencoded");
    body = new URLSearchParams(opts.form).toString();
  }
  if (opts.token) headers.set("Authorization", `Bearer ${opts.token}`);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 120_000);
  try {
    return await fetch(url, { ...opts, headers, body, signal: ctrl.signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new PlatformError(`Request to ${new URL(url).host} timed out`);
    throw new PlatformError(`Network error reaching ${new URL(url).host}: ${(e as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}

/** Fetches JSON and throws a PlatformError with the API's own message on failure. */
export async function api<T = any>(url: string, opts: RequestOptions = {}): Promise<T> {
  const res = await request(url, opts);
  const text = await res.text();
  let data: unknown = text;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const msg = extractMessage(data) || `${res.status} ${res.statusText}`;
    throw new PlatformError(msg, res.status, res.status === 401);
  }
  return data as T;
}

export function basicAuth(id: string, secret: string) {
  return "Basic " + Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString("base64");
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Polls `check` until it returns a value, or throws after `timeoutMs`. */
export async function poll<T>(
  check: () => Promise<T | null>,
  { intervalMs = 3000, timeoutMs = 10 * 60_000, what = "processing" } = {},
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const v = await check();
    if (v !== null) return v;
    await sleep(intervalMs);
  }
  throw new PlatformError(`Timed out waiting for ${what}`);
}

export const expiresIn = (seconds: number | string | undefined | null) =>
  seconds ? Date.now() + Number(seconds) * 1000 : null;
