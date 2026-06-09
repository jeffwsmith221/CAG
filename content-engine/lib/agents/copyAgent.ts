import { z } from "zod";
import { complete } from "@/lib/integrations/anthropic";
import { buildCallLog, type AgentCall } from "@/lib/agents/callLog";
import {
  CAGLIARI_BRAND_VOICE,
  CLUB_TERMINOLOGY,
  ITALIAN_FOOTBALL_VOCABULARY,
  PLATFORM_CONSTRAINTS,
  intentGuidance,
  languageGuidance,
  platformGuidance,
  type ContentTone,
  type Language,
  type Platform,
} from "@/lib/agents/brandVoice";
import type { ContentIntent } from "@/lib/content/activityMap";

export interface GenerateCopyInput {
  concept: string;
  platform: Platform;
  language: Language;
  tone: ContentTone;
  /** Optional editorial intent — pulls in per-intent guidance from the brand voice. */
  intent?: ContentIntent;
  template?: { id?: string; name?: string; description?: string };
}

export interface CopyResult {
  headline: string;
  subheadline: string;
  bodyText: string;
  caption: string;
  hashtags: string[];
  ctaText: string;
  altText: string;
}

export interface GenerateCopyWithCall {
  result: CopyResult;
  call: AgentCall;
}

const copySchema = z.object({
  headline: z.string().min(1),
  subheadline: z.string().min(1),
  bodyText: z.string().min(1),
  caption: z.string().min(1),
  hashtags: z.array(z.string()),
  ctaText: z.string().min(1),
  altText: z.string().min(1),
});

function buildSystemPrompt(
  platform: Platform,
  language: Language,
  tone: ContentTone,
  intent?: ContentIntent,
): string {
  return [
    "You are the Copy Agent for Cagliari Calcio's content engine.",
    CAGLIARI_BRAND_VOICE,
    CLUB_TERMINOLOGY,
    ITALIAN_FOOTBALL_VOCABULARY,
    platformGuidance(platform, language),
    languageGuidance(language),
    `Editorial tone for this piece: ${tone}.`,
    ...(intent ? [intentGuidance(intent)] : []),
    "",
    "Respond with a single JSON object — no prose, no markdown fences — matching exactly:",
    `{
  "headline": string,
  "subheadline": string,
  "bodyText": string,
  "caption": string,
  "hashtags": string[],
  "ctaText": string,
  "altText": string
}`,
    "Hashtags must be an array of strings, each starting with '#'. Stay within all platform limits stated above.",
  ].join("\n");
}

function buildUserPrompt(input: GenerateCopyInput): string {
  const tmpl = input.template
    ? `\nTemplate context: ${[input.template.name, input.template.description]
        .filter(Boolean)
        .join(" — ")}`
    : "";
  return [
    `Concept: ${input.concept}`,
    `Platform: ${input.platform}`,
    `Language: ${input.language}`,
    `Tone: ${input.tone}`,
    tmpl,
    "",
    "Return the JSON object now.",
  ].join("\n");
}

function tryParseJson(raw: string): unknown {
  const trimmed = raw.trim();
  // Strip ```json fences if the model wrapped its answer.
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  const body = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(body);
  } catch {
    // Last-ditch: find the first {...} block.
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

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  if (max <= 1) return s.slice(0, max);
  return s.slice(0, max - 1).trimEnd() + "…";
}

/**
 * Enforce platform constraints by clipping. We attempt a soft retry (handled by
 * the caller) before falling back to deterministic truncation so we never emit
 * silent overflow.
 */
function enforceConstraints(
  copy: CopyResult,
  platform: Platform,
): { copy: CopyResult; violated: boolean } {
  const c = PLATFORM_CONSTRAINTS[platform];
  let violated = false;

  const check = (s: string, max: number): string => {
    if (s.length > max) {
      violated = true;
      return truncate(s, max);
    }
    return s;
  };

  const cleanedHashtags = copy.hashtags
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => (h.startsWith("#") ? h : `#${h}`));
  let hashtags = cleanedHashtags;
  if (hashtags.length > c.maxHashtags) {
    violated = true;
    hashtags = hashtags.slice(0, c.maxHashtags);
  }

  return {
    violated,
    copy: {
      headline: check(copy.headline, c.headlineMax),
      subheadline: check(copy.subheadline, c.subheadlineMax),
      bodyText: check(copy.bodyText, c.bodyMax),
      caption: check(copy.caption, c.captionMax),
      ctaText: check(copy.ctaText, c.ctaMax),
      altText: check(copy.altText, c.altTextMax),
      hashtags,
    },
  };
}

/**
 * Generate platform/language-aware copy for a single concept. Uses Claude
 * Sonnet 4.5 in production and a deterministic stub in dev. Always returns a
 * fully-populated `CopyResult` — overflow is corrected with one retry pass
 * followed by hard truncation rather than silently ignored.
 */
export async function generateCopyWithCall(
  input: GenerateCopyInput,
): Promise<GenerateCopyWithCall> {
  const systemPrompt = buildSystemPrompt(
    input.platform,
    input.language,
    input.tone,
    input.intent,
  );
  const userPrompt = buildUserPrompt(input);

  let retries = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalDuration = 0;
  let stubbed = false;
  let model: import("@/lib/integrations/anthropic").AnthropicModel =
    "claude-sonnet-4-5";

  const runOnce = async (extraInstruction?: string) => {
    const finalUser = extraInstruction
      ? `${userPrompt}\n\n${extraInstruction}`
      : userPrompt;
    const r = await complete(systemPrompt, finalUser, {
      model: "claude-sonnet-4-5",
      maxTokens: 1024,
    });
    totalInputTokens += r.inputTokens;
    totalOutputTokens += r.outputTokens;
    totalDuration += r.durationMs;
    stubbed = r.stubbed;
    model = r.model;
    return r.text;
  };

  const parseAndValidate = (raw: string): CopyResult | null => {
    const parsed = tryParseJson(raw);
    if (!parsed) return null;
    const result = copySchema.safeParse(parsed);
    return result.success ? result.data : null;
  };

  let raw = await runOnce();
  let copy = parseAndValidate(raw);

  if (!copy) {
    retries += 1;
    raw = await runOnce(
      "Your previous response was not valid JSON. Return ONLY the JSON object — no prose, no fences.",
    );
    copy = parseAndValidate(raw);
  }

  if (!copy) {
    // Unrecoverable parse failure — fail explicitly so the caller can surface it.
    throw new Error(
      "copyAgent: model output did not match the required JSON schema after retry",
    );
  }

  let { copy: enforced, violated } = enforceConstraints(copy, input.platform);

  if (violated) {
    retries += 1;
    const c = PLATFORM_CONSTRAINTS[input.platform];
    raw = await runOnce(
      `Your previous output exceeded one or more platform limits for ${input.platform}. ` +
        `Rewrite so every field fits: caption ≤ ${c.captionMax}, headline ≤ ${c.headlineMax}, ` +
        `subheadline ≤ ${c.subheadlineMax}, body ≤ ${c.bodyMax}, CTA ≤ ${c.ctaMax}, ` +
        `altText ≤ ${c.altTextMax}, hashtags ≤ ${c.maxHashtags}.`,
    );
    const retried = parseAndValidate(raw);
    if (retried) {
      const second = enforceConstraints(retried, input.platform);
      enforced = second.copy;
    }
    // If the retry parses-fails, we keep the truncated first pass — overflow is
    // already prevented because `enforced` was clipped.
  }

  const call = buildCallLog({
    agent: "copyAgent",
    model,
    stubbed,
    inputTokens: totalInputTokens,
    outputTokens: totalOutputTokens,
    durationMs: totalDuration,
    retries,
  });

  return { result: enforced, call };
}

/**
 * Spec-compliant entry point: returns ONLY the `CopyResult` shape from the
 * task description. Call-log metadata is exposed via `generateCopyWithCall`
 * for the API route / orchestrator that need to persist it.
 */
export async function generateCopy(
  input: GenerateCopyInput,
): Promise<CopyResult> {
  const { result } = await generateCopyWithCall(input);
  return result;
}
