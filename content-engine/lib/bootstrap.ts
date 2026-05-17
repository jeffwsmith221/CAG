/**
 * Lazy server bootstrap. Imported from a Node-runtime API route (e.g.
 * /api/health) so the cron scheduler + schedule worker boot the first time
 * an admin lands on the app. We can't rely on `instrumentation.ts` for
 * this because it gets compiled into both the edge and node runtimes, and
 * dragging puppeteer/handlebars/node-cron through the edge bundler trips
 * "Module not found: 'fs'/'path'/'crypto'" errors.
 *
 * Single-process semantics are fine because the engine is designed to run
 * as one Next.js server (not a serverless fleet) — the dev server, the
 * `next start` server, and Replit's deployment all run a single process.
 */

let booted = false;
let bootingPromise: Promise<void> | null = null;

export async function ensureBootstrapped(): Promise<void> {
  if (booted) return;
  if (bootingPromise) return bootingPromise;
  bootingPromise = (async () => {
    if (process.env.NEXT_RUNTIME && process.env.NEXT_RUNTIME !== "nodejs") return;
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    if (process.env.DISABLE_CRON === "1") {
      booted = true;
      return;
    }
    try {
      const { bootstrapCron } = await import("@/lib/cron");
      await bootstrapCron();
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error("[bootstrap] cron failed:", (e as Error).message);
    }
    try {
      const { startScheduleWorker } = await import("@/lib/scheduleWorker");
      startScheduleWorker();
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error(
        "[bootstrap] schedule worker failed:",
        (e as Error).message,
      );
    }
    booted = true;
  })();
  return bootingPromise;
}
