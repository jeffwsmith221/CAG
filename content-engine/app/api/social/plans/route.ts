import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/social/plans — list publishing plans (newest first) with post
 * counts grouped by status, for the approval screen index.
 */
export async function GET() {
  try {
    const plans = await prisma.publishPlan.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { posts: { select: { status: true } } },
    });
    return ok(
      plans.map((p) => {
        const counts: Record<string, number> = {};
        for (const post of p.posts) {
          counts[post.status] = (counts[post.status] ?? 0) + 1;
        }
        return {
          id: p.id,
          title: p.title,
          status: p.status,
          rationale: p.rationale,
          horizonDays: p.horizonDays,
          postCount: p.posts.length,
          counts,
          createdAt: p.createdAt.toISOString(),
        };
      }),
    );
  } catch (e) {
    return fail("plans_list_failed", (e as Error).message, 500);
  }
}
