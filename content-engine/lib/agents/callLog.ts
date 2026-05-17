import type { AnthropicModel } from "@/lib/integrations/anthropic";
import { estimateCostUsd } from "@/lib/integrations/anthropic";

/**
 * Structured record of a single agent call. The orchestrator persists an array
 * of these onto `ContentItem.metadata.agentCalls` so we have a per-item audit
 * trail of which model/tokens/cost were spent generating that piece of content.
 */
export interface AgentCall {
  agent: string;
  model: AnthropicModel;
  stubbed: boolean;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
  retries: number;
  at: string; // ISO timestamp
}

export interface BuildCallLogInput {
  agent: string;
  model: AnthropicModel;
  stubbed: boolean;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  retries?: number;
}

export function buildCallLog(input: BuildCallLogInput): AgentCall {
  const {
    agent,
    model,
    stubbed,
    inputTokens,
    outputTokens,
    durationMs,
    retries = 0,
  } = input;
  return {
    agent,
    model,
    stubbed,
    inputTokens,
    outputTokens,
    costUsd: Number(estimateCostUsd(model, inputTokens, outputTokens).toFixed(6)),
    durationMs,
    retries,
    at: new Date().toISOString(),
  };
}
