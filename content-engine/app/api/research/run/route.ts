import { NextRequest } from "next/server";
import { z } from "zod";
import { runResearchAgent } from "@/lib/agents/researchAgent";
import { ok, fail } from "@/lib/response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  topic: z.string().optional(),
  platforms: z
    .array(z.enum(["instagram", "tiktok", "facebook", "x", "weibo", "email", "video"]))
    .optional(),
  languages: z.array(z.enum(["en", "it"])).optional(),
  maxConcepts: z.number().int().min(3).max(5).optional(),
  triggerSource: z.enum(["manual", "scheduled", "trending"]).optional(),
});

/**
 * POST /api/research/run
 * Triggers a research run on demand and returns the freshly-ranked concepts
 * (plus the IDs they were persisted under).
 */
export async function POST(req: NextRequest) {
  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const parsed = bodySchema.safeParse(body ?? {});
  if (!parsed.success) {
    return fail("invalid_body", parsed.error.message, 400);
  }
  try {
    const result = await runResearchAgent({
      ...parsed.data,
      triggerSource: parsed.data.triggerSource ?? "manual",
    });
    return ok({
      concepts: result.concepts,
      persistedIds: result.persistedIds,
      signalsConsidered: result.signalsConsidered,
      call: result.call,
    });
  } catch (e) {
    return fail("research_run_failed", (e as Error).message, 500);
  }
}
