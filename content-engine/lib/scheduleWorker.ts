/**
 * In-memory schedule worker.
 *
 * Each tick does two things:
 *   1. Dispatch: find approved/ready ContentItems whose `scheduledFor` has
 *      passed and that have no active PublishJob, and dispatch them through
 *      the publish service (`publishItem`). upload-post posts are asynchronous,
 *      so dispatch creates a PublishJob in `queued`/`processing`.
 *   2. Reconcile: poll every pending upload-post PublishJob via the status
 *      endpoint and mark the item `published`/`failed` accordingly.
 *
 * This is intentionally simple — no Redis, no BullMQ, no cross-process
 * coordination. The worker is bound to a single Next.js server process and
 * relies on SQLite as the source of truth.
 */

import { prisma } from "@/lib/db";
import { publishItem, reconcilePendingJobs } from "@/lib/integrations/publishService";
import { isPublishablePlatform, UPLOAD_POST_PLATFORMS } from "@/lib/integrations/platforms";
import { isUploadPostStubMode } from "@/lib/integrations/uploadPost";

const TICK_MS = 60_000;

let timer: NodeJS.Timeout | null = null;
let running = false;
let started = false;

/**
 * Dispatch a single due item through the publish service. Items with an
 * unknown platform are marked failed so they stop being retried every tick.
 */
async function dispatchOne(itemId: string): Promise<void> {
  const item = await prisma.contentItem.findUnique({ where: { id: itemId } });
  if (!item) return;
  if (item.status === "published") return;

  if (!isPublishablePlatform(item.platform)) {
    await prisma.contentItem.update({
      where: { id: item.id },
      data: { status: "failed" },
    });
    return;
  }

  try {
    const summary = await publishItem(item.id);
    // eslint-disable-next-line no-console
    console.log(
      `[scheduler] dispatched ${item.platform}/${item.id} → ${summary.status}` +
        (summary.stub ? " (stub)" : ""),
    );
  } catch (err) {
    // Hard dispatch error (e.g. no connected account, unreachable media URL):
    // mark the item failed so we don't hammer the API every tick.
    // eslint-disable-next-line no-console
    console.error(`[scheduler] dispatch failed for ${item.id}:`, (err as Error).message);
    let meta: Record<string, unknown> = {};
    try {
      meta = JSON.parse(item.metadata || "{}");
    } catch {
      meta = {};
    }
    const publishMeta = (meta.publish as Record<string, unknown> | undefined) ?? {};
    publishMeta[item.platform] = {
      error: (err as Error).message,
      failedAt: new Date().toISOString(),
    };
    meta.publish = publishMeta;
    await prisma.contentItem.update({
      where: { id: item.id },
      data: { status: "failed", metadata: JSON.stringify(meta) },
    });
  }
}

/**
 * Run a single tick: reconcile pending jobs, then dispatch newly-due items.
 */
export async function tickOnce(now: Date = new Date()): Promise<{
  picked: number;
  reconciled: { checked: number; published: number; failed: number };
}> {
  // 1. Reconcile in-flight upload-post jobs first.
  const reconciled = await reconcilePendingJobs();

  // 2. Dispatch items that need to go out, skipping any with an active job:
  //    - any platform whose scheduledFor has passed → publish now, and
  //    - (live mode only) upload-post items scheduled for the future → hand off
  //      early so they land in upload-post's own calendar with a `scheduled_date`
  //      and await their slot there. In stub/dev we keep the publish-when-due
  //      behaviour so the calendar reads naturally offline.
  const scheduleOr: Array<Record<string, unknown>> = [{ scheduledFor: { lte: now } }];
  if (!isUploadPostStubMode()) {
    scheduleOr.push({ platform: { in: [...UPLOAD_POST_PLATFORMS] } });
  }
  const due = await prisma.contentItem.findMany({
    where: {
      scheduledFor: { not: null },
      status: { in: ["approved", "ready"] },
      publishJobs: { none: { status: { in: ["queued", "processing", "published"] } } },
      OR: scheduleOr,
    },
    select: { id: true },
    take: 50,
  });
  for (const row of due) {
    // Sequential dispatch keeps log output deterministic and avoids hammering
    // the upload-post API.
    // eslint-disable-next-line no-await-in-loop
    await dispatchOne(row.id);
  }
  return { picked: due.length, reconciled };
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
