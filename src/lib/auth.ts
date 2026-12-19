import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { env } from "./env";
import { SESSION_COOKIE, verifySessionToken } from "./session";

export async function isAuthenticated() {
  const jar = await cookies();
  return verifySessionToken(env.appSecret, jar.get(SESSION_COOKIE)?.value);
}

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
