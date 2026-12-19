import "server-only";
import fs from "node:fs";
import { Readable } from "node:stream";
import { mediaFilePath } from "./media";
import type { MediaRow } from "./repo";

/** Streams a media file with HTTP Range support (needed for video seeking). */
export function serveMedia(m: MediaRow, req: Request) {
  const file = mediaFilePath(m);
  const range = req.headers.get("range");
  const headers: Record<string, string> = {
    "Content-Type": m.mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  };
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (match && (match[1] || match[2])) {
    let start = match[1] ? Number(match[1]) : m.size - Number(match[2]);
    let end = match[1] && match[2] ? Number(match[2]) : m.size - 1;
    start = Math.max(0, start);
    end = Math.min(end, m.size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${m.size}` } });
    const stream = Readable.toWeb(fs.createReadStream(file, { start, end })) as ReadableStream;
    return new Response(stream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${m.size}`, "Content-Length": String(end - start + 1) },
    });
  }
  const stream = Readable.toWeb(fs.createReadStream(file)) as ReadableStream;
  return new Response(stream, { headers: { ...headers, "Content-Length": String(m.size) } });
}
