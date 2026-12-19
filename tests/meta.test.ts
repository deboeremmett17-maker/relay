import { describe, expect, it } from "vitest";
import { buildText, measureText, validateForPlatform } from "@/lib/platforms/meta";
import { toLittleText } from "@/lib/platforms/linkedin";
import { tiktokChunks } from "@/lib/platforms/tiktok";

const input = { caption: "Launch day!", hashtags: ["launch", "#design"], link: "https://example.com/new" };
const img = { mime: "image/jpeg" };
const vid = { mime: "video/mp4" };

describe("buildText", () => {
  it("appends link and hashtags to the shared caption", () => {
    expect(buildText("x", input)).toBe("Launch day!\n\nhttps://example.com/new\n\n#launch #design");
  });
  it("uses the override instead of the caption, still adding hashtags", () => {
    expect(buildText("instagram", input, "Custom IG")).toBe("Custom IG\n\nhttps://example.com/new\n\n#launch #design");
  });
  it("keeps the link out of the text on Pinterest, where it is a separate field", () => {
    expect(buildText("pinterest", input)).toBe("Launch day!\n\n#launch #design");
  });
  it("does not duplicate hashtags already in the caption", () => {
    expect(buildText("facebook", { ...input, caption: "Hi #launch" })).toBe("Hi #launch\n\nhttps://example.com/new\n\n#design");
  });
});

describe("measureText", () => {
  it("counts every URL as 23 characters on X", () => {
    expect(measureText("x", "hi https://a-very-long-domain.example.com/path/to/thing")).toBe(3 + 23);
  });
});

describe("validateForPlatform", () => {
  it("requires media where the platform does", () => {
    expect(validateForPlatform("instagram", "hi", [])).toHaveLength(1);
    expect(validateForPlatform("facebook", "hi", [])).toHaveLength(0);
  });
  it("rejects images on YouTube", () => {
    expect(validateForPlatform("youtube", "hi", [img]).join()).toMatch(/only accepts video/);
    expect(validateForPlatform("youtube", "hi", [vid])).toHaveLength(0);
  });
  it("enforces X's character limit", () => {
    expect(validateForPlatform("x", "a".repeat(281), []).join()).toMatch(/1 characters over/);
  });
  it("rejects too many images on X", () => {
    expect(validateForPlatform("x", "hi", [img, img, img, img, img]).join()).toMatch(/up to 4/);
  });
});

describe("LinkedIn little text", () => {
  it("escapes reserved characters and keeps hashtags", () => {
    expect(toLittleText("Hello (world) #launch")).toBe("Hello \\(world\\) {hashtag|\\#|launch}");
  });
});

describe("TikTok chunking", () => {
  it("uploads small files in one chunk", () => {
    expect(tiktokChunks(10 * 1024 * 1024)).toEqual({ chunkSize: 10 * 1024 * 1024, count: 1 });
  });
  it("splits large files and lets the last chunk absorb the remainder", () => {
    const size = 105 * 1024 * 1024;
    const { chunkSize, count } = tiktokChunks(size);
    expect(count).toBe(10);
    expect(size - chunkSize * (count - 1)).toBeLessThanOrEqual(128 * 1024 * 1024);
  });
});
