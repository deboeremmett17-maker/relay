export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.RELAY_DISABLE_SCHEDULER !== "true") {
    const { startScheduler } = await import("./lib/scheduler");
    startScheduler();
  }
}
