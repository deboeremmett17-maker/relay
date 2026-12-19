import { after, NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { parsePostInput } from "@/lib/post-input";
import { runPost } from "@/lib/publisher";
import { createPost, getPostDTO, listPostDTOs } from "@/lib/repo";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const posts = listPostDTOs(from && to ? { from: Number(from), to: Number(to) } : {});
  return NextResponse.json({ posts });
}

export async function POST(req: Request) {
  const parsed = parsePostInput(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error, issues: parsed.issues }, { status: 422 });
  const id = createPost(parsed.input, parsed.accounts);
  if (!parsed.input.scheduledAt) {
    // Publish in the background; the client polls the post for live per-platform status.
    after(() => runPost(id).catch((e) => console.error("[relay] publish failed", e)));
  }
  const post = getPostDTO(id);
  if (!post) return jsonError("Post could not be created", 500);
  return NextResponse.json({ post }, { status: 201 });
}
