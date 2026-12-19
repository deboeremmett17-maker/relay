import { NextResponse } from "next/server";
import { env, redirectUri } from "@/lib/env";
import { getProvider } from "@/lib/platforms";
import { isPlatformId, PLATFORMS } from "@/lib/platforms/meta";
import { consumeOAuthState, upsertAccount } from "@/lib/repo";

const back = (q: Record<string, string>) => NextResponse.redirect(`${env.appUrl}/accounts?${new URLSearchParams(q)}`);

export async function GET(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  if (!isPlatformId(platform)) return back({ error: "Unknown platform" });
  const name = PLATFORMS[platform].name;
  const url = new URL(req.url);

  const denied = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (denied) return back({ error: `${name} connection was cancelled: ${denied}` });

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return back({ error: `${name} didn't return an authorization code.` });
  const saved = consumeOAuthState(state, platform);
  if (!saved) return back({ error: "The sign-in link expired or was already used. Please try again." });

  try {
    const profiles = await getProvider(platform).connect({
      code,
      codeVerifier: saved.verifier,
      redirectUri: redirectUri(platform),
    });
    for (const p of profiles) upsertAccount({ ...p, platform, isDemo: false });
    return back({ connected: platform, count: String(profiles.length) });
  } catch (e) {
    console.error(`[relay] ${platform} connect failed:`, e);
    return back({ error: `Couldn't connect ${name}: ${(e as Error).message}` });
  }
}
