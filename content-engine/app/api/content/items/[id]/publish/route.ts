import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";
import { getPublisher } from "@/lib/integrations/social";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/content/items/:id/publish
 *
 * Publishes a single ContentItem immediately via the platform stubs in
 * lib/integrations/social.ts. This is the "Publish now" button on the
 * admin schedule + content review screens.
 *
 * Body (all optional):
 *   { dryRun?: boolean }
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  let body: { dryRun?: boolean } = {};
  try {
    body = (await req.json().catch(() => ({}))) as { dryRun?: boolean };
  } catch {
    body = {};
  }

  const item = await prisma.contentItem.findUnique({ where: { id: params.id } });
  if (!item) return fail("item_not_found", `Item ${params.id} not found`, 404);
  if (item.status === "published") {
    return fail("already_published", `Item ${params.id} is already published`, 409);
  }

  const publisher = getPublisher(item.platform);
  if (!publisher) {
    return fail(
      "unsupported_platform",
      `No publisher registered for platform=${item.platform}`,
      400,
    );
  }

  if (body.dryRun) {
    return ok({ id: item.id, dryRun: true, platform: item.platform });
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
      platform: item.platform as "instagram" | "facebook" | "x" | "weibo" | "email",
      caption: item.copyText,
      hashtags: item.hashtags ?? undefined,
      imageUrl: item.imagePath,
      videoUrl: item.videoPath,
    });
    const publishMeta = (meta.publish as Record<string, unknown> | undefined) ?? {};
    publishMeta[item.platform] = result;
    meta.publish = publishMeta;
    const updated = await prisma.contentItem.update({
      where: { id: item.id },
      data: {
        status: "published",
        publishedAt: new Date(result.publishedAt),
        scheduledFor: null,
        metadata: JSON.stringify(meta),
      },
    });
    return ok({
      id: updated.id,
      status: updated.status,
      publishedAt: updated.publishedAt?.toISOString() ?? null,
      result,
    });
  } catch (e) {
    return fail("publish_failed", (e as Error).message, 500);
  }
}
