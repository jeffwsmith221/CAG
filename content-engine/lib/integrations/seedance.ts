import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import type { AspectRatio } from "@/lib/agents/imagePromptAgent";
import type {
  SeedanceModel,
  SeedancePrompt,
  VideoStyle,
} from "@/lib/agents/videoPromptAgent";

/**
 * Result of a Seedance generation call. `publicPath` is the URL/path of the
 * MP4 that downstream nodes (storage, admin review UI) consume.
 */
export interface SeedanceVideoResult {
  publicPath: string;
  absolutePath: string | null;
  jobId: string;
  model: SeedanceModel;
  aspectRatio: AspectRatio;
  style: VideoStyle;
  duration: number;
  stubbed: boolean;
  costUsd: number;
  durationMs: number;
  retries: number;
  /** Number of status polls performed before the job reached terminal state. */
  pollCount: number;
}

export type SeedanceJobStatus =
  | "queued"
  | "processing"
  | "completed"
  | "failed"
  | "timeout";

export interface SeedanceJobUpdate {
  jobId: string;
  status: SeedanceJobStatus;
  progress: number; // 0..1
  message?: string;
}

export interface SeedanceClient {
  generate(prompt: SeedancePrompt): Promise<SeedanceVideoResult>;
}

export interface SeedanceClientOptions {
  apiKey?: string;
  /** Project root used to resolve sample assets in stub mode. */
  projectRoot?: string;
  /** Override default retry behavior. */
  maxRetries?: number;
  baseDelayMs?: number;
  /** Polling cadence in ms while waiting for a job to finish. */
  pollIntervalMs?: number;
  /** Total wall-clock timeout (ms) before a poll loop is abandoned. */
  pollTimeoutMs?: number;
  /** Status callback invoked on every poll tick. */
  onStatus?: (update: SeedanceJobUpdate) => void;
}

const DEFAULT_ROOT = path.resolve(__dirname, "..", "..");
const SAMPLE_DIR_REL = path.join("public", "sample-assets", "seedance-stubs");

/**
 * Approximate USD cost per Seedance generation. Real pricing depends on
 * duration/resolution; this is a conservative placeholder anchored to the
 * $200/mo Seedance membership so the audit trail surfaces a non-zero number
 * even in stub mode.
 */
const COST_PER_SECOND_USD = 0.08;

const ASPECT_FOLDER: Record<AspectRatio, string> = {
  "1:1": "square",
  "9:16": "portrait",
  "16:9": "wide",
  // Seedance doesn't natively emit 4:5; engineerVideoPrompt degrades to 1:1
  // before reaching the client, but we keep this mapping for safety.
  "4:5": "square",
};

/** Styles we keep deterministic sample assets for. */
const STUB_STYLES: VideoStyle[] = ["cinematic", "kinetic", "documentary"];

function resolveStubStyle(style: VideoStyle): VideoStyle {
  return STUB_STYLES.includes(style) ? style : "cinematic";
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

export class SeedanceTimeoutError extends Error {
  constructor(public jobId: string, public elapsedMs: number) {
    super(`Seedance job ${jobId} did not complete within ${elapsedMs}ms`);
    this.name = "SeedanceTimeoutError";
  }
}

/**
 * Poll a job-status function until it reports a terminal state. Used by both
 * the stub and the (future) real client so the polling + timeout semantics
 * are identical regardless of which mode we're running in.
 *
 * Real Seedance jobs take 2–5 minutes; default timeout is 5 minutes per spec.
 */
export async function pollSeedanceJob(opts: {
  jobId: string;
  fetchStatus: () => Promise<SeedanceJobUpdate>;
  intervalMs: number;
  timeoutMs: number;
  onStatus?: (u: SeedanceJobUpdate) => void;
}): Promise<{ final: SeedanceJobUpdate; pollCount: number }> {
  const start = Date.now();
  let pollCount = 0;
  // First tick is immediate so callers see a `queued`/`processing` update
  // before the first interval elapses.
  while (true) {
    pollCount += 1;
    const update = await opts.fetchStatus();
    opts.onStatus?.(update);
    if (update.status === "completed" || update.status === "failed") {
      return { final: update, pollCount };
    }
    const elapsed = Date.now() - start;
    if (elapsed >= opts.timeoutMs) {
      const timeoutUpdate: SeedanceJobUpdate = {
        jobId: opts.jobId,
        status: "timeout",
        progress: update.progress,
        message: `Timed out after ${elapsed}ms`,
      };
      opts.onStatus?.(timeoutUpdate);
      throw new SeedanceTimeoutError(opts.jobId, elapsed);
    }
    await new Promise((r) => setTimeout(r, opts.intervalMs));
  }
}

interface ResolvedOptions {
  projectRoot: string;
  maxRetries: number;
  baseDelayMs: number;
  pollIntervalMs: number;
  pollTimeoutMs: number;
  onStatus?: (u: SeedanceJobUpdate) => void;
}

/**
 * Stub client — deterministic sample lookup keyed on (aspect, style). The
 * polling loop runs against an in-memory fake job that completes on the
 * second tick so callers exercise the same code path as in real mode.
 */
class StubSeedanceClient implements SeedanceClient {
  // `opts` is intentionally readable from outside so `generateVideo` can
  // clone the cadence/projectRoot config when layering an onStatus callback.
  constructor(readonly opts: ResolvedOptions) {}

  async generate(prompt: SeedancePrompt): Promise<SeedanceVideoResult> {
    const start = Date.now();
    const jobId = `stub-${prompt.seedKey}-${createHash("sha1")
      .update(`${prompt.aspect_ratio}|${prompt.style}|${prompt.duration}`)
      .digest("hex")
      .slice(0, 8)}`;

    // Wrap the (sample lookup + poll loop) in the same retry layer the real
    // client will use, so swapping clients is a one-line change.
    const { value: sample, retries } = await withRetry(
      async () => this.pickSample(prompt),
      {
        maxRetries: this.opts.maxRetries,
        baseDelayMs: this.opts.baseDelayMs,
        isRetryable: isTransientError,
      },
    );

    // Fake job goes queued → processing → completed across 2 fetches so the
    // status-callback contract is exercised end-to-end even in stub mode.
    let tick = 0;
    const { pollCount } = await pollSeedanceJob({
      jobId,
      intervalMs: this.opts.pollIntervalMs,
      timeoutMs: this.opts.pollTimeoutMs,
      onStatus: this.opts.onStatus,
      fetchStatus: async () => {
        tick += 1;
        if (tick === 1) {
          return { jobId, status: "processing", progress: 0.4, message: "rendering" };
        }
        return { jobId, status: "completed", progress: 1, message: "ready" };
      },
    });

    return {
      publicPath: sample.publicPath,
      absolutePath: sample.absolutePath,
      jobId,
      model: prompt.model,
      aspectRatio: prompt.aspect_ratio,
      style: prompt.style,
      duration: prompt.duration,
      stubbed: true,
      costUsd: +(COST_PER_SECOND_USD * prompt.duration).toFixed(4),
      durationMs: Date.now() - start,
      retries,
      pollCount,
    };
  }

  private async pickSample(
    prompt: SeedancePrompt,
  ): Promise<{ publicPath: string; absolutePath: string | null }> {
    const folder = ASPECT_FOLDER[prompt.aspect_ratio] ?? "square";
    const baseStyle = resolveStubStyle(prompt.style);
    // Style ordering: requested → fallback list. Ensures we always resolve.
    const ordered = [baseStyle, ...STUB_STYLES.filter((s) => s !== baseStyle)];
    for (const style of ordered) {
      const filename = `${style}.mp4`;
      const absolutePath = path.join(
        this.opts.projectRoot,
        SAMPLE_DIR_REL,
        folder,
        filename,
      );
      try {
        await fs.access(absolutePath);
        const publicPath = `/sample-assets/seedance-stubs/${folder}/${filename}`;
        return { publicPath, absolutePath };
      } catch {
        // Fall through to next style.
      }
    }
    // Final fallback: any MP4 in the folder.
    const dir = path.join(this.opts.projectRoot, SAMPLE_DIR_REL, folder);
    try {
      const entries = await fs.readdir(dir);
      const fallback = entries.find((f) => f.endsWith(".mp4"));
      if (fallback) {
        return {
          publicPath: `/sample-assets/seedance-stubs/${folder}/${fallback}`,
          absolutePath: path.join(dir, fallback),
        };
      }
    } catch {
      // handled by throw below
    }
    throw new Error(
      `No Seedance stub asset found for ${prompt.aspect_ratio}/${prompt.style}`,
    );
  }
}

/**
 * Real-mode client. Intentionally unimplemented — when the Seedance/Higgsfield
 * MCP key lands, fill `submitJob` + `fetchStatus` + `fetchArtifact` here. The
 * polling loop, retry wrapper, and timeout error are already in place.
 */
class RealSeedanceClient implements SeedanceClient {
  // `apiKey` and `opts` are intentionally readable from outside so
  // `generateVideo` can clone the configuration (including the explicit
  // key, so we don't accidentally fall back to stub mode) when layering
  // an onStatus callback.
  constructor(
    readonly apiKey: string,
    readonly opts: ResolvedOptions,
  ) {
    if (!apiKey) {
      throw new Error("RealSeedanceClient requires a non-empty apiKey");
    }
  }

  async generate(prompt: SeedancePrompt): Promise<SeedanceVideoResult> {
    const start = Date.now();
    const { value, retries } = await withRetry(
      async () => this.runReal(prompt),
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
  private async runReal(
    _prompt: SeedancePrompt,
  ): Promise<Omit<SeedanceVideoResult, "stubbed" | "durationMs" | "retries">> {
    // The real shape: POST → jobId, then pollSeedanceJob(...) against the
    // status endpoint, then GET the artifact URL. Polling scaffolding is
    // already in place — drop the HTTP calls in here.
    throw new Error(
      "RealSeedanceClient.runReal is not implemented yet — Seedance MCP/API key not available. " +
        "Wire the Higgsfield MCP `generate_video` + `job_display` calls here once credentials land.",
    );
  }
}

export function createSeedanceClient(
  opts: SeedanceClientOptions = {},
): SeedanceClient {
  const resolved: ResolvedOptions = {
    projectRoot: opts.projectRoot ?? DEFAULT_ROOT,
    maxRetries: opts.maxRetries ?? 3,
    baseDelayMs: opts.baseDelayMs ?? 300,
    // 5s default cadence in real mode; tight default for tests/stubs.
    pollIntervalMs: opts.pollIntervalMs ?? (opts.apiKey || process.env.SEEDANCE_API_KEY ? 5000 : 10),
    // 5 minute job timeout per spec — Seedance jobs typically run 2–5 min.
    pollTimeoutMs: opts.pollTimeoutMs ?? 5 * 60 * 1000,
    onStatus: opts.onStatus,
  };
  const apiKey = opts.apiKey ?? process.env.SEEDANCE_API_KEY;
  if (apiKey) return new RealSeedanceClient(apiKey, resolved);
  return new StubSeedanceClient(resolved);
}

/**
 * Stub mode is on whenever `SEEDANCE_API_KEY` is unset. ⚠️ Operational note:
 * setting `SEEDANCE_API_KEY` flips the integration to the real client, whose
 * implementation is a deliberate placeholder that throws until the real
 * HTTP wiring lands. Leave the env var unset in deployments / preview
 * environments until that work is done — otherwise every SeedanceVideo node
 * run will fail rather than gracefully degrade.
 */
export function isSeedanceStubMode(): boolean {
  return !process.env.SEEDANCE_API_KEY;
}

let cachedClient: SeedanceClient | null = null;
function defaultClient(): SeedanceClient {
  if (!cachedClient) cachedClient = createSeedanceClient();
  return cachedClient;
}

export interface VideoGenerationParams {
  prompt: SeedancePrompt;
  client?: SeedanceClient;
  onStatus?: (u: SeedanceJobUpdate) => void;
}

/**
 * Top-level entry point used by the orchestrator's SeedanceVideo node.
 * Returns the public URL/path of the generated MP4 and a full result
 * descriptor (jobId, cost, model, duration) for the audit trail.
 */
export async function generateVideo(
  params: VideoGenerationParams,
): Promise<SeedanceVideoResult> {
  // If a per-call onStatus is supplied, build a one-off client that wires it
  // in. We do this even when a `client` is also passed — the caller-provided
  // client is treated as a configuration template (projectRoot, poll cadence)
  // and the new instance just layers the status callback on top.
  if (params.onStatus) {
    const base = params.client as
      | (SeedanceClient & { opts?: ResolvedOptions; apiKey?: string })
      | undefined;
    const overrides: SeedanceClientOptions =
      base && base.opts
        ? {
            // Preserve an explicit apiKey on the original client so we don't
            // accidentally fall back to stub mode just because the caller
            // layered on a status callback.
            apiKey: base.apiKey,
            projectRoot: base.opts.projectRoot,
            maxRetries: base.opts.maxRetries,
            baseDelayMs: base.opts.baseDelayMs,
            pollIntervalMs: base.opts.pollIntervalMs,
            pollTimeoutMs: base.opts.pollTimeoutMs,
          }
        : {};
    const client = createSeedanceClient({ ...overrides, onStatus: params.onStatus });
    return client.generate(params.prompt);
  }
  const client = params.client ?? defaultClient();
  return client.generate(params.prompt);
}
