import "server-only";
import crypto from "node:crypto";
import { env } from "./env";

// AES-256-GCM key derived from the app secret, used only for token storage.
const KEY = crypto.hkdfSync("sha256", env.appSecret, "relay-token-salt", "relay-token-encryption", 32);

/** Encrypts a secret for storage. Output: v1.<iv>.<tag>.<ciphertext> (base64url). */
export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(KEY), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), ct.toString("base64url")].join(".");
}

export function decrypt(payload: string): string {
  const [v, iv, tag, ct] = payload.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Unrecognised encrypted token format");
  const decipher = crypto.createDecipheriv("aes-256-gcm", Buffer.from(KEY), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
}

export function encryptNullable(v: string | null | undefined) {
  return v ? encrypt(v) : null;
}

export function decryptNullable(v: string | null | undefined) {
  return v ? decrypt(v) : null;
}

export function hmac(data: string) {
  return crypto.createHmac("sha256", env.appSecret).update(data).digest("base64url");
}

export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function randomId(bytes = 16) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function pkcePair() {
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}
