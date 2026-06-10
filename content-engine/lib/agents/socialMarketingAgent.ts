import { z } from "zod";
import crypto from "crypto";
import { complete } from "@/lib/integrations/anthropic";
import { buildCallLog, type AgentCall } from "@/lib/agents/callLog";
import { prisma } from "@/lib/db";
import {
  UPLOAD_POST_PLATFORMS,
  PUBLISHABLE_PLATFORMS,
  PLATFORM_LABELS,
  isPublishablePlatform,
  type PublishablePlatform,
} from "@/lib/integrations/platforms";

/**
 * Social Marketing Agent.
 *
 * Looks at ready/approved content and recent research concepts and proposes a
 * publishing plan: which post goes to which platform, when, with what caption.
 * The plan is persisted as a PublishPlan + PlannedPost rows in `proposed`
 * status and surfaced on the approval screen for human review before anything
 * touches the calendar.
 *
 * Mirrors `researchAgent`: real model via `complete()` with a deterministic
 * stub fallback when the LLM key is absent, so the whole flow works offline.
 */

export interface SocialPlanContext {
  /** How many days ahead to spread the plan over (default 7). */
  horizonDays?: number;
  /** Restrict to these platforms (default: all publishable). */
  platforms?: PublishablePlatform[];
  /** Steering objective, e.g. "drive jersey sales", "match-day hype". */
  objective?: string;
  /** Max number of posts to propose (clamped 3..14). */
  maxPosts?: number;
  /** Title for the plan. */
  title?: string;
}

export interface PlannedPostDraft {
  itemId: string | null;
  researchId: string | null;
  platform: PublishablePlatform;
  scheduledFor: string; // ISO
  caption: string;
  hashtags: string;
  rationale: string;
}

export interface SocialPlanResult {
  planId: string;
  title: string;
  rationale: string;
  posts: (PlannedPostDraft & { id: string })[];
  call: AgentCall;
}

const PLATFORM_VALUES = PUBLISHABLE_PLATFORMS;

const postSchema = z.object({
  itemId: z.string().optional().nullable(),
  researchId: z.string().optional().nullable(),
  platform: z.enum(PLATFORM_VALUES),
  scheduledFor: z.string().min(1),
  caption: z.string().min(1),
  hashtags: z.string().optional().default(""),
  rationale: z.string().optional().default(""),
});

const responseSchema = z.object({
  rationale: z.string().optional().default(""),
  posts: z.array(postSchema).min(1),
});

function clampPosts(n: number | undefined): number {
  if (!n || Number.isNaN(n)) return 7;
  return Math.max(3, Math.min(14, Math.floor(n)));
}

function tryParseJson(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  const body = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf("{");
    const end = body.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(body.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export interface CandidateItem {
  id: string;
  platform: string;
  language: string;
  copyText: string;
  hashtags: string | null;
  status: string;
  hasMedia: boolean;
}

export interface CandidateConcept {
  id: string;
  topic: string;
  data: string;
}

function buildSystemPrompt(): string {
  return [
    "You are the Social Marketing Agent for Cagliari Calcio.",
    "You receive a pool of ready/approved content items and recent research",
    "concepts, and you propose a concrete publishing plan across social",
    "platforms for the coming days.",
    "",
    "Platforms you can publish to: " + PUBLISHABLE_PLATFORMS.join(", ") + ".",
    "",
    "Planning guard-rails:",
    "- Prefer scheduling EXISTING ready/approved items (reference them by itemId).",
    "- Spread posts across the horizon — avoid clustering many posts at once.",
    "- Tailor caption + hashtags to each platform's norms and length limits.",
    "- Pick natural posting times (late morning / early evening, Europe/Rome).",
    "- Stay on-brand: Rossoblù, I Quattro Mori, Forza Casteddu.",
    "",
    "Return ONLY a single JSON object — no prose, no markdown fences:",
    `{
  "rationale": string,
  "posts": [
    {
      "itemId":       string | null,
      "researchId":   string | null,
      "platform":     (${PUBLISHABLE_PLATFORMS.join("|")}),
      "scheduledFor": ISO-8601 datetime,
      "caption":      string,
      "hashtags":     string,
      "rationale":    string
    }
  ]
}`,
  ].join("\n");
}

function buildUserPrompt(
  ctx: SocialPlanContext,
  items: CandidateItem[],
  concepts: CandidateConcept[],
): string {
  const lines: string[] = [];
  lines.push(`Objective: ${ctx.objective?.trim() || "(open — grow engagement and reach)"}`);
  lines.push(`Horizon: ${ctx.horizonDays ?? 7} days from today.`);
  lines.push(`Target number of posts: ${clampPosts(ctx.maxPosts)}.`);
  if (ctx.platforms?.length) {
    lines.push(`Restrict to platforms: ${ctx.platforms.join(", ")}.`);
  }
  lines.push("Today (Europe/Rome): " + new Date().toISOString().slice(0, 16));
  lines.push("");
  lines.push(`Ready/approved content items (${items.length}):`);
  for (const i of items) {
    lines.push(
      `- itemId=${i.id} platform=${i.platform} lang=${i.language} media=${i.hasMedia ? "yes" : "no"} :: ${i.copyText.slice(0, 120)}`,
    );
  }
  if (concepts.length) {
    lines.push("");
    lines.push(`Recent research concepts (${concepts.length}):`);
    for (const c of concepts) {
      lines.push(`- researchId=${c.id} :: ${c.topic.slice(0, 120)}`);
    }
  }
  lines.push("");
  lines.push("Return the JSON now.");
  return lines.join("\n");
}

/**
 * Deterministic stub planner: round-robin the candidate items (or concepts)
 * across platforms, spreading them one per (roughly) half-day over the horizon.
 */
export function buildStubPlan(
  ctx: SocialPlanContext,
  items: CandidateItem[],
  concepts: CandidateConcept[],
): { rationale: string; posts: PlannedPostDraft[] } {
  const want = clampPosts(ctx.maxPosts);
  const horizon = ctx.horizonDays ?? 7;
  const platforms = (ctx.platforms?.length ? ctx.platforms : [...UPLOAD_POST_PLATFORMS]) as PublishablePlatform[];
  const posts: PlannedPostDraft[] = [];

  const now = Date.now();
  const slotMs = (horizon * 86_400_000) / Math.max(want, 1);

  const sources: { itemId: string | null; researchId: string | null; caption: string; hashtags: string }[] = [];
  for (const i of items) {
    sources.push({
      itemId: i.id,
      researchId: null,
      caption: i.copyText,
      hashtags: i.hashtags ?? "#ForzaCasteddu #CagliariCalcio",
    });
  }
  for (const c of concepts) {
    let topic = c.topic;
    try {
      const parsed = JSON.parse(c.data) as { angle?: string; hashtags?: string[] };
      sources.push({
        itemId: null,
        researchId: c.id,
        caption: parsed.angle ? `${topic} — ${parsed.angle}` : topic,
        hashtags: (parsed.hashtags ?? ["#ForzaCasteddu", "#CagliariCalcio"]).join(" "),
      });
    } catch {
      sources.push({
        itemId: null,
        researchId: c.id,
        caption: topic,
        hashtags: "#ForzaCasteddu #CagliariCalcio",
      });
    }
  }
  if (sources.length === 0) {
    // Nothing to plan from — synthesize generic brand posts.
    for (let i = 0; i < want; i++) {
      sources.push({
        itemId: null,
        researchId: null,
        caption: `Forza Casteddu! Rossoblù matchday energy (${i + 1}).`,
        hashtags: "#ForzaCasteddu #CagliariCalcio #Rossoblù",
      });
    }
  }

  for (let i = 0; i < want; i++) {
    const src = sources[i % sources.length];
    const platform = platforms[i % platforms.length];
    // Schedule into the future, nudging into late-morning local-ish slots.
    const when = new Date(now + slotMs * (i + 1));
    when.setMinutes(0, 0, 0);
    when.setHours(i % 2 === 0 ? 11 : 18);
    posts.push({
      itemId: src.itemId,
      researchId: src.researchId,
      platform,
      scheduledFor: when.toISOString(),
      caption: src.caption.slice(0, 280),
      hashtags: src.hashtags,
      rationale: `Stub plan: assigned to ${PLATFORM_LABELS[platform]} in slot ${i + 1}.`,
    });
  }

  return {
    rationale: `Stub-mode plan spreading ${want} post(s) across ${platforms.length} platform(s) over ${horizon} days.`,
    posts,
  };
}

/**
 * Run the Social Marketing Agent end-to-end and persist a PublishPlan with its
 * PlannedPosts in `proposed` status. Returns the plan for the approval screen.
 */
export async function runSocialMarketingAgent(
  ctx: SocialPlanContext = {},
): Promise<SocialPlanResult> {
  const maxPosts = clampPosts(ctx.maxPosts);
  const horizonDays = ctx.horizonDays ?? 7;

  // Gather candidates: ready/approved items + recent unused research concepts.
  const items = await prisma.contentItem.findMany({
    where: { status: { in: ["ready", "approved"] } },
    orderBy: { createdAt: "desc" },
    take: 40,
    select: {
      id: true,
      platform: true,
      language: true,
      copyText: true,
      hashtags: true,
      status: true,
      imagePath: true,
      videoPath: true,
    },
  });
  const candidateItems: CandidateItem[] = items
    // Only surface items whose platform we can actually publish to, so the
    // agent never anchors a plan to a non-publishable source item.
    .filter((i) => isPublishablePlatform(i.platform))
    .map((i) => ({
      id: i.id,
      platform: i.platform,
      language: i.language,
      copyText: i.copyText,
      hashtags: i.hashtags,
      status: i.status,
      hasMedia: !!(i.imagePath || i.videoPath),
    }));

  const concepts = await prisma.contentResearch.findMany({
    orderBy: [{ overallScore: "desc" }, { createdAt: "desc" }],
    take: 15,
    select: { id: true, topic: true, data: true },
  });

  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt(ctx, candidateItems, concepts);

  let inputTokens = 0;
  let outputTokens = 0;
  let durationMs = 0;
  let stubbed = false;
  let retries = 0;
  const model = "claude-haiku-4-5" as const;

  const callOnce = async (extra?: string): Promise<string> => {
    const r = await complete(systemPrompt, extra ? `${userPrompt}\n\n${extra}` : userPrompt, {
      model,
      maxTokens: 2200,
      temperature: 0.5,
    });
    inputTokens += r.inputTokens;
    outputTokens += r.outputTokens;
    durationMs += r.durationMs;
    stubbed = r.stubbed;
    return r.text;
  };

  const knownItemIds = new Set(candidateItems.map((i) => i.id));
  const knownResearchIds = new Set(concepts.map((c) => c.id));

  const parseAndValidate = (raw: string): { rationale: string; posts: PlannedPostDraft[] } | null => {
    const parsed = tryParseJson(raw);
    if (!parsed) return null;
    const result = responseSchema.safeParse(parsed);
    if (!result.success) return null;
    const posts: PlannedPostDraft[] = [];
    for (const p of result.data.posts) {
      const when = new Date(p.scheduledFor);
      if (Number.isNaN(when.getTime())) continue;
      // Drop hallucinated ids that don't exist in our candidate pools.
      const itemId = p.itemId && knownItemIds.has(p.itemId) ? p.itemId : null;
      const researchId =
        p.researchId && knownResearchIds.has(p.researchId) ? p.researchId : null;
      posts.push({
        itemId,
        researchId,
        platform: p.platform,
        scheduledFor: when.toISOString(),
        caption: p.caption,
        hashtags: p.hashtags ?? "",
        rationale: p.rationale ?? "",
      });
    }
    if (posts.length === 0) return null;
    return { rationale: result.data.rationale ?? "", posts };
  };

  let plan: { rationale: string; posts: PlannedPostDraft[] };
  let raw = await callOnce();
  let parsed = parseAndValidate(raw);
  if (!parsed) {
    retries += 1;
    raw = await callOnce(
      "Your previous response was not valid JSON. Return ONLY the JSON object — no prose, no fences.",
    );
    parsed = parseAndValidate(raw);
  }
  if (!parsed) {
    if (stubbed) {
      plan = buildStubPlan(ctx, candidateItems, concepts);
    } else {
      throw new Error(
        "socialMarketingAgent: model output did not match the required JSON schema after retry",
      );
    }
  } else {
    plan = parsed;
  }

  const finalPosts = plan.posts.slice(0, maxPosts);

  const title = ctx.title?.trim() || defaultTitle(ctx);

  // Persist the plan + posts.
  const created = await prisma.publishPlan.create({
    data: {
      title,
      status: "proposed",
      rationale: plan.rationale,
      horizonDays,
      call: JSON.stringify(
        buildCallLog({ agent: "socialMarketingAgent", model, stubbed, inputTokens, outputTokens, durationMs, retries }),
      ),
      posts: {
        create: finalPosts.map((p) => ({
          itemId: p.itemId,
          researchId: p.researchId,
          platform: p.platform,
          scheduledFor: new Date(p.scheduledFor),
          caption: p.caption,
          hashtags: p.hashtags,
          rationale: p.rationale,
          status: "proposed",
        })),
      },
    },
    include: { posts: { orderBy: { scheduledFor: "asc" } } },
  });

  const call = buildCallLog({
    agent: "socialMarketingAgent",
    model,
    stubbed,
    inputTokens,
    outputTokens,
    durationMs,
    retries,
  });

  return {
    planId: created.id,
    title: created.title,
    rationale: created.rationale ?? "",
    posts: created.posts.map((p) => ({
      id: p.id,
      itemId: p.itemId,
      researchId: p.researchId,
      platform: p.platform as PublishablePlatform,
      scheduledFor: p.scheduledFor.toISOString(),
      caption: p.caption,
      hashtags: p.hashtags,
      rationale: p.rationale ?? "",
    })),
    call,
  };
}

function defaultTitle(ctx: SocialPlanContext): string {
  const d = new Date().toISOString().slice(0, 10);
  return ctx.objective?.trim()
    ? `${ctx.objective.trim()} — ${d}`
    : `Publishing plan — ${d}`;
}
