import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";
import { publishItem } from "@/lib/integrations/publishService";
import { isPublishablePlatform } from "@/lib/integrations/platforms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/content/items/:id/publish
 *
 * Publishes a single ContentItem immediately via the publish service
 * (upload-post for the ten mainstream networks; stub for weibo/email).
 * This is the "Publish now" button on the admin schedule + content review
 * screens. upload-post posts are asynchronous: the response reflects the
 * dispatch state (queued/processing) and the schedule worker reconciles the
 * final published/failed status.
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
  if (!isPublishablePlatform(item.platform)) {
    return fail(
      "unsupported_platform",
      `No publisher registered for platform=${item.platform}`,
      400,
    );
  }

  if (body.dryRun) {
    return ok({ id: item.id, dryRun: true, platform: item.platform });
  }

  try {
    const summary = await publishItem(item.id);
    const updated = await prisma.contentItem.findUnique({ where: { id: item.id } });
    return ok({
      id: item.id,
      status: updated?.status ?? item.status,
      publishedAt: updated?.publishedAt?.toISOString() ?? null,
      result: summary,
    });
  } catch (e) {
    return fail("publish_failed", (e as Error).message, 500);
  }
}
