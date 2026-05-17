/**
 * In-memory schedule worker.
 *
 * Ticks every minute, finds approved ContentItems whose `scheduledFor` time
 * has passed, and dispatches them to the platform-specific publish stubs in
 * `lib/integrations/social.ts`. Successful publishes mark the item as
 * `published` and record the stub result (post id + timestamp) into
 * `metadata.publish.<platform>`.
 *
 * This is intentionally simple — no Redis, no BullMQ, no cross-process
 * coordination. The worker is bound to a single Next.js server process and
 * relies on SQLite as the source of truth.
 */

import { prisma } from "@/lib/db";
import { getPublisher } from "@/lib/integrations/social";

const TICK_MS = 60_000;

let timer: NodeJS.Timeout | null = null;
let running = false;
let started = false;

/**
 * Process a single due item: call the right publisher, mark the item as
 * `published`, and persist the publish result into metadata.
 */
async function publishOne(itemId: string): Promise<void> {
  const item = await prisma.contentItem.findUnique({ where: { id: itemId } });
  if (!item) return;
  if (item.status === "published") return;
  const publisher = getPublisher(item.platform);
  if (!publisher) {
    // Unknown platform — mark failed so it stops being retried every tick.
    await prisma.contentItem.update({
      where: { id: item.id },
      data: { status: "failed" },
    });
    return;
  }
  let meta: Record<string, unknown> = {};
  try {
    meta = JSON.parse(item.metadata || "{}");
  } catch {
    meta = {};
  }

  try {
    const result = await publisher({
      itemId: item.id,
      platform: item.platform as
        | "instagram"
        | "facebook"
        | "x"
        | "weibo"
        | "email",
      caption: item.copyText,
      hashtags: item.hashtags ?? undefined,
      imageUrl: item.imagePath,
      videoUrl: item.videoPath,
    });
    const publishMeta = (meta.publish as Record<string, unknown> | undefined) ?? {};
    publishMeta[item.platform] = result;
    meta.publish = publishMeta;
    await prisma.contentItem.update({
      where: { id: item.id },
      data: {
        status: "published",
        publishedAt: new Date(result.publishedAt),
        metadata: JSON.stringify(meta),
      },
    });
    // eslint-disable-next-line no-console
    console.log(
      `[scheduler] published ${item.platform}/${item.id} → ${result.postId}${
        result.stub ? " (stub)" : ""
      }`,
    );
  } catch (err) {
    // Don't change item status on transient publish failure — the next tick
    // will retry. Just log it.
    // eslint-disable-next-line no-console
    console.error(
      `[scheduler] publish failed for ${item.id}:`,
      (err as Error).message,
    );
  }
}

/**
 * Run a single tick: find all approved items whose scheduledFor is in the
 * past and dispatch each through the publish stubs.
 */
export async function tickOnce(now: Date = new Date()): Promise<{
  picked: number;
}> {
  const due = await prisma.contentItem.findMany({
    where: {
      scheduledFor: { lte: now, not: null },
      status: { in: ["approved", "ready"] },
    },
    select: { id: true },
    take: 50,
  });
  for (const row of due) {
    // Sequential publish keeps stub log output deterministic and avoids
    // hammering downstream APIs when the integrations go live.
    // eslint-disable-next-line no-await-in-loop
    await publishOne(row.id);
  }
  return { picked: due.length };
}

async function tickGuarded(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await tickOnce();
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("[scheduler] tick failed:", (e as Error).message);
  } finally {
    running = false;
  }
}

/** Start the worker. Idempotent — repeated calls are no-ops. */
export function startScheduleWorker(): void {
  if (started) return;
  started = true;
  // Fire one shortly after boot so newly-scheduled items don't need to wait
  // a full minute for the first tick.
  timer = setInterval(tickGuarded, TICK_MS);
  setTimeout(() => {
    void tickGuarded();
  }, 5_000).unref?.();
  if (timer && typeof timer.unref === "function") timer.unref();
  // eslint-disable-next-line no-console
  console.log("[scheduler] worker started (tick every 60s)");
}

/** Stop the worker (used in tests / graceful shutdown). */
export function stopScheduleWorker(): void {
  if (timer) clearInterval(timer);
  timer = null;
  started = false;
}

export function isScheduleWorkerRunning(): boolean {
  return started;
}
