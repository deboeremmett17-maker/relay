"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PlatformId } from "./platforms/meta";
import type { AccountDTO, MediaDTO, PostDTO, PostInput } from "./types";

export class ApiError extends Error {
  constructor(message: string, public status: number, public issues?: Record<string, string[]>) {
    super(message);
  }
}

export async function apiFetch<T>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json", ...rest.headers } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (res.status === 401 && typeof window !== "undefined" && !url.includes("/auth/")) {
    window.location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, res.status, data.issues);
  return data as T;
}

export type ConnectMode = "oauth" | "demo" | "unavailable";
export interface PlatformInfo {
  id: PlatformId;
  mode: ConnectMode;
  scopes: string[];
}

export function useAccounts() {
  const [accounts, setAccounts] = useState<AccountDTO[] | null>(null);
  const [platforms, setPlatforms] = useState<PlatformInfo[]>([]);
  const reload = useCallback(async () => {
    const d = await apiFetch<{ accounts: AccountDTO[]; platforms: PlatformInfo[] }>("/api/accounts");
    setAccounts(d.accounts);
    setPlatforms(d.platforms);
  }, []);
  useEffect(() => {
    reload().catch(() => setAccounts([]));
  }, [reload]);
  return { accounts, platforms, reload };
}

/** Loads posts and polls quickly while any of them is publishing. */
export function usePosts(range?: { from: number; to: number }) {
  const [posts, setPosts] = useState<PostDTO[] | null>(null);
  const key = range ? `${range.from}-${range.to}` : "all";
  const reload = useCallback(async () => {
    const q = range ? `?from=${range.from}&to=${range.to}` : "";
    const d = await apiFetch<{ posts: PostDTO[] }>(`/api/posts${q}`);
    setPosts(d.posts);
    return d.posts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let alive = true;
    const loop = async () => {
      try {
        const list = await reload();
        if (!alive) return;
        const busy = list.some((p) => p.status === "processing");
        const soonDue = list.some((p) => p.status === "scheduled" && p.scheduledAt && p.scheduledAt - Date.now() < 60_000);
        timer.current = setTimeout(loop, busy ? 1500 : soonDue ? 5000 : 20000);
      } catch {
        if (alive) timer.current = setTimeout(loop, 10000);
      }
    };
    loop();
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [reload]);
  return { posts, reload, setPosts };
}

export function uploadFile(file: File, onProgress: (pct: number) => void): { promise: Promise<MediaDTO>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<MediaDTO>((resolve, reject) => {
    xhr.open("POST", "/api/media");
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let data: any = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.error || `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.onabort = () => reject(new Error("Upload cancelled"));
    xhr.send(file);
  });
  return { promise, abort: () => xhr.abort() };
}

export const createPost = (input: PostInput) => apiFetch<{ post: PostDTO }>("/api/posts", { method: "POST", json: input });
export const updatePost = (id: string, input: Partial<PostInput> | { publishNow: true } | { scheduledAt: number }) =>
  apiFetch<{ post: PostDTO }>(`/api/posts/${id}`, { method: "PATCH", json: input });
export const deletePost = (id: string) => apiFetch(`/api/posts/${id}`, { method: "DELETE" });
export const retryPost = (id: string, targetIds?: string[]) =>
  apiFetch<{ post: PostDTO }>(`/api/posts/${id}/retry`, { method: "POST", json: targetIds ? { targetIds } : {} });
export const getPost = (id: string) => apiFetch<{ post: PostDTO }>(`/api/posts/${id}`);
