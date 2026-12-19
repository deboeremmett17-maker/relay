import { jsonError } from "@/lib/auth";
import { verifyMediaSignature } from "@/lib/media";
import { getMedia } from "@/lib/repo";
import { serveMedia } from "@/lib/serve-media";

// Public, signed, expiring media URL that Instagram/TikTok fetch from.
export async function GET(req: Request, { params }: { params: Promise<{ id: string; exp: string; sig: string }> }) {
  const { id, exp, sig } = await params;
  const signature = sig.replace(/\.[a-z0-9]+$/i, "");
  if (!verifyMediaSignature(id, exp, signature)) return jsonError("Link expired or invalid", 403);
  const m = getMedia(id);
  if (!m) return jsonError("Not found", 404);
  return serveMedia(m, req);
}
