import { createHash } from "crypto";
import type { Platform } from "@/lib/agents/brandVoice";
import type { AspectRatio } from "@/lib/agents/imagePromptAgent";

/**
 * Seedance 2.0 is currently the only video model we target. Kept as a
 * string-union so the integration layer can switch on it without pulling
 * the full client SDK and so a future `seedance_3_0` is a one-line add.
 */
export type SeedanceModel = "seedance_2_0";

/**
 * Visual treatment requested from Seedance. The set is intentionally small
 * — the stub library ships one sample MP4 per (aspect × style) cell, and
 * the real Seedance API only really cares about the natural-language
 * prompt body, so adding styles is cheap.
 *
 * - `cinematic`: shallow DoF, slow push-ins, anamorphic mood.
 * - `kinetic`: fast cuts, whip pans, hype-reel energy.
 * - `documentary`: stable handheld, observational, naturalistic.
 */
export type VideoStyle = "cinematic" | "kinetic" | "documentary";

export type CameraMove =
  | "static"
  | "slow_push_in"
  | "slow_pull_back"
  | "pan_left"
  | "pan_right"
  | "whip_pan"
  | "orbit"
  | "tilt_up"
  | "handheld";

export type MotionIntensity = "subtle" | "medium" | "high";

export interface SeedancePrompt {
  model: SeedanceModel;
  prompt: string;
  negative_prompt: string;
  aspect_ratio: AspectRatio;
  style: VideoStyle;
  cameraMove: CameraMove;
  motion: MotionIntensity;
  /** Clip duration in seconds (Seedance currently supports 5–10s). */
  duration: number;
  /** Hero image URL to use as Seedance `start_image`, when available. */
  heroImageUrl?: string;
  /** Deterministic key — identical inputs → identical key → stable stub asset. */
  seedKey: string;
}

export interface EngineerVideoPromptInput {
  concept: string;
  platform: Platform;
  heroImageUrl?: string;
  style?: VideoStyle;
  aspectRatio?: AspectRatio;
  cameraMove?: CameraMove;
  motion?: MotionIntensity;
  /** Override the default platform-derived duration (clamped to 5–10s). */
  duration?: number;
  /** Optional headline copy — woven into the prompt for tighter framing. */
  headline?: string;
  /** Optional content category — drives camera + motion defaults. */
  intent?: "player" | "marketing" | "commercial" | "matchday" | "celebration";
}

/**
 * Seedance only emits 9:16, 16:9, and 1:1 in production. The image side
 * supports 4:5 as well, so when callers hand us a 4:5 ratio (e.g. an
 * Instagram portrait template) we degrade to 1:1 — closest match without
 * burning render time on an unsupported ratio.
 */
export const SEEDANCE_ASPECT_RATIOS: AspectRatio[] = ["9:16", "16:9", "1:1"];

const PLATFORM_DEFAULT_RATIO: Record<Platform, AspectRatio> = {
  instagram: "1:1",
  tiktok: "9:16",
  youtube: "16:9",
  linkedin: "1:1",
  facebook: "16:9",
  x: "16:9",
  threads: "1:1",
  pinterest: "9:16",
  bluesky: "1:1",
  reddit: "16:9",
  weibo: "1:1",
  email: "16:9",
  video: "16:9",
};

/**
 * Per-platform default clip duration. Reels/TikTok lean short (5–8s) so the
 * algorithm replays them; YouTube tolerates a longer clip (up to 10s) before
 * we'd switch to a multi-clip edit (out of scope).
 */
const PLATFORM_DEFAULT_DURATION: Record<Platform, number> = {
  instagram: 7,
  tiktok: 7,
  youtube: 10,
  linkedin: 8,
  facebook: 8,
  x: 6,
  threads: 7,
  pinterest: 7,
  bluesky: 6,
  reddit: 8,
  weibo: 7,
  email: 6,
  video: 10,
};

const STYLE_DESCRIPTORS: Record<VideoStyle, string> = {
  cinematic:
    "cinematic anamorphic lens flare, teal-and-orange color grade, shallow depth of field, soft motion blur, film grain",
  kinetic:
    "high-energy hype reel, snappy cuts implied between micro-beats, kinetic camera, vibrant saturation, bold motion",
  documentary:
    "observational documentary feel, naturalistic light, handheld subtle drift, candid framing, muted contrast",
};

const CAMERA_FOR_INTENT: Record<
  NonNullable<EngineerVideoPromptInput["intent"]>,
  CameraMove
> = {
  player: "slow_push_in",
  marketing: "slow_pull_back",
  commercial: "orbit",
  matchday: "whip_pan",
  celebration: "handheld",
};

const MOTION_FOR_STYLE: Record<VideoStyle, MotionIntensity> = {
  cinematic: "subtle",
  kinetic: "high",
  documentary: "medium",
};

const CAMERA_PHRASES: Record<CameraMove, string> = {
  static: "locked-off static framing, no camera motion",
  slow_push_in: "slow, steady dolly push-in toward the subject",
  slow_pull_back: "slow dolly pull-back revealing the wider scene",
  pan_left: "smooth horizontal pan from right to left across the scene",
  pan_right: "smooth horizontal pan from left to right across the scene",
  whip_pan: "fast whip pan with motion blur transitioning into the subject",
  orbit: "gentle orbit around the subject, parallax revealing depth",
  tilt_up: "deliberate tilt up from base to head height, revealing scale",
  handheld: "subtle handheld bob, organic, never shaky",
};

const MOTION_PHRASES: Record<MotionIntensity, string> = {
  subtle: "subtle ambient motion (fabric, hair, distant crowd), restrained energy",
  medium: "moderate movement, breathing room between beats, controlled momentum",
  high: "high kinetic energy, crowd surges, snappy subject motion, propulsive feel",
};

/**
 * Negative prompt: exhaustive to keep Seedance from producing the usual
 * generative video artifacts. Mirrors the Higgsfield convention.
 */
const BASE_NEGATIVE_PROMPT =
  "warped faces, melting limbs, extra fingers, jittering, flickering, watermark, on-screen text, captions, subtitles, logos, signatures, jpeg artifacts, blurry, low resolution, oversaturated, frame jumps, jump cuts, rival team colors, bookmaker branding";

function pickAspect(input: EngineerVideoPromptInput): AspectRatio {
  const raw = input.aspectRatio ?? PLATFORM_DEFAULT_RATIO[input.platform] ?? "1:1";
  // Degrade 4:5 → 1:1 because Seedance doesn't emit 4:5 natively.
  if (raw === "4:5") return "1:1";
  return raw;
}

function pickDuration(input: EngineerVideoPromptInput): number {
  const raw = input.duration ?? PLATFORM_DEFAULT_DURATION[input.platform] ?? 7;
  // Seedance valid range is 5–10 seconds for single-clip generation.
  return Math.min(10, Math.max(5, Math.round(raw)));
}

function pickStyle(input: EngineerVideoPromptInput): VideoStyle {
  if (input.style) return input.style;
  if (input.intent === "matchday" || input.intent === "celebration") return "kinetic";
  if (input.intent === "commercial" || input.intent === "marketing") return "cinematic";
  if (input.intent === "player") return "cinematic";
  return "cinematic";
}

function pickCameraMove(
  input: EngineerVideoPromptInput,
  style: VideoStyle,
): CameraMove {
  if (input.cameraMove) return input.cameraMove;
  if (input.intent) return CAMERA_FOR_INTENT[input.intent];
  if (style === "kinetic") return "whip_pan";
  if (style === "documentary") return "handheld";
  return "slow_push_in";
}

function pickMotion(
  input: EngineerVideoPromptInput,
  style: VideoStyle,
): MotionIntensity {
  return input.motion ?? MOTION_FOR_STYLE[style];
}

function subjectClause(input: EngineerVideoPromptInput): string {
  const { concept, intent, headline } = input;
  const head = headline ? ` (headline: "${headline}")` : "";
  if (intent === "celebration") {
    return `Cagliari Calcio celebration sequence — ${concept}${head}`;
  }
  if (intent === "matchday") {
    return `Cagliari Calcio matchday atmosphere — ${concept}${head}`;
  }
  if (intent === "commercial") {
    return `Cagliari Calcio branded product reveal — ${concept}${head}`;
  }
  if (intent === "player") {
    return `Cagliari Calcio player feature — ${concept}${head}`;
  }
  return `Cagliari Calcio marketing video — ${concept}${head}`;
}

/**
 * Engineer a structured Seedance prompt for a concept. Fully deterministic —
 * identical inputs produce identical prompts (and identical `seedKey`). The
 * stub client uses `seedKey` to return a stable sample MP4 across re-runs.
 *
 * Per-platform duration defaults: 5–8s reels/TikTok, up to 10s YouTube.
 */
export function engineerVideoPrompt(
  input: EngineerVideoPromptInput,
): SeedancePrompt {
  const aspect_ratio = pickAspect(input);
  const style = pickStyle(input);
  const cameraMove = pickCameraMove(input, style);
  const motion = pickMotion(input, style);
  const duration = pickDuration(input);

  const subject = subjectClause(input);
  const styleClause = STYLE_DESCRIPTORS[style];
  const cameraClause = `camera: ${CAMERA_PHRASES[cameraMove]}`;
  const motionClause = `motion: ${MOTION_PHRASES[motion]}`;
  const colorTreatment =
    "color palette anchored in Cagliari red (#C8102E) and deep navy (#0A1B3D), cinematic contrast, deep blacks";
  const startImageNote = input.heroImageUrl
    ? "start frame matches the provided hero image; preserve subject identity and wardrobe across the clip"
    : "no start image provided; generate from prompt only";

  const prompt = [
    subject,
    styleClause,
    cameraClause,
    motionClause,
    `color: ${colorTreatment}`,
    `duration target: ${duration}s, 24fps, smooth temporal consistency`,
    startImageNote,
    "broadcast-quality, sports-media production value, no on-screen text",
  ].join(". ");

  const seedKey = createHash("sha256")
    .update(
      [
        "seedance_2_0",
        aspect_ratio,
        style,
        cameraMove,
        motion,
        duration,
        prompt,
      ].join("::"),
    )
    .digest("hex")
    .slice(0, 12);

  return {
    model: "seedance_2_0",
    prompt,
    negative_prompt: BASE_NEGATIVE_PROMPT,
    aspect_ratio,
    style,
    cameraMove,
    motion,
    duration,
    heroImageUrl: input.heroImageUrl,
    seedKey,
  };
}
