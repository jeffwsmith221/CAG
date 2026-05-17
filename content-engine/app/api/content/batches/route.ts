import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";
import { ensureBootstrapped } from "@/lib/bootstrap";
import type { Prisma } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // Belt-and-braces: every admin landing on the content list also wakes
  // the scheduler worker if it hasn't started yet.
  void ensureBootstrapped();
  try {
    const { searchParams } = new URL(req.url);
    const platform = searchParams.get("platform") || "";
    const language = searchParams.get("language") || "";
    const status = searchParams.get("status") || "";
    const itemStatus = searchParams.get("itemStatus") || "";
    const from = searchParams.get("from") || "";
    const to = searchParams.get("to") || "";
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10) || 50, 200);

    const where: Prisma.ContentBatchWhereInput = {};
    if (status) where.status = status;
    if (language && language !== "both") where.language = { in: [language, "both"] };
    if (from || to) {
      where.createdAt = {};
      if (from) (where.createdAt as Prisma.DateTimeFilter).gte = new Date(from);
      if (to) {
        // Make end-date inclusive: treat YYYY-MM-DD as end-of-day so a batch
        // created at 14:00 on the selected day is still included.
        const end = new Date(to);
        end.setHours(23, 59, 59, 999);
        (where.createdAt as Prisma.DateTimeFilter).lte = end;
      }
    }
    if (platform || itemStatus) {
      const itemFilter: Prisma.ContentItemWhereInput = {};
      if (platform) itemFilter.platform = platform;
      if (itemStatus) itemFilter.status = itemStatus;
      where.items = { some: itemFilter };
    }

    const batches = await prisma.contentBatch.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        items: {
          select: {
            id: true,
            platform: true,
            language: true,
            status: true,
            imagePath: true,
            videoPath: true,
          },
        },
      },
    });

    return ok(
      batches.map((b) => ({
        id: b.id,
        runId: b.runId,
        concept: b.concept,
        language: b.language,
        status: b.status,
        createdAt: b.createdAt.toISOString(),
        itemCount: b.items.length,
        approvedCount: b.items.filter((i) => i.status === "approved" || i.status === "published").length,
        thumbs: b.items.slice(0, 6).map((i) => ({
          id: i.id,
          imagePath: i.imagePath,
          videoPath: i.videoPath,
          platform: i.platform,
          status: i.status,
        })),
      })),
    );
  } catch (e) {
    return fail("batch_list_failed", (e as Error).message, 500);
  }
}
