import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "@/lib/crypto";
import { createSessionToken, verifySessionToken } from "@/lib/session";
import { signedMediaUrl, verifyMediaSignature } from "@/lib/media";

describe("token encryption", () => {
  it("round-trips and does not store plaintext", () => {
    const enc = encrypt("secret-token");
    expect(enc).not.toContain("secret-token");
    expect(decrypt(enc)).toBe("secret-token");
  });
  it("detects tampering", () => {
    const enc = encrypt("secret-token");
    const parts = enc.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decrypt(parts.join("."))).toThrow();
  });
});

describe("sessions", () => {
  const secret = "x".repeat(40);
  it("accepts valid tokens and rejects forged or expired ones", async () => {
    const t = await createSessionToken(secret);
    expect(await verifySessionToken(secret, t)).toBe(true);
    expect(await verifySessionToken("y".repeat(40), t)).toBe(false);
    expect(await verifySessionToken(secret, `${Date.now() + 99999999}.forged`)).toBe(false);
    expect(await verifySessionToken(secret, await createSessionToken(secret, -1000))).toBe(false);
  });
});

describe("signed media URLs", () => {
  it("verify only with the right signature and before expiry", () => {
    const url = signedMediaUrl({ id: "abc", mime: "image/png", filename: "a.png", size: 1, path: "abc.png", created_at: 0 });
    const [, id, exp, sigExt] = new URL(url).pathname.match(/\/api\/media\/([^/]+)\/(\d+)\/(.+)$/)!;
    const sig = sigExt.replace(/\.png$/, "");
    expect(verifyMediaSignature(id, exp, sig)).toBe(true);
    expect(verifyMediaSignature("other", exp, sig)).toBe(false);
    expect(verifyMediaSignature(id, String(Date.now() - 1), sig)).toBe(false);
  });
});
