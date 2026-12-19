import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { claimPost, createPost, getPost, upsertAccount, getAccount } from "@/lib/repo";
import { runPost, startPublishing, type PublishFn } from "@/lib/publisher";
import type { PlatformId } from "@/lib/platforms/meta";

function account(platform: PlatformId) {
  const id = upsertAccount({ platform, externalId: `${platform}-1`, name: platform, accessToken: "tok", scopes: [], isDemo: false });
  return getAccount(id)!;
}

function makePost() {
  const accs = [account("facebook"), account("x"), account("linkedin")];
  const id = createPost(
    { caption: "hello", hashtags: [], link: "", mediaIds: [], options: {}, targets: accs.map((a) => ({ accountId: a.id, captionOverride: null })), scheduledAt: null },
    accs,
  );
  return id;
}

beforeEach(() => {
  db().exec("DELETE FROM post_targets; DELETE FROM posts; DELETE FROM accounts;");
});

describe("publishing", () => {
  it("keeps successful platforms when one fails, and marks the post partial", async () => {
    const id = makePost();
    const calls: string[] = [];
    const publish: PublishFn = async (ctx) => {
      calls.push(ctx.account.platform);
      if (ctx.account.platform === "x") throw new Error("boom");
      return { externalId: "1", url: "https://example.com/1" };
    };
    await runPost(id, { publish });
    const post = getPost(id)!;
    expect(calls.sort()).toEqual(["facebook", "linkedin", "x"]);
    expect(post.status).toBe("partial");
    expect(post.targets.find((t) => t.platform === "x")!.status).toBe("failed");
    expect(post.targets.find((t) => t.platform === "facebook")!.status).toBe("published");
  });

  it("retry only re-sends failed platforms", async () => {
    const id = makePost();
    await runPost(id, {
      publish: async (ctx) => {
        if (ctx.account.platform === "x") throw new Error("rate limited");
        return { externalId: "1", url: null };
      },
    });
    const calls: string[] = [];
    const job = startPublishing(id, ["failed", "partial"], {
      publish: async (ctx) => {
        calls.push(ctx.account.platform);
        return { externalId: "2", url: null };
      },
    });
    expect(job).not.toBe(false);
    await job;
    expect(calls).toEqual(["x"]);
    const post = getPost(id)!;
    expect(post.status).toBe("published");
    expect(post.targets.find((t) => t.platform === "x")!.attempts).toBe(2);
    expect(post.targets.find((t) => t.platform === "facebook")!.attempts).toBe(1);
  });

  it("marks the post failed when every platform fails", async () => {
    const id = makePost();
    await runPost(id, { publish: async () => Promise.reject(new Error("down")) });
    expect(getPost(id)!.status).toBe("failed");
  });

  it("claims a post only once", () => {
    const id = makePost();
    db().prepare("UPDATE posts SET status='scheduled' WHERE id=?").run(id);
    expect(claimPost(id, ["scheduled"])).toBe(true);
    expect(claimPost(id, ["scheduled"])).toBe(false);
  });

  it("fails a target whose account was disconnected, without affecting others", async () => {
    const id = makePost();
    const x = getPost(id)!.targets.find((t) => t.platform === "x")!;
    db().prepare("DELETE FROM accounts WHERE id=?").run(x.account_id);
    await runPost(id, { publish: async () => ({ externalId: "1", url: null }) });
    const post = getPost(id)!;
    expect(post.targets.find((t) => t.platform === "x")!.error).toMatch(/disconnected/);
    expect(post.status).toBe("partial");
  });
});
