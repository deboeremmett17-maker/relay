import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, env } from "./env";
import { hmac, safeEqual } from "./crypto";
import type { MediaRow } from "./repo";

export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

export const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);

export const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

export function mediaFilePath(m: MediaRow) {
  // Stored paths are relative to UPLOAD_DIR; never trust them to escape it.
  const p = path.resolve(UPLOAD_DIR, path.basename(m.path));
  if (!p.startsWith(UPLOAD_DIR + path.sep)) throw new Error("Invalid media path");
  return p;
}

/**
 * A time-limited public URL platforms can fetch media from
 * (Instagram, TikTok photo posts). Signed so media is not enumerable.
 */
export function signedMediaUrl(m: MediaRow, ttlMs = 1000 * 60 * 60 * 24) {
  const exp = Date.now() + ttlMs;
  const sig = hmac(`media.${m.id}.${exp}`);
  return `${env.appUrl}/api/media/${m.id}/${exp}/${sig}.${EXT[m.mime] ?? "bin"}`;
}

export function verifyMediaSignature(id: string, exp: string, sig: string) {
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  return safeEqual(hmac(`media.${id}.${exp}`), sig);
}

export async function readMedia(m: MediaRow): Promise<Buffer> {
  return fs.promises.readFile(mediaFilePath(m));
}

export async function readMediaRange(m: MediaRow, start: number, endInclusive: number): Promise<Buffer> {
  const fh = await fs.promises.open(mediaFilePath(m), "r");
  try {
    const len = endInclusive - start + 1;
    const buf = Buffer.alloc(len);
    const { bytesRead } = await fh.read(buf, 0, len, start);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

export const isVideo = (m: { mime: string }) => m.mime.startsWith("video/");
export const isImage = (m: { mime: string }) => m.mime.startsWith("image/");
