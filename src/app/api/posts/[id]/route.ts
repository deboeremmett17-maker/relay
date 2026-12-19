import { after, NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { parsePostInput } from "@/lib/post-input";
import { runPost, startPublishing } from "@/lib/publisher";
import { deletePost, getPost, getPostDTO, reschedulePost, updateScheduledPost } from "@/lib/repo";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const post = getPostDTO((await params).id);
  return post ? NextResponse.json({ post }) : jsonError("Post not found", 404);
}

/**
 * Edit a scheduled post. Bodies:
 *  { scheduledAt }        reschedule only (calendar drag-and-drop)
 *  { publishNow: true }   publish a scheduled post immediately
 *  full post input        replace content, targets and time
 */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const post = getPost(id);
  if (!post) return jsonError("Post not found", 404);
  if (post.status !== "scheduled") return jsonError("Only scheduled posts can be edited.", 409);
  const body = await req.json().catch(() => null);

  if (body?.publishNow === true) {
    const job = startPublishing(id, ["scheduled"]);
    if (job === false) return jsonError("This post is already being published.", 409);
    after(() => job.catch((e) => console.error("[relay] publish failed", e)));
    return NextResponse.json({ post: getPostDTO(id) });
  }

  if (body && Object.keys(body).length === 1 && "scheduledAt" in body) {
    const at = Number(body.scheduledAt);
    if (!Number.isFinite(at) || at < Date.now() - 60_000) return jsonError("Choose a time in the future.", 422);
    reschedulePost(id, at);
    return NextResponse.json({ post: getPostDTO(id) });
  }

  const parsed = parsePostInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error, issues: parsed.issues }, { status: 422 });
  updateScheduledPost(id, parsed.input, parsed.accounts);
  if (!parsed.input.scheduledAt) after(() => runPost(id).catch((e) => console.error("[relay] publish failed", e)));
  return NextResponse.json({ post: getPostDTO(id) });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const post = getPost(id);
  if (!post) return jsonError("Post not found", 404);
  if (post.status === "processing") return jsonError("Wait for publishing to finish before deleting.", 409);
  deletePost(id);
  return NextResponse.json({ ok: true });
}
