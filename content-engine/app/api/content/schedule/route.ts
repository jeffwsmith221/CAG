import { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";
import { ensureBootstrapped } from "@/lib/bootstrap";
import { ensureManualBatch } from "@/lib/composer";
import { isPublishablePlatform } from "@/lib/integrations/platforms";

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

interface ComposeBody {
  /** Single platform (legacy). Prefer `platforms` for multi-target fan-out. */
  platform?: string;
  /** Target platforms — one scheduled item is created per platform. */
  platforms?: string[];
  language?: string;
  copyText?: string;
  hashtags?: string;
  imagePath?: string | null;
  videoPath?: string | null;
  scheduledFor?: string | null;
  /** "approved" → eligible for the worker; "ready" → needs approval first. */
  status?: string;
}

/**
 * POST /api/content/schedule
 *
 * Compose brand-new scheduled item(s) from the calendar composer. Accepts one
 * or more `platforms` and fans out, creating one ContentItem per platform so
 * the same caption/media can be published across multiple channels. Items are
 * attached to the singleton manual batch. With a future `scheduledFor` and
 * status=approved, the schedule worker will publish each automatically.
 */
export async function POST(req: NextRequest) {
  let body: ComposeBody = {};
  try {
    body = (await req.json()) as ComposeBody;
  } catch {
    return fail("invalid_json", "Body must be JSON", 400);
  }

  // Accept either `platforms: string[]` (preferred) or legacy `platform: string`.
  const rawPlatforms = Array.isArray(body.platforms)
    ? body.platforms
    : body.platform
      ? [body.platform]
      : [];
  const platforms = Array.from(
    new Set(rawPlatforms.map((p) => (p ?? "").trim()).filter(Boolean)),
  );
  const language = body.language === "it" ? "it" : "en";
  const copyText = (body.copyText ?? "").trim();

  if (platforms.length === 0) {
    return fail("missing_field", "At least one platform is required", 400);
  }
  const invalid = platforms.filter((p) => !isPublishablePlatform(p));
  if (invalid.length > 0) {
    return fail("invalid_platform", `Unsupported platform(s): ${invalid.join(", ")}`, 400);
  }
  if (!copyText) return fail("missing_field", "copyText is required", 400);

  let scheduledFor: Date | null = null;
  if (body.scheduledFor) {
    const d = new Date(body.scheduledFor);
    if (Number.isNaN(d.getTime())) {
      return fail("invalid_scheduled_for", "scheduledFor must be a valid ISO datetime", 400);
    }
    scheduledFor = d;
  }

  const status = body.status === "approved" ? "approved" : "ready";

  try {
    const batchId = await ensureManualBatch();
    const created = await prisma.$transaction(
      platforms.map((platform) =>
        prisma.contentItem.create({
          data: {
            batchId,
            platform,
            format: "manual",
            language,
            templateId: "manual",
            copyText,
            hashtags: body.hashtags?.trim() || null,
            htmlContent: "",
            imagePath: body.imagePath?.trim() || null,
            videoPath: body.videoPath?.trim() || null,
            status,
            scheduledFor,
            metadata: JSON.stringify({ source: "composer" }),
          },
        }),
      ),
    );
    return ok(
      { created: created.map((i) => ({ id: i.id, platform: i.platform, status: i.status })) },
      { status: 201 },
    );
  } catch (e) {
    return fail("compose_failed", (e as Error).message, 500);
  }
}
