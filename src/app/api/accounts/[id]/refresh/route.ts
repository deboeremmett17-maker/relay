import { NextResponse } from "next/server";
import { jsonError } from "@/lib/auth";
import { getProvider } from "@/lib/platforms";
import { PLATFORMS } from "@/lib/platforms/meta";
import { getAccount, setAccountError, updateAccountMeta, updateAccountTokens } from "@/lib/repo";

/**
 * Refreshes an account's authorization and re-reads its options (boards, privacy levels).
 * When the platform can't refresh silently, returns { reconnect: true } so the UI starts OAuth again.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const acc = getAccount(id);
  if (!acc) return jsonError("Account not found", 404);
  if (acc.isDemo) {
    updateAccountTokens(id, { accessToken: acc.accessToken!, expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 60 });
    return NextResponse.json({ ok: true });
  }
  const provider = getProvider(acc.platform);
  if (!provider.refresh || !acc.refreshToken) return NextResponse.json({ reconnect: true });
  try {
    const t = await provider.refresh(acc);
    updateAccountTokens(id, t);
    if (provider.sync) updateAccountMeta(id, await provider.sync(getAccount(id)!));
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = `Refreshing ${PLATFORMS[acc.platform].name} failed: ${(e as Error).message}`;
    setAccountError(id, msg, "expired");
    return NextResponse.json({ reconnect: true, error: msg });
  }
}
