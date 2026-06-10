import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/response";
import { runSocialMarketingAgent } from "@/lib/agents/socialMarketingAgent";
import {
  isPublishablePlatform,
  type PublishablePlatform,
} from "@/lib/integrations/platforms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/social/plan/run
 *
 * Runs the Social Marketing Agent and persists a proposed PublishPlan.
 *
 * Body (all optional):
 *   { objective?, horizonDays?, maxPosts?, platforms?: string[], title? }
 */
interface RunBody {
  objective?: string;
  horizonDays?: number;
  maxPosts?: number;
  platforms?: string[];
  title?: string;
}

export async function POST(req: NextRequest) {
  let body: RunBody = {};
  try {
    body = (await req.json().catch(() => ({}))) as RunBody;
  } catch {
    body = {};
  }

  const platforms = Array.isArray(body.platforms)
    ? (body.platforms.filter(isPublishablePlatform) as PublishablePlatform[])
    : undefined;

  try {
    const result = await runSocialMarketingAgent({
      objective: body.objective,
      horizonDays: body.horizonDays,
      maxPosts: body.maxPosts,
      platforms: platforms?.length ? platforms : undefined,
      title: body.title,
    });
    return ok({
      planId: result.planId,
      title: result.title,
      rationale: result.rationale,
      postCount: result.posts.length,
      stubbed: result.call.stubbed,
    });
  } catch (e) {
    return fail("plan_run_failed", (e as Error).message, 500);
  }
}
