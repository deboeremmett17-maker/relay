import { jsonError } from "@/lib/auth";
import { getMedia } from "@/lib/repo";
import { serveMedia } from "@/lib/serve-media";

// Authenticated media access for the app itself (the proxy requires a session).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = getMedia(id);
  if (!m) return jsonError("Not found", 404);
  return serveMedia(m, req);
}
