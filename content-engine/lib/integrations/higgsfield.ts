import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import type {
  AspectRatio,
  HiggsfieldModel,
  HiggsfieldPrompt,
  ImageStyle,
} from "@/lib/agents/imagePromptAgent";

/**
 * Result of a Higgsfield generation call. `publicPath` is the URL/path the
 * Puppeteer template renderer should consume as `HERO_IMAGE_URL`.
 */
export interface HiggsfieldImageResult {
  publicPath: string;
  absolutePath: string | null;
  jobId: string;
  model: HiggsfieldModel;
  aspectRatio: AspectRatio;
  style: ImageStyle;
  stubbed: boolean;
  costUsd: number;
  durationMs: number;
  retries: number;
}

export interface HiggsfieldClient {
  generate(prompt: HiggsfieldPrompt): Promise<HiggsfieldImageResult>;
}

export interface HiggsfieldClientOptions {
  apiKey?: string;
  /** Project root used to resolve sample assets in stub mode. */
  projectRoot?: string;
  /** Override default retry behavior. */
  maxRetries?: number;
  baseDelayMs?: number;
}

const DEFAULT_ROOT = path.resolve(__dirname, "..", "..");
const SAMPLE_DIR_REL = path.join("public", "sample-assets", "higgsfield-stubs");

/**
 * Approximate USD cost per generation. Real pricing varies per model; these
 * are conservative placeholders matched to Higgsfield's published tiers so the
 * audit trail surfaces a non-zero number even in stub mode.
 */
const COST_PER_IMAGE_USD: Record<HiggsfieldModel, number> = {
  nano_banana_2: 0.04,
  soul_2: 0.06,
  marketing_studio_image: 0.08,
};

const ASPECT_FOLDER: Record<AspectRatio, string> = {
  "1:1": "square",
  "9:16": "story",
  "16:9": "wide",
  "4:5": "portrait",
};

/**
 * Styles we keep deterministic sample assets for. Other style values fall
 * back to "editorial" so the stub never returns 404.
 */
const STUB_STYLES: ImageStyle[] = ["editorial", "cinematic", "graphic"];

function resolveStubStyle(style: ImageStyle): ImageStyle {
  return STUB_STYLES.includes(style) ? style : "editorial";
}

/**
 * Exponential-backoff retry wrapper. Used by both stub and real-mode calls so
 * swapping in a real HTTP client is a one-line change.
 */
async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  opts: { maxRetries: number; baseDelayMs: number; isRetryable: (e: unknown) => boolean },
): Promise<{ value: T; retries: number }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= opts.maxRetries; attempt += 1) {
    try {
      const value = await fn(attempt);
      return { value, retries: attempt };
    } catch (err) {
      lastErr = err;
      if (attempt === opts.maxRetries || !opts.isRetryable(err)) break;
      const delay = opts.baseDelayMs * 2 ** attempt + Math.floor(Math.random() * 50);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

function isTransientError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; code?: string; message?: string };
  if (e.status && [408, 425, 429, 500, 502, 503, 504].includes(e.status)) return true;
  if (e.code && ["ETIMEDOUT", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN"].includes(e.code)) return true;
  return /timeout|rate.?limit|temporar/i.test(String(e.message ?? ""));
}

/**
 * Stub client — deterministic sample lookup keyed on (model, aspect, style).
 * Falls through styles if a specific sample is missing.
 */
class StubHiggsfieldClient implements HiggsfieldClient {
  constructor(private readonly opts: Required<Omit<HiggsfieldClientOptions, "apiKey">>) {}

  async generate(prompt: HiggsfieldPrompt): Promise<HiggsfieldImageResult> {
    const start = Date.now();
    const { value: sample, retries } = await withRetry(
      async () => this.pickSample(prompt),
      {
        maxRetries: this.opts.maxRetries,
        baseDelayMs: this.opts.baseDelayMs,
        isRetryable: isTransientError,
      },
    );
    const jobId = `stub-${prompt.seedKey}-${createHash("sha1")
      .update(`${prompt.model}|${prompt.aspect_ratio}|${prompt.style}`)
      .digest("hex")
      .slice(0, 8)}`;
    return {
      publicPath: sample.publicPath,
      absolutePath: sample.absolutePath,
      jobId,
      model: prompt.model,
      aspectRatio: prompt.aspect_ratio,
      style: prompt.style,
      stubbed: true,
      costUsd: COST_PER_IMAGE_USD[prompt.model] ?? 0.05,
      durationMs: Date.now() - start,
      retries,
    };
  }

  private async pickSample(
    prompt: HiggsfieldPrompt,
  ): Promise<{ publicPath: string; absolutePath: string | null }> {
    const folder = ASPECT_FOLDER[prompt.aspect_ratio] ?? "square";
    const baseStyle = resolveStubStyle(prompt.style);
    // Style ordering: requested → fallback list. Ensures we always resolve.
    const ordered = [baseStyle, ...STUB_STYLES.filter((s) => s !== baseStyle)];
    for (const style of ordered) {
      const filename = `${prompt.model}-${style}.svg`;
      const absolutePath = path.join(
        this.opts.projectRoot,
        SAMPLE_DIR_REL,
        folder,
        filename,
      );
      try {
        await fs.access(absolutePath);
        const publicPath = `/sample-assets/higgsfield-stubs/${folder}/${filename}`;
        return { publicPath, absolutePath };
      } catch {
        // Fall through to next style.
      }
    }
    // Final fallback: any file in the folder.
    const dir = path.join(this.opts.projectRoot, SAMPLE_DIR_REL, folder);
    try {
      const entries = await fs.readdir(dir);
      const fallback = entries.find((f) => f.endsWith(".svg") || f.endsWith(".png"));
      if (fallback) {
        return {
          publicPath: `/sample-assets/higgsfield-stubs/${folder}/${fallback}`,
          absolutePath: path.join(dir, fallback),
        };
      }
    } catch {
      // ignored — handled by throw below
    }
    throw new Error(
      `No Higgsfield stub asset found for ${prompt.model}/${prompt.aspect_ratio}/${prompt.style}`,
    );
  }
}

/**
 * Real-mode client. Intentionally unimplemented — when the Higgsfield MCP key
 * lands, fill `callRealApi` and the rest of the orchestrator keeps working.
 */
class RealHiggsfieldClient implements HiggsfieldClient {
  constructor(
    private readonly apiKey: string,
    private readonly opts: Required<Omit<HiggsfieldClientOptions, "apiKey">>,
  ) {
    if (!apiKey) {
      throw new Error("RealHiggsfieldClient requires a non-empty apiKey");
    }
  }

  async generate(prompt: HiggsfieldPrompt): Promise<HiggsfieldImageResult> {
    const start = Date.now();
    const { value, retries } = await withRetry(
      async () => this.callRealApi(prompt),
      {
        maxRetries: this.opts.maxRetries,
        baseDelayMs: this.opts.baseDelayMs,
        isRetryable: isTransientError,
      },
    );
    return {
      ...value,
      stubbed: false,
      durationMs: Date.now() - start,
      retries,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  private async callRealApi(
    _prompt: HiggsfieldPrompt,
  ): Promise<Omit<HiggsfieldImageResult, "stubbed" | "durationMs" | "retries">> {
    throw new Error(
      "RealHiggsfieldClient.callRealApi is not implemented yet — Higgsfield MCP/API key not available. " +
        "Wire the MCP `generate_image` + `job_display` calls here once credentials land.",
    );
  }
}

export function createHiggsfieldClient(
  opts: HiggsfieldClientOptions = {},
): HiggsfieldClient {
  const resolved = {
    projectRoot: opts.projectRoot ?? DEFAULT_ROOT,
    maxRetries: opts.maxRetries ?? 3,
    baseDelayMs: opts.baseDelayMs ?? 300,
  };
  const apiKey = opts.apiKey ?? process.env.HIGGSFIELD_API_KEY;
  if (apiKey) return new RealHiggsfieldClient(apiKey, resolved);
  return new StubHiggsfieldClient(resolved);
}

export function isHiggsfieldStubMode(): boolean {
  return !process.env.HIGGSFIELD_API_KEY;
}

let cachedClient: HiggsfieldClient | null = null;
function defaultClient(): HiggsfieldClient {
  if (!cachedClient) cachedClient = createHiggsfieldClient();
  return cachedClient;
}

/**
 * Top-level entry point used by the orchestrator's HiggsfieldImage node.
 * Returns the public URL/path of the generated image and a full result
 * descriptor (jobId, cost, model) for the audit trail.
 */
export async function generateContentImage(
  prompt: HiggsfieldPrompt,
  client: HiggsfieldClient = defaultClient(),
): Promise<HiggsfieldImageResult> {
  return client.generate(prompt);
}
