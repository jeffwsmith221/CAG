import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";
import { isPublishablePlatform } from "@/lib/integrations/platforms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PostPatchBody {
  status?: string; // proposed | approved | rejected
  caption?: string;
  hashtags?: string;
  platform?: string;
  scheduledFor?: string;
}

/**
 * PATCH /api/social/plans/[id]/posts/[postId]
 *
 * Edit a single planned post on the approval screen: change its status
 * (approve/reject), or tweak caption/hashtags/platform/time before committing.
 */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string; postId: string }> }) {
  const { id, postId } = await ctx.params;
  let body: PostPatchBody = {};
  try {
    body = (await req.json()) as PostPatchBody;
  } catch {
    return fail("invalid_json", "Body must be JSON", 400);
  }

  const data: {
    status?: string;
    caption?: string;
    hashtags?: string;
    platform?: string;
    scheduledFor?: Date;
  } = {};

  if (body.status !== undefined) {
    if (!["proposed", "approved", "rejected"].includes(body.status)) {
      return fail("invalid_status", "status must be proposed|approved|rejected", 400);
    }
    data.status = body.status;
  }
  if (body.caption !== undefined) data.caption = body.caption;
  if (body.hashtags !== undefined) data.hashtags = body.hashtags;
  if (body.platform !== undefined) {
    if (!isPublishablePlatform(body.platform)) {
      return fail("invalid_platform", `Unsupported platform: ${body.platform}`, 400);
    }
    data.platform = body.platform;
  }
  if (body.scheduledFor !== undefined) {
    const d = new Date(body.scheduledFor);
    if (Number.isNaN(d.getTime())) return fail("invalid_scheduled_for", "Invalid datetime", 400);
    data.scheduledFor = d;
  }

  if (Object.keys(data).length === 0) {
    return fail("nothing_to_update", "No fields provided", 400);
  }

  try {
    const post = await prisma.plannedPost.findFirst({ where: { id: postId, planId: id } });
    if (!post) return fail("not_found", "Planned post not found", 404);
    if (post.status === "committed") {
      return fail("already_committed", "Cannot edit a committed post", 409);
    }
    const updated = await prisma.plannedPost.update({
      where: { id: postId },
      data,
      select: { id: true, status: true, platform: true, scheduledFor: true, caption: true, hashtags: true },
    });
    return ok({ ...updated, scheduledFor: updated.scheduledFor.toISOString() });
  } catch (e) {
    return fail("post_update_failed", (e as Error).message, 500);
  }
}

/**
 * POST /api/social/plans/[id]/posts/[postId] with ?action=approve-all is not
 * supported here; bulk approve is done client-side by PATCHing each post or via
 * the plan-level approve. This endpoint is single-post only.
 */
