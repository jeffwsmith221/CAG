// NOTE: This module is named `anthropic.ts` for historical reasons — it used
// to wrap the Anthropic SDK. It now wraps OpenAI under the same exported API
// so the rest of the content engine (copyAgent, researchAgent, translationAgent)
// continues to work unchanged. The `AnthropicModel` type and `complete()`
// signature are preserved; model names are remapped to OpenAI equivalents
// inside this file only.

import OpenAI from "openai";
import { createHash } from "crypto";

export type AnthropicModel =
  | "claude-sonnet-4-5"
  | "claude-haiku-4-5"
  | "claude-opus-4";

export interface CompleteOptions {
  model?: AnthropicModel;
  maxTokens?: number;
  temperature?: number;
}

export interface CompletionResult {
  text: string;
  model: AnthropicModel;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  stubbed: boolean;
}

// Map our internal model aliases to actual OpenAI model strings.
// sonnet/opus → gpt-4o (top-tier reasoning), haiku → gpt-4o-mini (cheap+fast).
const MODEL_MAP: Record<AnthropicModel, string> = {
  "claude-sonnet-4-5": "gpt-4o",
  "claude-opus-4": "gpt-4o",
  "claude-haiku-4-5": "gpt-4o-mini",
};

// Per-million-token USD pricing for cost estimation. OpenAI list prices as of
// 2025-Q2; keys are still the AnthropicModel aliases so callers don't break.
const PRICING: Record<AnthropicModel, { input: number; output: number }> = {
  "claude-sonnet-4-5": { input: 2.5, output: 10 },
  "claude-opus-4": { input: 2.5, output: 10 },
  "claude-haiku-4-5": { input: 0.15, output: 0.6 },
};

export function estimateCostUsd(
  model: AnthropicModel,
  inputTokens: number,
  outputTokens: number,
): number {
  const p = PRICING[model] ?? PRICING["claude-sonnet-4-5"];
  return (
    (inputTokens * p.input) / 1_000_000 +
    (outputTokens * p.output) / 1_000_000
  );
}

function roughTokenCount(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

let cachedClient: OpenAI | null = null;
function getClient(): OpenAI | null {
  if (!process.env.OPENAI_API_KEY) return null;
  if (!cachedClient) {
    cachedClient = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return cachedClient;
}

export function isStubMode(): boolean {
  return !process.env.OPENAI_API_KEY;
}

/**
 * Build a deterministic stub response keyed on (systemPrompt, userPrompt, model).
 * Used when OPENAI_API_KEY is unset so the rest of the engine still works in dev.
 */
function buildStub(
  systemPrompt: string,
  userPrompt: string,
  model: AnthropicModel,
): string {
  const seed = createHash("sha256")
    .update(`${model}::${systemPrompt}::${userPrompt}`)
    .digest("hex")
    .slice(0, 8);

  const wantsJson = /respond.*json|return.*json|```json/i.test(
    `${systemPrompt}\n${userPrompt}`,
  );

  const isItalian = /lingua italiana|language.*['"]?it['"]?|italian/i.test(
    `${systemPrompt}\n${userPrompt}`,
  );
  const platformMatch = userPrompt.match(
    /platform[":\s]+['"]?(instagram|tiktok|facebook|x|twitter|weibo|email)['"]?/i,
  );
  const platform = (platformMatch?.[1] || "instagram").toLowerCase();

  if (wantsJson) {
    const headline = `Forza Cagliari — ${seed}`;
    const sub = isItalian
      ? "Il cuore rossoblù non si ferma mai"
      : "The Rossoblù heart never stops";
    const body = isItalian
      ? "Un altro capitolo della nostra storia all'Unipol Domus. Insieme, sempre."
      : "Another chapter of our story at Unipol Domus. Together, always.";
    const caption = isItalian
      ? `Forza Cagliari! 🔴🔵 Insieme verso la prossima sfida. (${seed})`
      : `Forza Cagliari! 🔴🔵 Together to the next challenge. (${seed})`;
    const cta = isItalian ? "Scopri di più" : "Find out more";
    const hashtags =
      platform === "x"
        ? ["#ForzaCasteddu", "#CagliariCalcio"]
        : [
            "#ForzaCasteddu",
            "#CagliariCalcio",
            "#Rossoblù",
            "#IQuattroMori",
            "#SerieA",
          ];
    const altText = isItalian
      ? "Tifosi rossoblù allo stadio Unipol Domus"
      : "Rossoblù supporters at the Unipol Domus stadium";

    return JSON.stringify({
      headline,
      subheadline: sub,
      bodyText: body,
      caption,
      hashtags,
      ctaText: cta,
      altText,
    });
  }

  return isItalian
    ? `Forza Cagliari! Il cuore rossoblù vibra ancora all'Unipol Domus. (${seed})`
    : `Come on Cagliari! The Rossoblù heart beats again at Unipol Domus. (${seed})`;
}

/**
 * Run a single completion against OpenAI, or against the deterministic stub
 * when `OPENAI_API_KEY` is not set.
 *
 * The function never throws on missing credentials — stub mode is the
 * documented fallback so the rest of the content engine works in dev.
 */
export async function complete(
  systemPrompt: string,
  userPrompt: string,
  opts: CompleteOptions = {},
): Promise<CompletionResult> {
  const model = opts.model ?? "claude-sonnet-4-5";
  const maxTokens = opts.maxTokens ?? 1024;
  const temperature = opts.temperature ?? 0.7;
  const start = Date.now();

  const client = getClient();
  if (!client) {
    const text = buildStub(systemPrompt, userPrompt, model);
    return {
      text,
      model,
      inputTokens: roughTokenCount(systemPrompt) + roughTokenCount(userPrompt),
      outputTokens: roughTokenCount(text),
      durationMs: Date.now() - start,
      stubbed: true,
    };
  }

  const openaiModel = MODEL_MAP[model] ?? MODEL_MAP["claude-sonnet-4-5"];

  // If the system prompt asks for JSON, enable structured response_format so
  // we never get prose around the object.
  const wantsJson = /respond.*json|return.*json|json object/i.test(systemPrompt);

  const resp = await client.chat.completions.create({
    model: openaiModel,
    max_tokens: maxTokens,
    temperature,
    ...(wantsJson ? { response_format: { type: "json_object" as const } } : {}),
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });

  const text = (resp.choices[0]?.message?.content ?? "").trim();

  return {
    text,
    model,
    inputTokens: resp.usage?.prompt_tokens ?? 0,
    outputTokens: resp.usage?.completion_tokens ?? 0,
    durationMs: Date.now() - start,
    stubbed: false,
  };
}
