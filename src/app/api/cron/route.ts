import { after, NextResponse } from "next/server";
import { dueScheduledPostIds } from "@/lib/repo";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";
import { runDuePosts } from "@/lib/scheduler";

// Optional external trigger for scheduled posts (e.g. a platform cron or uptime pinger).
// Call with header  Authorization: Bearer <CRON_SECRET>.
export async function GET(req: Request) {
  const auth = req.headers.get("authorization") || "";
  if (!env.cronSecret || !safeEqual(auth, `Bearer ${env.cronSecret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const due = dueScheduledPostIds(Date.now()).length;
  after(() => runDuePosts().catch((e) => console.error("[relay] cron run failed", e)));
  return NextResponse.json({ due });
}
