import { complete } from "@/lib/integrations/anthropic";
import { buildCallLog, type AgentCall } from "@/lib/agents/callLog";
import {
  CAGLIARI_BRAND_VOICE,
  CLUB_TERMINOLOGY,
  ITALIAN_FOOTBALL_VOCABULARY,
  PLATFORM_CONSTRAINTS,
  languageGuidance,
  platformGuidance,
  type Language,
  type Platform,
} from "@/lib/agents/brandVoice";

export interface AdaptContentInput {
  sourceText: string;
  sourceLang: Language;
  targetLang: Language;
  contentType: string; // "caption" | "headline" | "bodyText" | "email" | etc.
  platform: Platform;
}

export interface AdaptContentWithCall {
  text: string;
  call: AgentCall;
}

// Hashtags and proper nouns that must survive translation untouched. Anything
// in this list is masked before sending to the model and restored on the way
// back, so the model can never accidentally "translate" #ForzaCasteddu into
// "#GoCagliari" or similar.
const PRESERVE_TOKENS_RE =
  /(#\w[\w\u00C0-\u017F]*|@\w[\w.]*|\bUnipol Domus\b|\bRossoblù\b|\bI Quattro Mori\b|\bCasteddu\b|\bSardegna Arena\b|\bCagliari Calcio\b|\bSerie A\b)/g;

interface MaskedText {
  masked: string;
  tokens: string[];
}

function maskPreservedTokens(text: string): MaskedText {
  const tokens: string[] = [];
  const masked = text.replace(PRESERVE_TOKENS_RE, (m) => {
    const idx = tokens.length;
    tokens.push(m);
    return `__KEEP_${idx}__`;
  });
  return { masked, tokens };
}

function restorePreservedTokens(text: string, tokens: string[]): string {
  return text.replace(/__KEEP_(\d+)__/g, (_, n) => tokens[Number(n)] ?? "");
}

function buildSystemPrompt(input: AdaptContentInput): string {
  const directionLabel =
    input.sourceLang === "en" && input.targetLang === "it"
      ? "English → Italian"
      : input.sourceLang === "it" && input.targetLang === "en"
        ? "Italian → English"
        : `${input.sourceLang} → ${input.targetLang}`;

  return [
    `You are the Translation/Adaptation Agent for Cagliari Calcio (${directionLabel}).`,
    "Your job is cultural adaptation, not literal translation. Rewrite so a native speaker in the target market would never guess this started in another language.",
    CAGLIARI_BRAND_VOICE,
    CLUB_TERMINOLOGY,
    ITALIAN_FOOTBALL_VOCABULARY,
    platformGuidance(input.platform, input.targetLang),
    languageGuidance(input.targetLang),
    "",
    "Hard rules:",
    "- Preserve every `__KEEP_N__` placeholder exactly as-is. Do NOT translate, reorder fields inside them, or change spacing around them — they will be substituted back to hashtags/proper nouns after you respond.",
    "- Italian audiences expect warmth and emotion; English audiences expect crispness and information density. Adjust accordingly.",
    "- Emoji usage differs between EN and IT — keep the spirit, not the count.",
    "- Output ONLY the adapted text. No commentary, no quotes, no explanations.",
  ].join("\n");
}

function buildUserPrompt(input: AdaptContentInput, masked: string): string {
  return [
    `Content type: ${input.contentType}`,
    `Platform: ${input.platform}`,
    `Source language: ${input.sourceLang}`,
    `Target language: ${input.targetLang}`,
    "",
    "Source text (placeholders __KEEP_N__ must be preserved verbatim):",
    "---",
    masked,
    "---",
    "Return only the adapted text in the target language.",
  ].join("\n");
}

function fieldMaxFor(
  platform: Platform,
  contentType: string,
): number | null {
  const c = PLATFORM_CONSTRAINTS[platform];
  switch (contentType.toLowerCase()) {
    case "caption":
      return c.captionMax;
    case "headline":
      return c.headlineMax;
    case "subheadline":
      return c.subheadlineMax;
    case "body":
    case "bodytext":
    case "email":
      return c.bodyMax;
    case "cta":
    case "ctatext":
      return c.ctaMax;
    case "alt":
    case "alttext":
      return c.altTextMax;
    default:
      return null;
  }
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  if (max <= 1) return s.slice(0, max);
  return s.slice(0, max - 1).trimEnd() + "…";
}

/**
 * Restore masked tokens AND re-append any that the model dropped. Always run
 * this after every model response so the retry path preserves hashtags and
 * proper nouns just as faithfully as the first-pass path.
 */
function restoreAndReconcile(raw: string, tokens: string[]): string {
  let text = restorePreservedTokens(raw.trim(), tokens);
  const missing = tokens.filter((t) => !text.includes(t));
  if (missing.length) {
    text = `${text} ${missing.join(" ")}`.trim();
  }
  return text;
}

/**
 * Length-bound a translation output without sacrificing preserved tokens.
 *
 * Strategy: split into [body | preservedTail], where preservedTail is the
 * space-joined list of every preserved token (hashtags / proper nouns) found
 * in `text`, in their original order. We then truncate only the body so the
 * tail survives intact. If the tail alone already exceeds `max`, we fall back
 * to plain truncation — at that point the platform limit is incompatible with
 * the preservation contract and the caller will see clipped hashtags rather
 * than a silent overflow.
 */
function clampPreserving(
  text: string,
  tokens: string[],
  max: number,
): string {
  if (text.length <= max) return text;

  const present = tokens.filter((t) => text.includes(t));
  if (present.length === 0) return truncate(text, max);

  // Remove preserved tokens from the body so we can re-append them at the end.
  let body = text;
  for (const t of present) {
    // Replace all occurrences; escape regex metacharacters in the token.
    const safe = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    body = body.replace(new RegExp(safe, "g"), "");
  }
  body = body.replace(/\s{2,}/g, " ").trim();

  const tail = present.join(" ");
  if (tail.length >= max) return truncate(text, max);

  // Reserve one space between body and tail.
  const bodyBudget = max - tail.length - 1;
  if (bodyBudget <= 0) return tail.slice(0, max);

  const clippedBody =
    body.length <= bodyBudget ? body : truncate(body, bodyBudget);
  const joined = clippedBody ? `${clippedBody} ${tail}` : tail;
  return joined.length <= max ? joined : truncate(joined, max);
}

/**
 * Culturally adapt a single piece of text between EN and IT. Hashtags, handles,
 * stadium and team names are masked before sending to the model and restored
 * after, so they survive the round-trip unchanged.
 *
 * Same-language calls (e.g. `en → en`) short-circuit and return the source
 * text unchanged, with a zero-cost call log entry.
 */
export async function adaptContentWithCall(
  input: AdaptContentInput,
): Promise<AdaptContentWithCall> {
  if (input.sourceLang === input.targetLang) {
    return {
      text: input.sourceText,
      call: buildCallLog({
        agent: "translationAgent",
        model: "claude-sonnet-4-5",
        stubbed: true,
        inputTokens: 0,
        outputTokens: 0,
        durationMs: 0,
        retries: 0,
      }),
    };
  }

  const { masked, tokens } = maskPreservedTokens(input.sourceText);
  const systemPrompt = buildSystemPrompt(input);
  const userPrompt = buildUserPrompt(input, masked);

  const r = await complete(systemPrompt, userPrompt, {
    model: "claude-sonnet-4-5",
    maxTokens: 1024,
    temperature: 0.5,
  });

  let text = restoreAndReconcile(r.text, tokens);

  const max = fieldMaxFor(input.platform, input.contentType);
  let retries = 0;
  let totalInput = r.inputTokens;
  let totalOutput = r.outputTokens;
  let totalDuration = r.durationMs;

  if (max && text.length > max) {
    retries += 1;
    const retry = await complete(
      systemPrompt,
      `${userPrompt}\n\nYour previous output exceeded the ${max}-character limit for this ${input.contentType}. Rewrite it shorter while keeping every __KEEP_N__ placeholder intact.`,
      { model: "claude-sonnet-4-5", maxTokens: 1024, temperature: 0.4 },
    );
    totalInput += retry.inputTokens;
    totalOutput += retry.outputTokens;
    totalDuration += retry.durationMs;
    const retried = restoreAndReconcile(retry.text, tokens);
    text = retried.length <= max ? retried : clampPreserving(retried, tokens, max);
  }

  return {
    text,
    call: buildCallLog({
      agent: "translationAgent",
      model: r.model,
      stubbed: r.stubbed,
      inputTokens: totalInput,
      outputTokens: totalOutput,
      durationMs: totalDuration,
      retries,
    }),
  };
}

/**
 * Spec-compliant entry point: returns ONLY the adapted text string from the
 * task description. Call-log metadata is exposed via `adaptContentWithCall`
 * for the API route / orchestrator that need to persist it.
 */
export async function adaptContent(input: AdaptContentInput): Promise<string> {
  const { text } = await adaptContentWithCall(input);
  return text;
}
