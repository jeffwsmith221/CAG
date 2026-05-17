import path from "path";
import fs from "fs/promises";
import { generateCopyWithCall } from "@/lib/agents/copyAgent";
import { adaptContentWithCall } from "@/lib/agents/translationAgent";
import {
  runResearchAgent,
  claimTopResearchConcept,
  type ContentConcept,
} from "@/lib/agents/researchAgent";
import {
  TEMPLATE_REGISTRY,
  renderRegisteredTemplate,
} from "@/lib/render/puppeteer";
import type {
  ContentTone,
  Language,
  Platform,
} from "@/lib/agents/brandVoice";
import type { AgentCall } from "@/lib/agents/callLog";
import type { CopyResult } from "@/lib/agents/copyAgent";
import {
  engineerImagePrompt,
  type AspectRatio,
  type EntityProfile,
  type HiggsfieldModel,
  type HiggsfieldPrompt,
  type ImageStyle,
} from "@/lib/agents/imagePromptAgent";
import {
  generateContentImage,
  isHiggsfieldStubMode,
} from "@/lib/integrations/higgsfield";

export type NodeType =
  | "TriggerManual"
  | "TriggerScheduled"
  | "TriggerResearch"
  | "TriggerWebhook"
  | "ResearchAgent"
  | "CopyAgent"
  | "TranslationAgent"
  | "ImagePromptAgent"
  | "VideoPromptAgent"
  | "HTMLTemplate"
  | "PuppeteerRender"
  | "HiggsfieldImage"
  | "SeedanceVideo"
  | "EmailRender"
  | "LanguageSplitter"
  | "PlatformSplitter"
  | "Conditional"
  | "Loop"
  | "ApprovalGate"
  | "Scheduler"
  | "Publish"
  | "Storage"
  | "Notify";

/**
 * Branch context: the unit of work that flows along an edge.
 *
 * Every node handler receives a list of incoming contexts and returns a list
 * of outgoing contexts. Splitters fan out (1 → N); most nodes pass through
 * (1 → 1, mutated); joins concatenate. Final ContentItems are built from the
 * contexts that reach a Storage/leaf node with copy + html populated.
 */
export interface BranchContext {
  concept: string;
  platform?: Platform;
  format?: string;
  language?: Language;
  tone?: ContentTone;
  templateId?: string;
  copy?: CopyResult;
  html?: string;
  imagePath?: string;
  videoPath?: string;
  videoJobId?: string;
  variables: Record<string, unknown>;
  agentCalls: AgentCall[];
  meta: Record<string, unknown>;
}

export interface HandlerArgs {
  runId: string;
  batchId: string;
  nodeId: string;
  nodeType: NodeType;
  config: Record<string, unknown>;
  inputs: BranchContext[];
  log: (message: string, data?: unknown) => void;
}

export type NodeHandler = (args: HandlerArgs) => Promise<BranchContext[]>;

/**
 * Pause sentinel: handlers throw this to suspend the run (e.g. ApprovalGate).
 * The orchestrator catches it and marks the run as `awaiting_approval` rather
 * than `failed`.
 */
export class WorkflowPause extends Error {
  constructor(public reason: string, public data?: unknown) {
    super(reason);
    this.name = "WorkflowPause";
  }
}

function cloneCtx(ctx: BranchContext): BranchContext {
  return {
    ...ctx,
    variables: { ...ctx.variables },
    agentCalls: [...ctx.agentCalls],
    meta: { ...ctx.meta },
  };
}

function mergeInputs(inputs: BranchContext[]): BranchContext {
  if (inputs.length === 0) {
    return {
      concept: "",
      variables: {},
      agentCalls: [],
      meta: {},
    };
  }
  if (inputs.length === 1) return cloneCtx(inputs[0]);
  // Multiple inputs — first wins for scalars; arrays/maps merged.
  const base = cloneCtx(inputs[0]);
  for (let i = 1; i < inputs.length; i += 1) {
    const r = inputs[i];
    base.agentCalls.push(...r.agentCalls);
    base.variables = { ...r.variables, ...base.variables };
    base.meta = { ...r.meta, ...base.meta };
  }
  return base;
}

function asStr(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}
function asArr(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

// ─── Handler implementations ─────────────────────────────────────────────────

const handleManualTrigger: NodeHandler = async ({ inputs, config, log }) => {
  // The trigger seeds the very first context with the concept the user typed
  // in the run modal. The configured "Default Concept" is used only as a
  // fallback for scheduled / unattended runs.
  const merged = mergeInputs(inputs);
  if (!merged.concept) {
    merged.concept = asStr(config.concept, merged.concept);
  }
  log(`Trigger fired with concept: "${merged.concept}"`);
  return [merged];
};

const handleScheduledTrigger: NodeHandler = handleManualTrigger;
const handleWebhookTrigger: NodeHandler = handleManualTrigger;
/**
 * TriggerResearch: claim the top-ranked unused ContentResearch row and inject
 * it as the seed concept. If the queue is empty, run the agent once to
 * refill, then claim again. Falls back to the configured topic when nothing
 * is available so the rest of the workflow still has a non-empty concept.
 */
const handleResearchTrigger: NodeHandler = async ({ inputs, config, log }) => {
  const merged = mergeInputs(inputs);
  const topic = asStr(config.topic);

  let claimed = await claimTopResearchConcept();
  if (!claimed) {
    log("Research queue empty — running research agent to refill");
    try {
      await runResearchAgent({ topic, triggerSource: "scheduled" });
      claimed = await claimTopResearchConcept();
    } catch (e) {
      log(`Research refill failed: ${(e as Error).message}`);
    }
  }

  if (claimed) {
    merged.concept = claimed.concept.topic;
    if (claimed.concept.suggestedPlatforms?.length && !merged.platform) {
      merged.platform = claimed.concept.suggestedPlatforms[0];
    }
    merged.variables = {
      ...merged.variables,
      CONCEPT: claimed.concept.topic,
      ANGLE: claimed.concept.angle,
      FOCUS: claimed.concept.suggestedFocus,
    };
    merged.meta.research = {
      id: claimed.id,
      topic: claimed.concept.topic,
      angle: claimed.concept.angle,
      scores: claimed.concept.scores,
      overallScore: claimed.concept.overallScore,
      hashtags: claimed.concept.hashtags,
      commercialHook: claimed.concept.commercialHook ?? null,
    };
    log(`Research trigger consumed "${claimed.concept.topic}" (score ${claimed.concept.overallScore})`);
  } else {
    if (topic && !merged.concept) merged.concept = topic;
    merged.meta.researchTopic = topic;
    log(`Research trigger — no concept available, falling back to topic "${topic}"`);
  }
  return [merged];
};

/**
 * ResearchAgent (mid-workflow): run a fresh research pass scoped to the
 * incoming concept and attach the ranked concepts onto each branch's meta
 * so downstream nodes (CopyAgent, ImagePromptAgent) can reference them.
 */
const handleResearchAgent: NodeHandler = async ({ inputs, config, log }) => {
  const maxRaw = config.maxIdeas;
  const maxConcepts = typeof maxRaw === "number" ? maxRaw : parseInt(String(maxRaw ?? "5"), 10);
  const out: BranchContext[] = [];
  for (const inp of inputs) {
    let concepts: ContentConcept[] = [];
    try {
      const result = await runResearchAgent({
        topic: inp.concept,
        maxConcepts: Number.isNaN(maxConcepts) ? 5 : maxConcepts,
        triggerSource: "manual",
      });
      concepts = result.concepts;
      log(`ResearchAgent produced ${concepts.length} concepts from ${result.signalsConsidered} signals`);
    } catch (e) {
      log(`ResearchAgent failed, passing concept through: ${(e as Error).message}`);
    }
    const ctx = cloneCtx(inp);
    if (concepts.length > 0) {
      const top = concepts[0];
      // Replace the concept with the strongest ranked angle so downstream
      // copy/image agents work from the freshly-researched topic.
      ctx.concept = top.topic;
      ctx.variables = {
        ...ctx.variables,
        CONCEPT: top.topic,
        ANGLE: top.angle,
        FOCUS: top.suggestedFocus,
      };
      ctx.meta.research = {
        topConcept: top,
        alternates: concepts.slice(1),
      };
    }
    out.push(ctx);
  }
  return out;
};

const handleCopyAgent: NodeHandler = async ({ inputs, config, log }) => {
  const platformCfg = asStr(config.platform, "instagram") as Platform;
  const langCfg = asStr(config.language, "both") as Language | "both";
  const toneCfg = asStr(config.tone, "informative") as ContentTone;

  // Build the full list of (input, platform, language, tone) combinations
  // first, then run them in parallel. The model calls are independent —
  // sequential awaiting was leaving wall-clock time on the table.
  type Job = { inp: BranchContext; platform: Platform; language: Language; tone: ContentTone };
  const jobs: Job[] = [];
  for (const inp of inputs) {
    const platform: Platform = (inp.platform as Platform) || platformCfg;
    const effectiveLang = (inp.language as Language | undefined) ??
      (langCfg === "both" ? undefined : (langCfg as Language));
    const langs: Language[] = effectiveLang ? [effectiveLang] : ["en", "it"];
    const tone = (inp.tone as ContentTone | undefined) ?? toneCfg;
    for (const language of langs) {
      jobs.push({ inp, platform, language, tone });
    }
  }

  const results = await Promise.all(
    jobs.map(async ({ inp, platform, language, tone }) => {
      log(`CopyAgent → ${platform}/${language} (${tone})`);
      const { result, call } = await generateCopyWithCall({
        concept: inp.concept,
        platform,
        language,
        tone,
      });
      const out = cloneCtx(inp);
      out.platform = platform;
      out.language = language;
      out.tone = tone;
      out.copy = result;
      out.agentCalls.push(call);
      out.variables = {
        ...out.variables,
        HEADLINE: result.headline,
        SUBHEADLINE: result.subheadline,
        BODY_TEXT: result.bodyText,
        CAPTION: result.caption,
        HASHTAGS: result.hashtags,
        CTA: result.ctaText,
        ALT_TEXT: result.altText,
        LANGUAGE: language,
      };
      return out;
    }),
  );
  return results;
};

const handleTranslationAgent: NodeHandler = async ({ inputs, config, log }) => {
  const from = asStr(config.from, "en") as Language;
  const to = asStr(config.to, "it") as Language;
  const fields: (keyof CopyResult)[] = [
    "headline",
    "subheadline",
    "bodyText",
    "caption",
    "ctaText",
    "altText",
  ];
  // Parallelize across both branches AND fields. Each adaptation is an
  // independent model call, so the whole step is bounded by the slowest
  // single field rather than the sum.
  const outputs = await Promise.all(
    inputs.map(async (inp) => {
      if (!inp.copy) {
        log("TranslationAgent skipped — no upstream copy on this branch");
        return cloneCtx(inp);
      }
      const platform: Platform = inp.platform || "instagram";
      const sourceCopy = inp.copy;
      const next: CopyResult = { ...sourceCopy };
      const results = await Promise.all(
        fields.map((f) =>
          adaptContentWithCall({
            sourceText: String(sourceCopy[f] ?? ""),
            sourceLang: from,
            targetLang: to,
            contentType: f,
            platform,
          }),
        ),
      );
      const calls: AgentCall[] = [];
      results.forEach((r, i) => {
        (next as unknown as Record<string, unknown>)[fields[i]] = r.text;
        calls.push(r.call);
      });
      log(`TranslationAgent ${from} → ${to} (${fields.length} fields)`);
      const out = cloneCtx(inp);
      out.language = to;
      out.copy = next;
      out.agentCalls.push(...calls);
      out.variables = {
        ...out.variables,
        HEADLINE: next.headline,
        SUBHEADLINE: next.subheadline,
        BODY_TEXT: next.bodyText,
        CAPTION: next.caption,
        CTA: next.ctaText,
        ALT_TEXT: next.altText,
        LANGUAGE: to,
      };
      return out;
    }),
  );
  return outputs;
};

function readPlayerEntity(inp: BranchContext): EntityProfile | null {
  const candidate =
    (inp.variables.playerEntity as EntityProfile | undefined) ??
    (inp.meta.playerEntity as EntityProfile | undefined);
  if (candidate && typeof candidate === "object" && typeof candidate.name === "string") {
    return candidate;
  }
  // Loose fallback: if upstream produced a PLAYER_NAME variable, treat as entity.
  const name = inp.variables.PLAYER_NAME ?? inp.variables.HEADLINE;
  if (inp.templateId?.includes("player") && typeof name === "string" && name.trim()) {
    return {
      name,
      number: typeof inp.variables.PLAYER_NUMBER === "string"
        ? (inp.variables.PLAYER_NUMBER as string)
        : undefined,
    };
  }
  return null;
}

const handleImagePromptAgent: NodeHandler = async ({ inputs, config, log }) => {
  const styleCfg = asStr(config.style, "editorial") as ImageStyle;
  const aspectCfg = asStr(config.aspectRatio) as AspectRatio | "";
  const intentCfg = asStr(config.intent) as
    | "player"
    | "marketing"
    | "commercial"
    | "matchday"
    | "";

  return inputs.map((inp) => {
    const out = cloneCtx(inp);
    const platform: Platform = out.platform ?? "instagram";
    const playerEntity = readPlayerEntity(out);
    const conceptForPrompt = out.copy?.headline
      ? `${out.concept} — headline: "${out.copy.headline}"`
      : out.concept;
    const prompt: HiggsfieldPrompt = engineerImagePrompt({
      concept: conceptForPrompt,
      platform,
      playerEntity,
      style: styleCfg,
      aspectRatio: aspectCfg || undefined,
      intent: intentCfg || undefined,
    });
    out.meta.imagePrompt = prompt;
    out.variables = {
      ...out.variables,
      IMAGE_PROMPT: prompt.prompt,
      IMAGE_MODEL: prompt.model,
      IMAGE_ASPECT_RATIO: prompt.aspect_ratio,
    };
    log(
      `ImagePromptAgent → model=${prompt.model} ratio=${prompt.aspect_ratio} style=${prompt.style}`,
    );
    return out;
  });
};

const handleVideoPromptAgent: NodeHandler = async ({ inputs, config, log }) => {
  log("VideoPromptAgent not yet implemented — emitting prompt placeholder");
  return inputs.map((inp) => {
    const out = cloneCtx(inp);
    out.meta.videoPrompt = `${out.copy?.headline ?? out.concept} — motion ${asStr(
      config.motion,
      "medium",
    )}`;
    return out;
  });
};

const handleHTMLTemplate: NodeHandler = async ({ inputs, config, log }) => {
  const templateId = asStr(config.templateId);
  let overrideVars: Record<string, unknown> = {};
  const raw = asStr(config.variables);
  if (raw.trim()) {
    try {
      overrideVars = JSON.parse(raw);
    } catch (e) {
      log(`HTMLTemplate variable JSON parse failed: ${(e as Error).message}`);
    }
  }
  return inputs.map((inp) => {
    const out = cloneCtx(inp);
    if (!templateId) {
      log("HTMLTemplate has no templateId set; skipping render selection");
      return out;
    }
    out.templateId = templateId;
    out.variables = { ...out.variables, ...overrideVars };
    // Derive platform/format from template registry when available so
    // downstream nodes / ContentItems get correct metadata.
    const entry = TEMPLATE_REGISTRY[templateId];
    if (entry) {
      const [plat, fmt] = entry.platform.split("-");
      if (!out.platform && plat) out.platform = plat as Platform;
      if (!out.format && fmt) out.format = fmt;
    }
    log(`HTMLTemplate selected: ${templateId}`);
    return out;
  });
};

const handlePuppeteerRender: NodeHandler = async ({ inputs, batchId, log }) => {
  const outputs: BranchContext[] = [];
  for (const inp of inputs) {
    if (!inp.templateId) {
      log("PuppeteerRender skipped — no templateId on branch");
      outputs.push(cloneCtx(inp));
      continue;
    }
    if (!TEMPLATE_REGISTRY[inp.templateId]) {
      log(`PuppeteerRender skipped — unknown templateId "${inp.templateId}"`);
      outputs.push(cloneCtx(inp));
      continue;
    }
    const language: Language = inp.language || "en";
    log(`PuppeteerRender → ${inp.templateId} (${language})`);
    const start = Date.now();
    const result = await renderRegisteredTemplate({
      templateId: inp.templateId,
      variables: inp.variables,
      batchId,
      language,
    });
    const out = cloneCtx(inp);
    out.imagePath = result.publicPath;
    out.html = `<!-- rendered ${inp.templateId} @ ${result.width}x${result.height ?? "auto"} -->`;
    out.meta.render = {
      durationMs: Date.now() - start,
      width: result.width,
      height: result.height,
      absolutePath: result.absolutePath,
    };
    outputs.push(out);
  }
  return outputs;
};

const handleHiggsfieldImage: NodeHandler = async ({ inputs, config, log }) => {
  const modelOverride = asStr(config.model) as HiggsfieldModel | "";
  const aspectOverride = asStr(config.aspectRatio) as AspectRatio | "";
  const styleOverride = asStr(config.style) as ImageStyle | "";
  // Generate in parallel — each call is independent.
  const results = await Promise.all(
    inputs.map(async (inp) => {
      const out = cloneCtx(inp);
      // Prefer an upstream ImagePromptAgent prompt; otherwise engineer one
      // on the fly from the concept so this node is usable standalone.
      let prompt: HiggsfieldPrompt | undefined =
        (out.meta.imagePrompt as HiggsfieldPrompt | undefined) ?? undefined;
      if (!prompt || typeof prompt !== "object" || !("prompt" in prompt)) {
        prompt = engineerImagePrompt({
          concept: out.copy?.headline ?? out.concept,
          platform: out.platform ?? "instagram",
          playerEntity: readPlayerEntity(out),
          style: (styleOverride as ImageStyle) || undefined,
          aspectRatio: (aspectOverride as AspectRatio) || undefined,
          model: (modelOverride as HiggsfieldModel) || undefined,
        });
        out.meta.imagePrompt = prompt;
      }
      // Allow node-level config to override the prompt's model/aspect.
      const effectivePrompt: HiggsfieldPrompt = {
        ...prompt,
        model: (modelOverride as HiggsfieldModel) || prompt.model,
        aspect_ratio: (aspectOverride as AspectRatio) || prompt.aspect_ratio,
        style: (styleOverride as ImageStyle) || prompt.style,
      };

      const result = await generateContentImage(effectivePrompt);
      out.imagePath = result.publicPath;
      // HERO_IMAGE_URL is what every template consumes for the hero shot.
      out.variables = {
        ...out.variables,
        HERO_IMAGE_URL: result.publicPath,
      };
      out.meta.higgsfield = {
        stubbed: result.stubbed,
        jobId: result.jobId,
        model: result.model,
        aspectRatio: result.aspectRatio,
        style: result.style,
        prompt: effectivePrompt.prompt,
        negativePrompt: effectivePrompt.negative_prompt,
        seedKey: effectivePrompt.seedKey,
        costUsd: result.costUsd,
        durationMs: result.durationMs,
        retries: result.retries,
      };
      log(
        `HiggsfieldImage → ${result.model}/${result.aspectRatio} job=${result.jobId} ${
          result.stubbed ? "(stub)" : ""
        } cost=$${result.costUsd.toFixed(4)}`,
      );
      return out;
    }),
  );
  if (isHiggsfieldStubMode()) {
    log("HiggsfieldImage running in stub mode — set HIGGSFIELD_API_KEY for live calls");
  }
  return results;
};

const handleSeedanceVideo: NodeHandler = async ({ inputs, log }) => {
  log("SeedanceVideo not yet implemented — emitting placeholder asset");
  return inputs.map((inp) => {
    const out = cloneCtx(inp);
    out.videoPath = out.videoPath ?? "/placeholder/seedance-stub.mp4";
    out.videoJobId = out.videoJobId ?? `stub-${Date.now()}`;
    out.meta.seedance = { stubbed: true };
    return out;
  });
};

const handleEmailRender: NodeHandler = async ({ inputs, log }) => {
  log("EmailRender not yet implemented — passing through");
  return inputs.map(cloneCtx);
};

const handleLanguageSplitter: NodeHandler = async ({ inputs, config, log }) => {
  const langs = asArr(config.languages).filter((l) => l === "en" || l === "it") as Language[];
  const effective: Language[] = langs.length ? langs : ["en", "it"];
  log(`LanguageSplitter → ${effective.join(", ")}`);
  const outputs: BranchContext[] = [];
  for (const inp of inputs) {
    for (const language of effective) {
      const out = cloneCtx(inp);
      out.language = language;
      out.variables = { ...out.variables, LANGUAGE: language };
      outputs.push(out);
    }
  }
  return outputs;
};

const handlePlatformSplitter: NodeHandler = async ({ inputs, config, log }) => {
  const plats = asArr(config.platforms) as Platform[];
  const effective: Platform[] = plats.length ? plats : ["instagram"];
  log(`PlatformSplitter → ${effective.join(", ")}`);
  const outputs: BranchContext[] = [];
  for (const inp of inputs) {
    for (const platform of effective) {
      const out = cloneCtx(inp);
      out.platform = platform;
      outputs.push(out);
    }
  }
  return outputs;
};

const handleConditional: NodeHandler = async ({ inputs, config, log }) => {
  // Single-output passthrough for now — full true/false branching needs two
  // distinct output handles which the UI doesn't yet distinguish in edges.
  const field = asStr(config.field);
  const op = asStr(config.op, "equals");
  const value = asStr(config.value);
  return inputs.map((inp) => {
    const ctx = inp as unknown as Record<string, unknown>;
    const actual = String(ctx[field] ?? "");
    let truthy = false;
    if (op === "equals") truthy = actual === value;
    else if (op === "notEquals") truthy = actual !== value;
    else if (op === "contains") truthy = actual.includes(value);
    log(`Conditional ${field} ${op} ${value} → ${truthy}`);
    const out = cloneCtx(inp);
    out.meta.conditional = { field, op, value, truthy };
    return out;
  });
};

const handleLoop: NodeHandler = async ({ inputs, log }) => {
  log("Loop not fully implemented — passing inputs through");
  return inputs.map(cloneCtx);
};

const handleApprovalGate: NodeHandler = async ({ log }) => {
  log("ApprovalGate reached — pausing run for review");
  throw new WorkflowPause("approval_required");
};

const handleScheduler: NodeHandler = async ({ inputs, config, log }) => {
  const mode = asStr(config.mode, "immediate");
  const at = asStr(config.at);
  log(`Scheduler set mode=${mode} at=${at || "now"}`);
  return inputs.map((inp) => {
    const out = cloneCtx(inp);
    out.meta.schedule = { mode, at };
    return out;
  });
};

const handlePublish: NodeHandler = async ({ inputs, log }) => {
  log("Publish not yet implemented — registered as no-op stub");
  return inputs.map(cloneCtx);
};

const handleStorage: NodeHandler = async ({ inputs, config, batchId, log }) => {
  const dirRel = asStr(config.dir, "content-output");
  // Storage is largely a side-effect marker — the actual files are produced
  // by PuppeteerRender into public/generated/{batchId}/... Here we ensure the
  // configured directory exists so downstream tooling (sync, publish) can
  // mirror to it if desired.
  try {
    const abs = path.resolve(process.cwd(), dirRel, batchId);
    await fs.mkdir(abs, { recursive: true });
    log(`Storage prepared at ${abs}`);
  } catch (e) {
    log(`Storage mkdir failed: ${(e as Error).message}`);
  }
  return inputs.map(cloneCtx);
};

const handleNotify: NodeHandler = async ({ inputs, log }) => {
  log("Notify not yet implemented — registered as no-op stub");
  return inputs.map(cloneCtx);
};

export const nodeHandlers: Record<NodeType, NodeHandler> = {
  TriggerManual: handleManualTrigger,
  TriggerScheduled: handleScheduledTrigger,
  TriggerResearch: handleResearchTrigger,
  TriggerWebhook: handleWebhookTrigger,
  ResearchAgent: handleResearchAgent,
  CopyAgent: handleCopyAgent,
  TranslationAgent: handleTranslationAgent,
  ImagePromptAgent: handleImagePromptAgent,
  VideoPromptAgent: handleVideoPromptAgent,
  HTMLTemplate: handleHTMLTemplate,
  PuppeteerRender: handlePuppeteerRender,
  HiggsfieldImage: handleHiggsfieldImage,
  SeedanceVideo: handleSeedanceVideo,
  EmailRender: handleEmailRender,
  LanguageSplitter: handleLanguageSplitter,
  PlatformSplitter: handlePlatformSplitter,
  Conditional: handleConditional,
  Loop: handleLoop,
  ApprovalGate: handleApprovalGate,
  Scheduler: handleScheduler,
  Publish: handlePublish,
  Storage: handleStorage,
  Notify: handleNotify,
};
