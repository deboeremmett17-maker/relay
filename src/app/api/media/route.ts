import fs from "node:fs";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { NextResponse } from "next/server";
import { ensureDataDirs, env } from "@/lib/env";
import { jsonError } from "@/lib/auth";
import { randomId } from "@/lib/crypto";
import { ALLOWED_MIME, EXT, UPLOAD_DIR } from "@/lib/media";
import { insertMedia, mediaDTO, getMedia } from "@/lib/repo";

/**
 * Upload one file as the raw request body (streamed to disk, so large videos
 * don't sit in memory). Headers: Content-Type, X-Filename.
 */
export async function POST(req: Request) {
  const mime = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_MIME.has(mime)) return jsonError(`Unsupported file type: ${mime || "unknown"}. Use JPG, PNG, WebP, GIF, MP4, MOV or WebM.`, 415);
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > env.maxUploadBytes) return jsonError(`File is larger than ${Math.round(env.maxUploadBytes / 1048576)} MB.`, 413);
  if (!req.body) return jsonError("Empty upload.");

  ensureDataDirs();
  const id = randomId(16);
  const file = `${id}.${EXT[mime]}`;
  const dest = path.join(/* turbopackIgnore: true */ UPLOAD_DIR, file);
  let size = 0;
  const limit = env.maxUploadBytes;
  const counter = new Transform({
    transform(chunk, _enc, cb) {
      size += chunk.length;
      if (size > limit) cb(new Error("too-large"));
      else cb(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(req.body as any), counter, fs.createWriteStream(dest, { mode: 0o600 }));
  } catch (e) {
    await fs.promises.rm(dest, { force: true });
    if ((e as Error).message === "too-large") return jsonError("File is too large.", 413);
    return jsonError("Upload was interrupted.", 400);
  }
  if (size === 0) {
    await fs.promises.rm(dest, { force: true });
    return jsonError("Empty upload.");
  }
  const rawName = decodeURIComponent(req.headers.get("x-filename") || file);
  const filename = rawName.replace(/[^\w.\- ()]/g, "_").slice(0, 120) || file;
  insertMedia({ id, filename, mime, size, path: file });
  return NextResponse.json(mediaDTO(getMedia(id)!), { status: 201 });
}
