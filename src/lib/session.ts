// Session cookies, signed with HMAC-SHA256 via Web Crypto so the same code
// runs in the proxy and in route handlers.

export const SESSION_COOKIE = "relay_session";
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;

const enc = new TextEncoder();

async function key(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

function b64url(buf: ArrayBuffer) {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function createSessionToken(secret: string, ttl = SESSION_TTL_MS) {
  const exp = String(Date.now() + ttl);
  const sig = b64url(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(`session.${exp}`)));
  return `${exp}.${sig}`;
}

export async function verifySessionToken(secret: string, token: string | undefined | null) {
  if (!token) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  const expected = b64url(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(`session.${exp}`)));
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}
