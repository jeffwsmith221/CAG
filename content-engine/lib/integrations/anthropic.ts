import Anthropic from "@anthropic-ai/sdk";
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

// Per-million-token USD pricing used for cost estimation. Numbers are approximate
// and intentionally local so the rest of the system can compute a cost figure
// without an extra network call. Update as Anthropic pricing changes.
const PRICING: Record<AnthropicModel, { input: number; output: number }> = {
  "claude-sonnet-4-5": { input: 3, output: 15 },
  "claude-haiku-4-5": { input: 0.8, output: 4 },
  "claude-opus-4": { input: 15, output: 75 },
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
  // Anthropic's rule of thumb is ~4 chars per token for English. Italian runs a
  // touch longer; this is only used for stub-mode logging so precision is fine.
  return Math.max(1, Math.ceil(text.length / 4));
}

let cachedClient: Anthropic | null = null;
function getClient(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  if (!cachedClient) {
    cachedClient = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return cachedClient;
}

export function isStubMode(): boolean {
  return !process.env.ANTHROPIC_API_KEY;
}

/**
 * Build a deterministic stub response keyed on (systemPrompt, userPrompt, model).
 * The shape is a JSON object when the prompt asks for JSON, otherwise a
 * short prose blob. The orchestrator only needs the output to be parseable and
 * stable across calls — actual copy quality comes from the real API.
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

  // Try to detect language and platform from the prompt to make stubs more useful.
  const isItalian = /lingua italiana|language.*['"]?it['"]?|italian/i.test(
    `${systemPrompt}\n${userPrompt}`,
  );
  const platformMatch = userPrompt.match(
    /platform[":\s]+['"]?(instagram|tiktok|facebook|x|twitter|weibo|email)['"]?/i,
  );
  const platform = (platformMatch?.[1] || "instagram").toLowerCase();

  if (wantsJson) {
    const headline = isItalian
      ? `Forza Cagliari — ${seed}`
      : `Forza Cagliari — ${seed}`;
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

  // Plain-text stub for the translation agent.
  return isItalian
    ? `Forza Cagliari! Il cuore rossoblù vibra ancora all'Unipol Domus. (${seed})`
    : `Come on Cagliari! The Rossoblù heart beats again at Unipol Domus. (${seed})`;
}

/**
 * Run a single completion against Anthropic Claude, or against the
 * deterministic stub when `ANTHROPIC_API_KEY` is not set.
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

  const resp = await client.messages.create({
    model,
    max_tokens: maxTokens,
    temperature,
    system: systemPrompt,
    messages: [{ role: "user", content: userPrompt }],
  });

  const text = resp.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("")
    .trim();

  return {
    text,
    model,
    inputTokens: resp.usage?.input_tokens ?? 0,
    outputTokens: resp.usage?.output_tokens ?? 0,
    durationMs: Date.now() - start,
    stubbed: false,
  };
}
