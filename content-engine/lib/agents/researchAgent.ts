import { z } from "zod";
import crypto from "crypto";
import { complete } from "@/lib/integrations/anthropic";
import { buildCallLog, type AgentCall } from "@/lib/agents/callLog";
import { prisma } from "@/lib/db";
import {
  defaultSignalSources,
  type ResearchSignal,
  type SignalSource,
} from "@/lib/agents/signalSources";
import type { Language, Platform } from "@/lib/agents/brandVoice";
import { ALL_PLATFORMS } from "@/lib/integrations/platforms";

export interface ResearchContext {
  /** Optional steering topic — narrows the agent toward a theme. */
  topic?: string;
  /** Optional platform focus (informs the suggestedPlatforms scoring). */
  platforms?: Platform[];
  /** Optional language focus. */
  languages?: Language[];
  /** Maximum number of concepts to return (clamped to 3..5 per spec). */
  maxConcepts?: number;
  /** Override the default source set (mostly for testing). */
  sources?: SignalSource[];
  /** Source value to record on `ContentResearch.source` (manual|scheduled|trending). */
  triggerSource?: "manual" | "scheduled" | "trending";
}

export interface ResearchScores {
  timeliness: number;
  engagement: number;
  commercial: number;
  visual: number;
}

export interface ContentConcept {
  topic: string;
  angle: string;
  suggestedPlatforms: Platform[];
  suggestedFormats: string[];
  suggestedFocus: string;
  hashtags: string[];
  commercialHook?: string;
  scores: ResearchScores;
  overallScore: number;
  rationale?: string;
  signals: string[];
}

export interface ResearchResult {
  concepts: ContentConcept[];
  persistedIds: string[];
  signalsConsidered: number;
  call: AgentCall;
}

const PLATFORM_VALUES = ALL_PLATFORMS;

const scoresSchema = z.object({
  timeliness: z.number().min(0).max(10),
  engagement: z.number().min(0).max(10),
  commercial: z.number().min(0).max(10),
  visual: z.number().min(0).max(10),
});

const conceptSchema = z.object({
  topic: z.string().min(1),
  angle: z.string().min(1),
  suggestedPlatforms: z.array(z.enum(PLATFORM_VALUES)).min(1),
  suggestedFormats: z.array(z.string()).min(1),
  suggestedFocus: z.string().min(1),
  hashtags: z.array(z.string()).default([]),
  commercialHook: z.string().optional().nullable(),
  scores: scoresSchema,
  rationale: z.string().optional().nullable(),
  signals: z.array(z.string()).default([]),
});

const responseSchema = z.object({
  concepts: z.array(conceptSchema).min(1),
});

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

function buildSystemPrompt(): string {
  const platformExample = `(${ALL_PLATFORMS.join("|")})[]`;
  return [
    "You are the Research Agent for Cagliari Calcio's content engine.",
    "You receive a batch of fresh signals (fixtures, results, trending hashtags,",
    "player stats, ecommerce moments, CRM rows) and produce a small set of",
    "ranked content concepts the rest of the pipeline can turn into posts.",
    "",
    "Editorial guard-rails:",
    "- Stay on-brand for Cagliari Calcio (Rossoblù, I Quattro Mori, Unipol Domus).",
    "- Prefer concepts tied to a near-term moment (match day, anniversary, drop).",
    "- Each concept must be actionable: a clear angle a copywriter can run with.",
    "",
    "Scoring rubric, each 0–10:",
    "- timeliness:  is this happening within the next ~10 days?",
    "- engagement:  likelihood of high reactions based on past patterns / sentiment.",
    "- commercial:  does it naturally support a product, sponsor, or store moment?",
    "- visual:      how easy is it to make a great image/video from this?",
    "",
    "Return ONLY a single JSON object — no prose, no markdown fences:",
    `{
  "concepts": [
    {
      "topic":              string,
      "angle":              string,
      "suggestedPlatforms": ${platformExample},
      "suggestedFormats":   string[],
      "suggestedFocus":     string,
      "hashtags":           string[],
      "commercialHook":     string | null,
      "scores":             { "timeliness": number, "engagement": number, "commercial": number, "visual": number },
      "rationale":          string,
      "signals":            string[]
    }
  ]
}`,
    "Return between 3 and 5 concepts, ordered most promising first.",
  ].join("\n");
}

function buildUserPrompt(
  context: ResearchContext,
  signals: ResearchSignal[],
  exclusions: string[],
): string {
  const lines: string[] = [];
  lines.push(`Topic focus: ${context.topic?.trim() || "(open — pick the strongest signals)"}`);
  if (context.platforms?.length) {
    lines.push(`Platform priorities: ${context.platforms.join(", ")}`);
  }
  if (context.languages?.length) {
    lines.push(`Language priorities: ${context.languages.join(", ")}`);
  }
  lines.push(`Target concepts: ${clampConcepts(context.maxConcepts)} (3 minimum, 5 maximum).`);
  lines.push("");
  lines.push("Today (Europe/Rome): " + new Date().toISOString().slice(0, 10));
  lines.push("");
  if (exclusions.length) {
    lines.push("Avoid duplicating these previously-used topics:");
    for (const e of exclusions.slice(0, 20)) lines.push(`- ${e}`);
    lines.push("");
  }
  lines.push(`Signals (${signals.length}):`);
  for (const s of signals) {
    const date = s.date ? ` [${s.date}]` : "";
    const entities = s.entities.length ? ` entities=${s.entities.join("/")}` : "";
    const tags = s.tags.length ? ` tags=${s.tags.join(",")}` : "";
    lines.push(`- (${s.sourceId}:${s.kind})${date} ${s.title} — ${s.summary}${entities}${tags}`);
  }
  lines.push("");
  lines.push("Return the JSON now.");
  return lines.join("\n");
}

function clampConcepts(n: number | undefined): number {
  if (!n || Number.isNaN(n)) return 5;
  return Math.max(3, Math.min(5, Math.floor(n)));
}

function computeOverall(s: ResearchScores): number {
  // Weighted blend leaning on timeliness + engagement. Weights sum to 1.
  return Number(
    (s.timeliness * 0.35 + s.engagement * 0.3 + s.commercial * 0.2 + s.visual * 0.15).toFixed(2),
  );
}

function normalizeHashtag(h: string): string {
  const t = h.trim();
  if (!t) return "";
  return t.startsWith("#") ? t : `#${t}`;
}

/**
 * Stub concept generator used when ANTHROPIC_API_KEY is unset. Produces a
 * deterministic ranked list by hashing each signal — gives us a stable
 * `runResearchAgent` output for tests / offline dev without needing the LLM.
 */
function buildStubConcepts(
  signals: ResearchSignal[],
  context: ResearchContext,
  exclusionSet: Set<string> = new Set(),
): ContentConcept[] {
  const want = clampConcepts(context.maxConcepts);
  // Skip signals whose topic is already excluded so the stub padding can
  // produce *fresh* concepts on a re-run rather than repeating the same first-N.
  const eligible = signals.filter((s) => {
    const t = (s.title.length > 80 ? s.title.slice(0, 77) + "…" : s.title)
      .trim()
      .toLowerCase();
    return !exclusionSet.has(t);
  });
  const picked = eligible.slice(0, Math.max(want, 3));
  const platformFallback: Platform[] = context.platforms?.length
    ? context.platforms
    : ["instagram", "tiktok"];
  return picked.map((s, idx) => {
    const seed = crypto.createHash("sha1").update(s.sourceId + s.title).digest("hex");
    const base = parseInt(seed.slice(0, 4), 16) % 30; // 0..29
    const score = (offset: number) => {
      const v = ((base + offset) % 30) / 3; // 0..10
      return Number(Math.max(2, Math.min(10, v + 3 - idx * 0.5)).toFixed(1));
    };
    const scores: ResearchScores = {
      timeliness: s.kind === "fixture" || s.kind === "result" ? 9 - idx * 0.5 : score(7),
      engagement: score(3),
      commercial: s.kind === "ecommerce" ? 9 - idx * 0.4 : score(11),
      visual: s.kind === "stat" || s.kind === "result" ? 8 - idx * 0.4 : score(5),
    };
    const overall = computeOverall(scores);
    const formats = s.kind === "stat" ? ["square", "reel"] : s.kind === "ecommerce" ? ["square", "story"] : ["square", "wide"];
    const focus = s.entities.find((e) => e !== "Cagliari") ?? s.entities[0] ?? "Squad";
    return {
      topic: s.title.length > 80 ? s.title.slice(0, 77) + "…" : s.title,
      angle: s.summary || `Build a post around "${s.title}".`,
      suggestedPlatforms: platformFallback,
      suggestedFormats: formats,
      suggestedFocus: focus,
      hashtags: ["#ForzaCasteddu", "#CagliariCalcio", "#Rossoblù"]
        .concat(s.tags.slice(0, 2).map((t) => normalizeHashtag(t)))
        .filter(Boolean),
      commercialHook: s.kind === "ecommerce" ? s.summary : undefined,
      scores,
      overallScore: overall,
      rationale: `Stub-mode concept derived from signal "${s.sourceId}".`,
      signals: [s.sourceId + ":" + s.title],
    };
  });
}

/**
 * Run the research agent end-to-end:
 *   1. Gather signals from every configured source.
 *   2. Ask Claude Haiku to score and shape them into 3–5 ranked concepts.
 *   3. Dedupe against `ContentResearch` rows we've already used.
 *   4. Persist the resulting concepts to `ContentResearch`.
 *
 * Returns the freshly-scored concepts plus the IDs of the persisted rows.
 */
export async function runResearchAgent(
  context: ResearchContext = {},
): Promise<ResearchResult> {
  const sources = context.sources ?? defaultSignalSources();
  const maxConcepts = clampConcepts(context.maxConcepts);

  // 1. Gather signals — sources run in parallel and tolerate individual failures.
  const gathered = await Promise.allSettled(sources.map((s) => s.fetch()));
  const signals: ResearchSignal[] = [];
  for (const r of gathered) {
    if (r.status === "fulfilled") signals.push(...r.value);
  }

  // 3. Compute exclusions: topics we've already used in a previous run.
  const previouslyUsed = await prisma.contentResearch.findMany({
    where: { usedAt: { not: null } },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { topic: true },
  });
  const exclusionList: string[] = previouslyUsed.map(
    (r: { topic: string }) => r.topic.toLowerCase(),
  );
  const exclusionSet = new Set<string>(exclusionList);

  // 2. Score & rank via the cheap model — or fall back to stub.
  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt(context, signals, [...exclusionSet]);

  let concepts: ContentConcept[];
  let inputTokens = 0;
  let outputTokens = 0;
  let durationMs = 0;
  let stubbed = false;
  let retries = 0;
  const model = "claude-haiku-4-5" as const;

  if (signals.length === 0) {
    // Nothing to score: still need an explicit, surface-able outcome.
    throw new Error("researchAgent: no signals available from any source");
  }

  const callOnce = async (extra?: string): Promise<string> => {
    const r = await complete(systemPrompt, extra ? `${userPrompt}\n\n${extra}` : userPrompt, {
      model,
      maxTokens: 1800,
      temperature: 0.4,
    });
    inputTokens += r.inputTokens;
    outputTokens += r.outputTokens;
    durationMs += r.durationMs;
    stubbed = r.stubbed;
    return r.text;
  };

  const parseAndValidate = (raw: string): ContentConcept[] | null => {
    const parsed = tryParseJson(raw);
    if (!parsed) return null;
    const result = responseSchema.safeParse(parsed);
    if (!result.success) return null;
    return result.data.concepts.map((c) => ({
      topic: c.topic,
      angle: c.angle,
      suggestedPlatforms: c.suggestedPlatforms,
      suggestedFormats: c.suggestedFormats,
      suggestedFocus: c.suggestedFocus,
      hashtags: c.hashtags.map(normalizeHashtag).filter(Boolean),
      commercialHook: c.commercialHook ?? undefined,
      scores: c.scores,
      overallScore: computeOverall(c.scores),
      rationale: c.rationale ?? undefined,
      signals: c.signals,
    }));
  };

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
      // Stub model never returns the rich schema, so synthesize concepts locally
      // from the signals. This keeps the agent working end-to-end in dev mode.
      concepts = buildStubConcepts(signals, context, exclusionSet);
    } else {
      throw new Error("researchAgent: model output did not match the required JSON schema after retry");
    }
  } else {
    concepts = parsed;
  }

  // 4. Dedupe against previously-used topics; sort by overallScore desc; cap.
  const dedupe = (list: ContentConcept[]): ContentConcept[] => {
    const seen = new Set<string>();
    const out: ContentConcept[] = [];
    for (const c of list) {
      const key = c.topic.trim().toLowerCase();
      if (seen.has(key)) continue;
      if (exclusionSet.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
    out.sort((a, b) => b.overallScore - a.overallScore);
    return out;
  };

  let deduped = dedupe(concepts);

  // The spec promises 3–5 concepts. If dedupe drops us below 3, retry once
  // with the dropped topics explicitly excluded, asking the model for more
  // alternatives. Stub-mode pads from the raw signal list since it can't
  // re-prompt.
  if (deduped.length < 3) {
    if (stubbed) {
      const extras = buildStubConcepts(signals, context, exclusionSet).filter(
        (c) => !exclusionSet.has(c.topic.toLowerCase()),
      );
      deduped = dedupe([...deduped, ...extras]);
    } else {
      retries += 1;
      const droppedTopics = concepts
        .filter((c) => !deduped.includes(c))
        .map((c) => c.topic)
        .concat([...exclusionSet]);
      const more = await callOnce(
        `Your previous response yielded fewer than 3 unique concepts after deduplication. ` +
          `Generate a fresh set of 5 concepts, avoiding these topics entirely: ${droppedTopics
            .slice(0, 25)
            .map((t) => `"${t}"`)
            .join(", ")}.`,
      );
      const reparsed = parseAndValidate(more);
      if (reparsed) deduped = dedupe([...deduped, ...reparsed]);
    }
  }

  if (deduped.length < 3) {
    throw new Error(
      `researchAgent: produced only ${deduped.length} concept(s) after dedupe; spec requires 3–5`,
    );
  }
  const finalConcepts = deduped.slice(0, maxConcepts);

  // Persist each concept to ContentResearch. `usedAt` is left null — the
  // TriggerResearch handler stamps it when a workflow consumes the concept.
  // `overallScore` is denormalized onto its own column so the claim query
  // can rank globally without scanning JSON.
  const sourceTag = context.triggerSource ?? "manual";
  const persisted = await Promise.all(
    finalConcepts.map((c) =>
      prisma.contentResearch.create({
        data: {
          source: sourceTag,
          topic: c.topic,
          data: JSON.stringify(c),
          overallScore: c.overallScore,
        },
        select: { id: true },
      }),
    ),
  );

  const call = buildCallLog({
    agent: "researchAgent",
    model,
    stubbed,
    inputTokens,
    outputTokens,
    durationMs,
    retries,
  });

  return {
    concepts: finalConcepts,
    persistedIds: persisted.map((p) => p.id),
    signalsConsidered: signals.length,
    call,
  };
}

/**
 * Claim the top-ranked unused `ContentResearch` row, mark it as used, and
 * return it. Returns `null` when the table is empty / everything is used.
 *
 * Atomicity: we read a small batch ordered by `overallScore`, then update
 * the first row whose `usedAt` is still null in a single `updateMany`
 * gated by `id`. SQLite serializes writes so two concurrent
 * `TriggerResearch` runs will not pick the same row — at most one
 * `updateMany` will report `count: 1` for a given candidate.
 */
export async function claimTopResearchConcept(): Promise<{
  id: string;
  concept: ContentConcept;
} | null> {
  // Globally rank all unused concepts by the denormalized `overallScore`
  // column, with `createdAt` as a tie-breaker so newer-but-equally-ranked
  // concepts win. The composite (usedAt, overallScore) index keeps this
  // query cheap even as the backlog grows.
  const candidates = await prisma.contentResearch.findMany({
    where: { usedAt: null },
    orderBy: [{ overallScore: "desc" }, { createdAt: "desc" }],
  });
  type Candidate = typeof candidates[number];
  type Ranked = { row: Candidate; parsed: ContentConcept };
  const ranked: Ranked[] = candidates
    .map((row: Candidate): { row: Candidate; parsed: ContentConcept | null } => {
      let parsed: ContentConcept | null = null;
      try {
        parsed = JSON.parse(row.data) as ContentConcept;
      } catch {
        parsed = null;
      }
      return { row, parsed };
    })
    .filter((x: { row: Candidate; parsed: ContentConcept | null }): x is Ranked => !!x.parsed);

  for (const c of ranked) {
    const claimed = await prisma.contentResearch.updateMany({
      where: { id: c.row.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count === 1) {
      return { id: c.row.id, concept: c.parsed };
    }
  }
  return null;
}
