import { after, NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { startPublishing } from "@/lib/publisher";
import { getPost, getPostDTO } from "@/lib/repo";

/**
 * Retries the failed platforms of a post. Platforms that already published
 * are skipped, so nothing is posted twice. Body (optional): { targetIds: string[] }.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const post = getPost(id);
  if (!post) return jsonError("Post not found", 404);
  const body = (await req.json().catch(() => ({}))) as { targetIds?: string[] };
  const failed = post.targets.filter((t) => t.status === "failed");
  const targetIds = Array.isArray(body.targetIds) ? failed.filter((t) => body.targetIds!.includes(t.id)).map((t) => t.id) : failed.map((t) => t.id);
  if (targetIds.length === 0) return jsonError("Nothing to retry: no failed platforms.", 409);
  const job = startPublishing(id, ["failed", "partial"], { onlyTargetIds: targetIds });
  if (job === false) return jsonError("This post is already being published.", 409);
  after(() => job.catch((e) => console.error("[relay] retry failed", e)));
  return NextResponse.json({ post: getPostDTO(id) });
}
