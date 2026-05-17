/**
 * Next.js instrumentation hook — runs once per server process at startup.
 * We use it to bootstrap the cron scheduler that registers active workflows
 * with a `schedule` value. Only runs on the Node.js runtime; edge / browser
 * runtimes skip this entirely.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Skip during `next build` so build-time prerender doesn't spin up cron.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.DISABLE_CRON === "1") return;

  try {
    const { bootstrapCron } = await import("@/lib/cron");
    await bootstrapCron();
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("[instrumentation] cron bootstrap failed:", (e as Error).message);
  }
}
