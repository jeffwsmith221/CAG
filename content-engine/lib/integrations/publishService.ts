/**
 * Publish service — the single entry point for turning a persisted
 * ContentItem into real social posts.
 *
 * Routing:
 *   - upload-post platforms → upload-post API (async; tracked via PublishJob)
 *   - weibo / email         → legacy stub path (synchronous)
 *
 * Async-by-design: upload-post dispatches return a request_id and finish
 * later. We create a PublishJob in `processing`/`queued` and the schedule
 * worker reconciles it by polling the status endpoint. An item is only marked
 * `published` once its job actually succeeds — there is no silent fallback to a
 * fake success when DAIS01 is present.
 */

import type { ContentItem, PublishJob } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  isUploadPostPlatform,
  isSeparatePlatform,
  PLATFORM_LABELS,
} from "@/lib/integrations/platforms";
import { absoluteAssetUrl } from "@/lib/integrations/publicUrl";
import {
  getUploadStatus,
  isUploadPostStubMode,
  uploadPhotos,
  uploadText,
  uploadVideo,
  type UploadDispatchResult,
} from "@/lib/integrations/uploadPost";
import { publishSeparate, type PublishResult } from "@/lib/integrations/social";

export interface DispatchSummary {
  itemId: string;
  platform: string;
  provider: string;
  /** Terminal = resolved synchronously (stub/weibo/email). */
  terminal: boolean;
  status: "published" | "failed" | "processing" | "queued";
  postId: string | null;
  postUrl: string | null;
  stub: boolean;
  jobId: string;
  note?: string;
}

/** Resolve the active upload-post account for a platform (or null). */
async function activeAccount(platform: string) {
  return prisma.socialAccount.findFirst({
    where: { platform, active: true },
    orderBy: { createdAt: "asc" },
  });
}

const TEXT_ONLY_CAPABLE = new Set(["x", "linkedin", "facebook", "threads", "reddit", "bluesky"]);

// upload-post only ingests raster images (JPEG/PNG/GIF/WebP) and standard video
// containers. Anything else (e.g. an SVG) is silently rejected by the networks,
// so we fail loudly before dispatch when publishing for real.
const ACCEPTED_IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp"]);
const ACCEPTED_VIDEO_EXT = new Set([".mp4", ".mov", ".webm"]);

function mediaExtension(url: string): string {
  const clean = url.split("?")[0].split("#")[0];
  const dot = clean.lastIndexOf(".");
  return dot >= 0 ? clean.slice(dot).toLowerCase() : "";
}

function assertAcceptedImage(url: string): void {
  const ext = mediaExtension(url);
  if (!ACCEPTED_IMAGE_EXT.has(ext)) {
    throw new Error(
      `Image format "${ext || "unknown"}" is not accepted by upload-post — ` +
        `convert it to JPEG, PNG, GIF or WebP before publishing (${url}).`,
    );
  }
}

function assertAcceptedVideo(url: string): void {
  const ext = mediaExtension(url);
  if (!ACCEPTED_VIDEO_EXT.has(ext)) {
    throw new Error(
      `Video format "${ext || "unknown"}" is not accepted by upload-post — ` +
        `use MP4, MOV or WebM before publishing (${url}).`,
    );
  }
}

/**
 * Dispatch a single item to upload-post. Returns the raw dispatch result plus
 * the resolved profile/provider so the caller can persist a PublishJob.
 */
async function dispatchUploadPost(
  item: ContentItem,
): Promise<{ result: UploadDispatchResult; profile: string }> {
  const account = await activeAccount(item.platform);
  const stub = isUploadPostStubMode();

  if (!account && !stub) {
    throw new Error(
      `No active ${PLATFORM_LABELS[item.platform as keyof typeof PLATFORM_LABELS] ?? item.platform} account connected — add one in Social Accounts before publishing.`,
    );
  }
  const profile = account?.profile ?? "cagliari-stub";

  const caption = [item.copyText, item.hashtags].filter(Boolean).join("\n\n").trim();
  const extra: Record<string, string> = {};
  if (account?.externalId) {
    if (item.platform === "facebook") extra.facebook_page_id = account.externalId;
    else if (item.platform === "pinterest") extra.pinterest_board_id = account.externalId;
    else if (item.platform === "reddit") extra.subreddit = account.externalId;
  }

  // Hand the post to upload-post's own scheduler when it's planned for the
  // future: passing `scheduled_date` (ISO-8601 UTC) makes the post land in the
  // upload-post calendar awaiting its slot instead of publishing immediately.
  const scheduledDate =
    item.scheduledFor && item.scheduledFor.getTime() > Date.now()
      ? item.scheduledFor.toISOString()
      : null;

  const base = {
    user: profile,
    platforms: [item.platform],
    caption,
    title: item.copyText ? item.copyText.split("\n")[0].slice(0, 90) : undefined,
    scheduledDate,
    extra,
  };

  // Resolve media to an absolute public URL. In real mode a missing public
  // host is fatal (upload-post can't reach localhost).
  const videoUrl = absoluteAssetUrl(item.videoPath);
  const imageUrl = absoluteAssetUrl(item.imagePath);
  if (!stub && (item.videoPath || item.imagePath) && !videoUrl && !imageUrl) {
    throw new Error(
      "Cannot resolve a public media URL (set PUBLIC_BASE_URL or REPLIT_DEV_DOMAIN).",
    );
  }

  // Validate media formats before we hand them to upload-post (live mode only —
  // the dev stub serves SVG sample art that never reaches the real API).
  if (!stub) {
    if (item.videoPath) assertAcceptedVideo(videoUrl ?? item.videoPath);
    else if (item.imagePath) assertAcceptedImage(imageUrl ?? item.imagePath);
  }

  let result: UploadDispatchResult;
  if (item.videoPath) {
    result = await uploadVideo({ ...base, videoUrl: videoUrl ?? item.videoPath });
  } else if (item.imagePath) {
    result = await uploadPhotos({ ...base, photoUrls: [imageUrl ?? item.imagePath] });
  } else if (TEXT_ONLY_CAPABLE.has(item.platform)) {
    result = await uploadText(base);
  } else {
    throw new Error(
      `Item has no media and ${item.platform} does not support text-only posts.`,
    );
  }
  return { result, profile };
}

/**
 * Publish a persisted item now. Idempotent-ish: if the item already has a
 * non-failed PublishJob we don't dispatch again.
 */
export async function publishItem(itemId: string): Promise<DispatchSummary> {
  const item = await prisma.contentItem.findUnique({ where: { id: itemId } });
  if (!item) throw new Error(`Item ${itemId} not found`);

  // Guard against double-dispatch: a queued/processing/published job means a
  // dispatch already happened.
  const existing = await prisma.publishJob.findFirst({
    where: { itemId, status: { in: ["queued", "processing", "published"] } },
  });
  if (existing) {
    return jobToSummary(item.platform, existing);
  }

  if (isSeparatePlatform(item.platform)) {
    const result = await publishSeparate({
      itemId: item.id,
      platform: item.platform,
      caption: item.copyText,
      hashtags: item.hashtags ?? undefined,
      imageUrl: item.imagePath,
      videoUrl: item.videoPath,
    });
    const job = await prisma.publishJob.create({
      data: {
        itemId: item.id,
        platform: item.platform,
        provider: item.platform,
        status: "published",
        postId: result.postId,
        postUrl: result.url,
        raw: JSON.stringify(result),
        attempts: 1,
      },
    });
    await markItemPublished(item, item.platform, result);
    return { ...jobToSummary(item.platform, job), terminal: true, note: result.note };
  }

  if (!isUploadPostPlatform(item.platform)) {
    throw new Error(`Unsupported platform: ${item.platform}`);
  }

  const { result, profile } = await dispatchUploadPost(item);

  const job = await prisma.publishJob.create({
    data: {
      itemId: item.id,
      platform: item.platform,
      provider: result.stub ? "stub" : "upload-post",
      requestId: result.requestId,
      jobId: result.jobId,
      status: result.status,
      postId: result.postId,
      postUrl: result.postUrl,
      raw: JSON.stringify({ profile, ...((result.raw as object) ?? {}) }),
      attempts: 1,
    },
  });

  // Stub or synchronously-published dispatch → mark item published now.
  if (result.status === "published") {
    await markItemPublished(item, item.platform, {
      platform: item.platform as PublishResult["platform"],
      postId: result.postId ?? job.id,
      url: result.postUrl ?? "",
      publishedAt: new Date().toISOString(),
      stub: result.stub,
      note: result.note,
    });
    return { ...jobToSummary(item.platform, job), terminal: true, note: result.note };
  }

  // Async: leave the item as-is (approved) — the worker reconciles the job.
  return jobToSummary(item.platform, job);
}

function jobToSummary(platform: string, job: PublishJob): DispatchSummary {
  return {
    itemId: job.itemId,
    platform,
    provider: job.provider,
    terminal: job.status === "published" || job.status === "failed",
    status: job.status as DispatchSummary["status"],
    postId: job.postId,
    postUrl: job.postUrl,
    stub: job.provider === "stub",
    jobId: job.id,
  };
}

async function markItemPublished(
  item: ContentItem,
  platform: string,
  result: PublishResult,
): Promise<void> {
  let meta: Record<string, unknown> = {};
  try {
    meta = JSON.parse(item.metadata || "{}");
  } catch {
    meta = {};
  }
  const publishMeta = (meta.publish as Record<string, unknown> | undefined) ?? {};
  publishMeta[platform] = result;
  meta.publish = publishMeta;
  await prisma.contentItem.update({
    where: { id: item.id },
    data: {
      status: "published",
      publishedAt: new Date(result.publishedAt),
      metadata: JSON.stringify(meta),
    },
  });
}

async function markItemFailed(itemId: string, platform: string, error: string): Promise<void> {
  const item = await prisma.contentItem.findUnique({ where: { id: itemId } });
  if (!item) return;
  let meta: Record<string, unknown> = {};
  try {
    meta = JSON.parse(item.metadata || "{}");
  } catch {
    meta = {};
  }
  const publishMeta = (meta.publish as Record<string, unknown> | undefined) ?? {};
  publishMeta[platform] = { error, failedAt: new Date().toISOString() };
  meta.publish = publishMeta;
  await prisma.contentItem.update({
    where: { id: itemId },
    data: { status: "failed", metadata: JSON.stringify(meta) },
  });
}

/**
 * Poll all pending (queued/processing) upload-post jobs and reconcile item
 * status. Called by the schedule worker tick. Returns counts for logging.
 */
export async function reconcilePendingJobs(): Promise<{
  checked: number;
  published: number;
  failed: number;
}> {
  const pending = await prisma.publishJob.findMany({
    where: { status: { in: ["queued", "processing"] }, provider: "upload-post" },
    take: 50,
  });
  let published = 0;
  let failed = 0;
  for (const job of pending) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const status = await getUploadStatus({
        requestId: job.requestId,
        jobId: job.jobId,
      });
      if (status.status === "published") {
        // eslint-disable-next-line no-await-in-loop
        await prisma.publishJob.update({
          where: { id: job.id },
          data: {
            status: "published",
            postId: status.postId,
            postUrl: status.postUrl,
            raw: JSON.stringify(status.raw),
            attempts: { increment: 1 },
          },
        });
        // eslint-disable-next-line no-await-in-loop
        const item = await prisma.contentItem.findUnique({ where: { id: job.itemId } });
        if (item) {
          // eslint-disable-next-line no-await-in-loop
          await markItemPublished(item, job.platform, {
            platform: job.platform as PublishResult["platform"],
            postId: status.postId ?? job.id,
            url: status.postUrl ?? "",
            publishedAt: new Date().toISOString(),
            stub: false,
          });
        }
        published += 1;
      } else if (status.status === "failed") {
        // eslint-disable-next-line no-await-in-loop
        await prisma.publishJob.update({
          where: { id: job.id },
          data: {
            status: "failed",
            error: status.error,
            raw: JSON.stringify(status.raw),
            attempts: { increment: 1 },
          },
        });
        // eslint-disable-next-line no-await-in-loop
        await markItemFailed(job.itemId, job.platform, status.error ?? "publish failed");
        failed += 1;
      } else {
        // Still processing — bump attempts so we can detect stuck jobs.
        // eslint-disable-next-line no-await-in-loop
        await prisma.publishJob.update({
          where: { id: job.id },
          data: { status: "processing", attempts: { increment: 1 } },
        });
      }
    } catch (e) {
      // Transient status-poll error — leave the job pending for the next tick.
      // eslint-disable-next-line no-console
      console.error(`[publish] status poll failed for job ${job.id}:`, (e as Error).message);
    }
  }
  return { checked: pending.length, published, failed };
}
