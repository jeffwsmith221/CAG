import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/research?limit=20&source=manual&unusedOnly=true
 * Lists the most recent ContentResearch rows, newest first.
 */
export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const limitRaw = parseInt(url.searchParams.get("limit") ?? "20", 10);
    const limit = Math.max(1, Math.min(100, Number.isNaN(limitRaw) ? 20 : limitRaw));
    const source = url.searchParams.get("source");
    const unusedOnly = url.searchParams.get("unusedOnly") === "true";

    const rows = await prisma.contentResearch.findMany({
      where: {
        ...(source ? { source } : {}),
        ...(unusedOnly ? { usedAt: null } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    const serialized = rows.map((r: typeof rows[number]) => {
      let data: unknown = null;
      try {
        data = JSON.parse(r.data);
      } catch {
        data = null;
      }
      return {
        id: r.id,
        source: r.source,
        topic: r.topic,
        usedAt: r.usedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
        concept: data,
      };
    });

    return ok(serialized);
  } catch (e) {
    return fail("research_list_failed", (e as Error).message, 500);
  }
}
