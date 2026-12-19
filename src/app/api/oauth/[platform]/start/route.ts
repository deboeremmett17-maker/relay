import { NextResponse } from "next/server";
import { env, redirectUri } from "@/lib/env";
import { pkcePair, randomId } from "@/lib/crypto";
import { connectMode, demoProfile, getProvider } from "@/lib/platforms";
import { isPlatformId, PLATFORMS } from "@/lib/platforms/meta";
import { saveOAuthState, upsertAccount } from "@/lib/repo";

const back = (q: Record<string, string>) => NextResponse.redirect(`${env.appUrl}/accounts?${new URLSearchParams(q)}`);

export async function GET(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  if (!isPlatformId(platform)) return back({ error: "Unknown platform" });
  const mode = connectMode(platform);

  if (mode === "unavailable") {
    const [a, b] = PLATFORMS[platform].envVars;
    return back({ error: `${PLATFORMS[platform].name} isn't configured. Set ${a} and ${b} on the server.` });
  }

  if (mode === "demo") {
    const p = demoProfile(platform);
    upsertAccount({ ...p, platform, isDemo: true });
    return back({ connected: platform, demo: "1" });
  }

  const provider = getProvider(platform);
  const state = randomId(24);
  const { verifier, challenge } = pkcePair();
  const reconnect = new URL(req.url).searchParams.get("reconnect");
  saveOAuthState(state, platform, verifier, reconnect);
  return NextResponse.redirect(provider.authUrl({ state, codeChallenge: challenge, redirectUri: redirectUri(platform) }));
}
