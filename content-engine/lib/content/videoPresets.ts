/**
 * Cagliari Calcio video template library — the named, typed catalogue of
 * "motion presets" the content engine can produce. Each preset is an intent
 * expressed as a fully-specified Seedance brief: which aspect ratios to ship,
 * the visual style + motion intensity, the camera move, where the start frame
 * comes from, the clip duration, the channels it targets, and the on-screen
 * copy/CTA pattern.
 *
 * Presets are the bridge between the editorial activity map
 * (lib/content/activityMap.ts) and the deterministic video prompt agent
 * (lib/agents/videoPromptAgent.ts): the seed builder attaches a preset to a
 * workflow stage, the VideoPromptAgent node resolves it into an
 * `EngineerVideoPromptInput`, and the SeedanceVideo node renders the clip
 * (a stub MP4 today, the live Seedance API later).
 */
import type { Platform } from "@/lib/agents/brandVoice";
import type { AspectRatio } from "@/lib/agents/imagePromptAgent";
import type {
  CameraMove,
  EngineerVideoPromptInput,
  MotionIntensity,
  VideoStyle,
} from "@/lib/agents/videoPromptAgent";

/**
 * Where a preset's Seedance start frame (the `start_image`) comes from. This
 * drives the upstream ImagePromptAgent's intent so the generated hero shot
 * matches the clip's subject:
 *
 * - `player-hero`  → a player portrait (soul_2, editorial).
 * - `product-shot` → a branded product/kit hero (marketing_studio_image).
 * - `crest`        → a brand/crest graphic (nano_banana_2, graphic).
 * - `stadium`      → matchday atmosphere at the Unipol Domus (nano_banana_2).
 */
export type VideoStartImage = "crest" | "stadium" | "player-hero" | "product-shot";

/** Video intent vocabulary shared with the video prompt agent. */
export type VideoPresetIntent = NonNullable<EngineerVideoPromptInput["intent"]>;

/** Image intent vocabulary understood by the image prompt agent. */
export type ImageIntent = "player" | "marketing" | "commercial" | "matchday";

export interface VideoPreset {
  /** Stable id, kebab-case, unique across the library. */
  id: string;
  /** Human-readable preset name. */
  name: string;
  /** One-line description of the moment this preset is for. */
  description: string;
  /** Editorial intent — drives the prompt agent's camera + motion defaults. */
  intent: VideoPresetIntent;
  /**
   * Target aspect set. `aspects[0]` is the primary clip a workflow renders;
   * the full set documents every ratio the preset is designed to ship.
   */
  aspects: AspectRatio[];
  /** Visual treatment. */
  style: VideoStyle;
  /** Motion intensity. */
  motion: MotionIntensity;
  /** Camera move. */
  cameraMove: CameraMove;
  /** Where the Seedance start frame comes from. */
  startImage: VideoStartImage;
  /** Clip duration target in seconds (Seedance valid range 5–10). */
  duration: number;
  /** Distribution surfaces this preset is designed for. */
  platforms: Platform[];
  /**
   * On-screen copy / CTA pattern. Tokens in `{braces}` are filled from the
   * copy agent / fixture data at run time; the literal text steers framing and
   * is woven into the prompt as the headline when no copy headline exists.
   */
  copyCta: string;
}

/**
 * The 9 motion presets. Keyed by id so the seed builder and the node handlers
 * can resolve a preset in O(1). Adding a preset here makes it available to
 * every workflow stage that references its id.
 */
export const VIDEO_PRESETS: Record<string, VideoPreset> = {
  "matchday-hype": {
    id: "matchday-hype",
    name: "Matchday Hype Reel",
    description: "Pre-match adrenaline cut to build kickoff anticipation.",
    intent: "matchday",
    aspects: ["9:16", "1:1"],
    style: "kinetic",
    motion: "high",
    cameraMove: "whip_pan",
    startImage: "stadium",
    duration: 7,
    platforms: ["instagram", "tiktok"],
    copyCta: "MATCHDAY · {opponent} · {kickoff}",
  },
  "goal-celebration": {
    id: "goal-celebration",
    name: "Goal Celebration",
    description: "Live celebration sting fired the moment Cagliari scores.",
    intent: "celebration",
    aspects: ["9:16"],
    style: "kinetic",
    motion: "high",
    cameraMove: "handheld",
    startImage: "player-hero",
    duration: 6,
    platforms: ["tiktok", "instagram"],
    copyCta: "GOOOAL · {scorer} {minute}'",
  },
  "full-time-result": {
    id: "full-time-result",
    name: "Full-Time Result",
    description: "Final-whistle result reveal with the score graphic.",
    intent: "matchday",
    aspects: ["1:1", "9:16"],
    style: "kinetic",
    motion: "medium",
    cameraMove: "whip_pan",
    startImage: "crest",
    duration: 6,
    platforms: ["instagram", "facebook"],
    copyCta: "FULL TIME · {home} {score} {away}",
  },
  "signing-reveal": {
    id: "signing-reveal",
    name: "Signing Reveal",
    description: "Cinematic new-signing welcome film for the announcement.",
    intent: "player",
    aspects: ["9:16", "16:9"],
    style: "cinematic",
    motion: "subtle",
    cameraMove: "slow_push_in",
    startImage: "player-hero",
    duration: 8,
    platforms: ["instagram", "video"],
    copyCta: "WELCOME · {player}",
  },
  "player-spotlight": {
    id: "player-spotlight",
    name: "Player Spotlight",
    description: "Cinematic single-player feature for the weekly rotation.",
    intent: "player",
    aspects: ["9:16"],
    style: "cinematic",
    motion: "subtle",
    cameraMove: "slow_push_in",
    startImage: "player-hero",
    duration: 8,
    platforms: ["instagram", "tiktok"],
    copyCta: "{player} · {tagline}",
  },
  "stat-motion": {
    id: "stat-motion",
    name: "Stat Motion Graphic",
    description: "Animated stat/number reveal for milestones and match stats.",
    intent: "marketing",
    aspects: ["1:1"],
    style: "kinetic",
    motion: "medium",
    cameraMove: "pan_right",
    startImage: "crest",
    duration: 6,
    platforms: ["instagram", "x"],
    copyCta: "{stat_number} · {stat_label}",
  },
  "merch-launch": {
    id: "merch-launch",
    name: "Merch / Kit Launch",
    description: "Commercial product/kit reveal for shop drops.",
    intent: "commercial",
    aspects: ["9:16", "1:1"],
    style: "cinematic",
    motion: "medium",
    cameraMove: "orbit",
    startImage: "product-shot",
    duration: 7,
    platforms: ["instagram", "tiktok"],
    copyCta: "OUT NOW · SHOP THE DROP",
  },
  "countdown-teaser": {
    id: "countdown-teaser",
    name: "Countdown Teaser",
    description: "Short days-to-go counter for matchday/campaign countdowns.",
    intent: "matchday",
    aspects: ["9:16"],
    style: "kinetic",
    motion: "high",
    cameraMove: "whip_pan",
    startImage: "crest",
    duration: 5,
    platforms: ["instagram"],
    copyCta: "{n} DAYS TO GO",
  },
  "sponsor-stinger": {
    id: "sponsor-stinger",
    name: "Sponsor Stinger",
    description: "Polished sponsor/partner brand stinger for activations.",
    intent: "marketing",
    aspects: ["16:9", "1:1"],
    style: "cinematic",
    motion: "subtle",
    cameraMove: "slow_pull_back",
    startImage: "product-shot",
    duration: 6,
    platforms: ["instagram", "facebook", "video"],
    copyCta: "{sponsor} × Cagliari Calcio",
  },
};

/** Lookup a preset by id. */
export function getVideoPreset(id: string): VideoPreset | undefined {
  return VIDEO_PRESETS[id];
}

/** All presets as an array (stable map order). */
export function listVideoPresets(): VideoPreset[] {
  return Object.values(VIDEO_PRESETS);
}

const IMAGE_INTENT_BY_START_IMAGE: Record<VideoStartImage, ImageIntent> = {
  "player-hero": "player",
  "product-shot": "commercial",
  crest: "marketing",
  stadium: "matchday",
};

/** The image prompt agent intent that produces this preset's start frame. */
export function imageIntentForStartImage(startImage: VideoStartImage): ImageIntent {
  return IMAGE_INTENT_BY_START_IMAGE[startImage];
}

const IMAGE_STYLE_BY_START_IMAGE: Record<VideoStartImage, string> = {
  "player-hero": "editorial",
  "product-shot": "commercial",
  crest: "graphic",
  stadium: "cinematic",
};

/** A coherent image style for this preset's start frame. */
export function imageStyleForStartImage(startImage: VideoStartImage): string {
  return IMAGE_STYLE_BY_START_IMAGE[startImage];
}

export interface PresetPromptOverrides {
  /** Concept from the upstream trigger/copy (falls back to the preset name). */
  concept?: string;
  /** Target platform (falls back to the preset's primary platform). */
  platform?: Platform;
  /** Start-frame URL produced upstream (HiggsfieldImage / render). */
  heroImageUrl?: string;
  /** Headline copy (falls back to the preset's copy/CTA pattern). */
  headline?: string;
  /** Render a specific aspect (falls back to the preset's primary aspect). */
  aspectRatio?: AspectRatio;
}

/**
 * Map a preset (+ runtime context) onto the video prompt agent's input. This
 * is the single place that translates the named preset into the existing
 * aspect / style / motion / camera / duration / intent logic the deterministic
 * `engineerVideoPrompt` already understands.
 */
export function videoPromptInputForPreset(
  preset: VideoPreset,
  overrides: PresetPromptOverrides = {},
): EngineerVideoPromptInput {
  return {
    concept: overrides.concept ?? preset.name,
    platform: overrides.platform ?? preset.platforms[0] ?? "instagram",
    heroImageUrl: overrides.heroImageUrl,
    headline: overrides.headline ?? preset.copyCta,
    style: preset.style,
    motion: preset.motion,
    cameraMove: preset.cameraMove,
    duration: preset.duration,
    intent: preset.intent,
    aspectRatio: overrides.aspectRatio ?? preset.aspects[0],
  };
}
