import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";
import { ensureBootstrapped } from "@/lib/bootstrap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/content/schedule
 *
 * Returns scheduled (and recently-published) content items the admin
 * calendar needs to render a month view.
 *
 * Query params:
 *   from=YYYY-MM-DD  (inclusive)
 *   to=YYYY-MM-DD    (inclusive end-of-day)
 *   platform=instagram|facebook|x|weibo|email|tiktok
 *
 * Each row carries enough metadata that the calendar can colour-code by
 * platform and open a drawer without an extra request.
 */
export async function GET(req: NextRequest) {
  // The calendar is one of the surfaces that depends most directly on the
  // schedule worker actually running, so it's a natural place to wake the
  // bootstrap singleton on first hit.
  void ensureBootstrapped();
  try {
    const { searchParams } = new URL(req.url);
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const platform = searchParams.get("platform") || "";

    // Build a strongly-typed Prisma where clause. The calendar wants two
    // groups of rows ORed together: items with a scheduledFor in range,
    // plus items already published in range (so "done" days still show).
    const fromDate = from ? new Date(from) : undefined;
    const toDate = (() => {
      if (!to) return undefined;
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      return end;
    })();

    const scheduledClause: Prisma.ContentItemWhereInput = {
      scheduledFor:
        fromDate || toDate
          ? { not: null, gte: fromDate, lte: toDate }
          : { not: null },
    };
    const publishedClause: Prisma.ContentItemWhereInput = {
      publishedAt:
        fromDate || toDate
          ? { not: null, gte: fromDate, lte: toDate }
          : { not: null },
    };

    const where: Prisma.ContentItemWhereInput = {
      OR: [scheduledClause, publishedClause],
      ...(platform ? { platform } : {}),
    };

    const items = await prisma.contentItem.findMany({
      where,
      orderBy: [{ scheduledFor: "asc" }, { publishedAt: "asc" }],
      take: 500,
      include: {
        batch: { select: { id: true, concept: true, language: true } },
      },
    });

    return ok(
      items.map((i) => ({
        id: i.id,
        batchId: i.batchId,
        concept: i.batch?.concept ?? null,
        platform: i.platform,
        format: i.format,
        language: i.language,
        templateId: i.templateId,
        copyText: i.copyText,
        imagePath: i.imagePath,
        videoPath: i.videoPath,
        status: i.status,
        scheduledFor: i.scheduledFor?.toISOString() ?? null,
        publishedAt: i.publishedAt?.toISOString() ?? null,
        createdAt: i.createdAt.toISOString(),
      })),
    );
  } catch (e) {
    return fail("schedule_list_failed", (e as Error).message, 500);
  }
}
