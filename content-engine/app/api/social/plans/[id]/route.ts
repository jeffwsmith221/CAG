import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";
import { ensureManualBatch } from "@/lib/composer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/social/plans/[id] — full plan detail with its planned posts and any
 * linked source content item (so the approval screen can show media/preview).
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const plan = await prisma.publishPlan.findUnique({
      where: { id },
      include: { posts: { orderBy: { scheduledFor: "asc" } } },
    });
    if (!plan) return fail("not_found", "Plan not found", 404);

    const itemIds = plan.posts.map((p) => p.itemId).filter((x): x is string => !!x);
    const items = itemIds.length
      ? await prisma.contentItem.findMany({
          where: { id: { in: itemIds } },
          select: { id: true, platform: true, copyText: true, imagePath: true, videoPath: true, status: true },
        })
      : [];
    const itemMap = new Map(items.map((i) => [i.id, i]));

    return ok({
      id: plan.id,
      title: plan.title,
      status: plan.status,
      rationale: plan.rationale,
      horizonDays: plan.horizonDays,
      createdAt: plan.createdAt.toISOString(),
      posts: plan.posts.map((p) => ({
        id: p.id,
        itemId: p.itemId,
        researchId: p.researchId,
        platform: p.platform,
        scheduledFor: p.scheduledFor.toISOString(),
        caption: p.caption,
        hashtags: p.hashtags,
        rationale: p.rationale,
        status: p.status,
        committedItemId: p.committedItemId,
        sourceItem: p.itemId ? itemMap.get(p.itemId) ?? null : null,
      })),
    });
  } catch (e) {
    return fail("plan_fetch_failed", (e as Error).message, 500);
  }
}

interface PatchBody {
  /** "commit" → turn approved posts into scheduled ContentItems. */
  action?: "commit";
  /** Or set the plan status directly (approved | rejected). */
  status?: string;
}

/**
 * PATCH /api/social/plans/[id]
 *
 * action=commit: for every PlannedPost in `approved` status, create (or update)
 * a scheduled ContentItem and mark the post `committed`. Posts the human left in
 * `proposed`/`rejected` are skipped. The plan becomes `committed` once at least
 * one post commits.
 *
 * Otherwise, sets the plan status (approved|rejected) without committing.
 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let body: PatchBody = {};
  try {
    body = (await req.json().catch(() => ({}))) as PatchBody;
  } catch {
    body = {};
  }

  try {
    const plan = await prisma.publishPlan.findUnique({
      where: { id },
      include: { posts: true },
    });
    if (!plan) return fail("not_found", "Plan not found", 404);

    if (body.action !== "commit") {
      const status = body.status === "approved" || body.status === "rejected" ? body.status : null;
      if (!status) return fail("invalid_status", "status must be approved or rejected", 400);
      const updated = await prisma.publishPlan.update({
        where: { id },
        data: { status },
        select: { id: true, status: true },
      });
      return ok(updated);
    }

    // Commit: only posts the human approved.
    const approved = plan.posts.filter((p) => p.status === "approved");
    if (approved.length === 0) {
      return fail("nothing_to_commit", "No posts are approved for this plan", 400);
    }

    const batchId = await ensureManualBatch();

    // Pre-resolve any referenced source items so we can decide create-vs-update
    // before opening the transaction (and surface a clear error on conflicts).
    const sourceIds = approved.map((p) => p.itemId).filter((x): x is string => !!x);
    const sourceItems = sourceIds.length
      ? await prisma.contentItem.findMany({ where: { id: { in: sourceIds } } })
      : [];
    const sourceMap = new Map(sourceItems.map((i) => [i.id, i]));

    // Commit atomically: either every approved post lands or none do.
    const committed = await prisma.$transaction(async (tx) => {
      const ids: string[] = [];
      for (const post of approved) {
        let itemId: string;
        const existing = post.itemId ? sourceMap.get(post.itemId) : undefined;
        if (existing && existing.status !== "published") {
          // Re-target an existing, not-yet-published item onto the plan slot.
          // Platform is updated explicitly so a re-platformed post publishes
          // to the network the human approved.
          await tx.contentItem.update({
            where: { id: existing.id },
            data: {
              platform: post.platform,
              scheduledFor: post.scheduledFor,
              status: "approved",
              copyText: post.caption || existing.copyText,
              hashtags: post.hashtags || existing.hashtags,
            },
          });
          itemId = existing.id;
        } else {
          // No source item, or the source is already published (never mutate a
          // published record) → create a fresh manual item for this slot.
          itemId = await createItemFromPost(tx, batchId, post);
        }
        await tx.plannedPost.update({
          where: { id: post.id },
          data: { status: "committed", committedItemId: itemId },
        });
        ids.push(itemId);
      }
      await tx.publishPlan.update({ where: { id }, data: { status: "committed" } });
      return ids;
    });

    return ok({ id, committedCount: committed.length, committedItemIds: committed });
  } catch (e) {
    return fail("plan_commit_failed", (e as Error).message, 500);
  }
}

type TxClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function createItemFromPost(
  tx: TxClient,
  batchId: string,
  post: { platform: string; caption: string; hashtags: string; scheduledFor: Date; researchId: string | null },
): Promise<string> {
  const item = await tx.contentItem.create({
    data: {
      batchId,
      platform: post.platform,
      format: "manual",
      language: "en",
      templateId: "manual",
      copyText: post.caption,
      hashtags: post.hashtags || null,
      htmlContent: "",
      status: "approved",
      scheduledFor: post.scheduledFor,
      metadata: JSON.stringify({ source: "plan", researchId: post.researchId }),
    },
  });
  return item.id;
}
