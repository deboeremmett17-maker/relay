import { NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { deleteAccount, getAccount, updateAccountSettings } from "@/lib/repo";

type Ctx = { params: Promise<{ id: string }> };

/** Update account settings: Pinterest board, TikTok privacy level, YouTube visibility. */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const acc = getAccount(id);
  if (!acc) return jsonError("Account not found", 404);
  const body = (await req.json().catch(() => ({}))) as { boardId?: string; privacy?: string };
  const settings = { ...acc.settings };
  if (body.boardId !== undefined) {
    const boards = (acc.meta.boards as { id: string }[] | undefined) ?? [];
    if (!boards.some((b) => b.id === body.boardId)) return jsonError("Unknown board.", 422);
    settings.boardId = body.boardId;
  }
  if (body.privacy !== undefined) {
    const allowed =
      acc.platform === "youtube"
        ? ["public", "unlisted", "private"]
        : ((acc.meta.privacyLevels as string[] | undefined) ?? []);
    if (!allowed.includes(body.privacy)) return jsonError("That visibility isn't available for this account.", 422);
    settings.privacy = body.privacy;
  }
  updateAccountSettings(id, settings);
  return NextResponse.json({ ok: true, settings });
}

/** Disconnect: deletes the stored tokens. Past posts keep their history. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!getAccount(id)) return jsonError("Account not found", 404);
  deleteAccount(id);
  return NextResponse.json({ ok: true });
}
