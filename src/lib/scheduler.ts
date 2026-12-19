import "server-only";
import { dueScheduledPostIds, recoverInterruptedTargets } from "./repo";
import { startPublishing } from "./publisher";

declare global {
  // eslint-disable-next-line no-var
  var __relaySchedulerStarted: boolean | undefined;
}

/** Starts publishing every scheduled post whose time has come. Safe to call concurrently. */
export async function runDuePosts() {
  const ids = dueScheduledPostIds(Date.now());
  const jobs = ids.map((id) => startPublishing(id, ["scheduled"])).filter((j): j is Promise<void> => j !== false);
  await Promise.allSettled(jobs);
  return ids.length;
}

/** In-process scheduler: checks for due posts every 15 seconds. */
export function startScheduler() {
  if (globalThis.__relaySchedulerStarted) return;
  globalThis.__relaySchedulerStarted = true;
  const recovered = recoverInterruptedTargets(0);
  if (recovered) console.warn(`[relay] marked ${recovered} interrupted publish(es) as failed`);
  const tick = () => {
    runDuePosts().catch((e) => console.error("[relay] scheduler tick failed:", e));
  };
  setInterval(tick, 15_000).unref?.();
  setTimeout(tick, 2_000);
  console.log("[relay] scheduler started");
}
