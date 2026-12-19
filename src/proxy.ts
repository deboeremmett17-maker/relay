import { NextResponse, type NextRequest } from "next/server";
import { env } from "./lib/env";
import { SESSION_COOKIE, verifySessionToken } from "./lib/session";

// Everything requires a session except the login page, login API, the
// signed media URLs platforms fetch from, and the secret-protected cron hook.
const PUBLIC = [/^\/login$/, /^\/api\/auth\/login$/, /^\/api\/media\/[^/]+\/\d+\/[^/]+$/, /^\/api\/cron$/];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((re) => re.test(pathname))) return NextResponse.next();
  const ok = await verifySessionToken(env.appSecret, req.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
