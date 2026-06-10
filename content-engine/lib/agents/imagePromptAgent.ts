import { createHash } from "crypto";
import type { Platform } from "@/lib/agents/brandVoice";

/**
 * Higgsfield model identifiers. Kept as a string-union so the integration
 * layer can switch on them without importing a heavier client SDK.
 *
 * - `nano_banana_2`: 4K marketing, text/diagrams, branded creative.
 * - `soul_2`: portraits, fashion/editorial, player features.
 * - `marketing_studio_image`: commercial/product/ads.
 */
export type HiggsfieldModel =
  | "nano_banana_2"
  | "soul_2"
  | "marketing_studio_image";

export type AspectRatio = "1:1" | "9:16" | "16:9" | "4:5";

export type ImageStyle =
  | "editorial"
  | "cinematic"
  | "graphic"
  | "photoreal"
  | "commercial";

/**
 * Lightweight entity profile used to inject subject-specific details into the
 * prompt. The Research/Player-stats data model produces richer records, but
 * the prompt agent only needs these few fields.
 */
export interface EntityProfile {
  name: string;
  role?: string; // e.g. "striker", "manager", "captain"
  number?: string | number;
  team?: string;
  imageHint?: string; // e.g. "wearing home kit, mid-celebration"
}

export interface HiggsfieldPrompt {
  model: HiggsfieldModel;
  prompt: string;
  aspect_ratio: AspectRatio;
  negative_prompt: string;
  style: ImageStyle;
  /**
   * Deterministic key derived from the prompt inputs. The stub client uses
   * this to pick a stable sample asset so re-runs produce identical output.
   */
  seedKey: string;
}

export interface EngineerImagePromptInput {
  concept: string;
  platform: Platform;
  playerEntity?: EntityProfile | null;
  style?: ImageStyle;
  aspectRatio?: AspectRatio;
  /** Override model selection (rare — usually inferred from style/entity). */
  model?: HiggsfieldModel;
  /** Optional content category — drives model selection (player vs commercial vs marketing). */
  intent?: "player" | "marketing" | "commercial" | "matchday";
}

const PLATFORM_DEFAULT_RATIO: Record<Platform, AspectRatio> = {
  instagram: "1:1",
  tiktok: "9:16",
  youtube: "16:9",
  linkedin: "1:1",
  facebook: "16:9",
  x: "16:9",
  threads: "1:1",
  pinterest: "4:5",
  bluesky: "1:1",
  reddit: "16:9",
  weibo: "1:1",
  email: "16:9",
  video: "16:9",
};

const STYLE_DESCRIPTORS: Record<ImageStyle, string> = {
  editorial:
    "editorial sports photography, magazine cover composition, dramatic backlight",
  cinematic:
    "cinematic anamorphic lens, teal-and-orange color grade, shallow depth of field, motion-blurred crowd background",
  graphic:
    "bold graphic poster, high-contrast duotone in Cagliari red (#C8102E) and navy (#0A1B3D), halftone texture, sharp geometry",
  photoreal:
    "ultra-realistic photograph, 85mm prime lens, natural skin tones, micro-contrast detail",
  commercial:
    "commercial studio product photography, soft seamless backdrop, controlled rim light, glossy reflections",
};

const LIGHTING_FOR_INTENT: Record<
  NonNullable<EngineerImagePromptInput["intent"]>,
  string
> = {
  player: "stadium floodlights from behind, rim light on shoulders, warm key from camera right",
  marketing: "golden hour, soft directional sunlight, warm fill",
  commercial: "three-point studio lighting, large softbox key, subtle gradient backdrop",
  matchday: "stadium lights at dusk, atmospheric haze, crowd glow",
};

const COMPOSITION_FOR_RATIO: Record<AspectRatio, string> = {
  "1:1": "centered subject, rule-of-thirds vertical axis, safe headroom top 20%",
  "9:16": "vertical full-body framing, subject lower-third, generous text-safe zone in the upper 35%",
  "16:9": "wide cinematic framing, subject right-of-center, negative space on the left for headline overlay",
  "4:5": "portrait crop, subject centered, lower 25% reserved for caption overlay",
};

/**
 * Negative prompt is intentionally exhaustive — Higgsfield models respond
 * well to explicit exclusions and we want to keep the brand surface clean.
 */
const BASE_NEGATIVE_PROMPT =
  "blurry, low resolution, distorted anatomy, extra limbs, watermark, logo, signature, text artifacts, jpeg artifacts, oversaturated, cluttered background, rival team colors, bookmaker branding";

/**
 * Decide which Higgsfield model best fits the request.
 * Rules per spec:
 *   - `soul_2` → any player-focused content (portraits, fashion-style).
 *   - `marketing_studio_image` → commercial / product / ads.
 *   - `nano_banana_2` → default 4K marketing / text-safe creative.
 */
function pickModel(input: EngineerImagePromptInput): HiggsfieldModel {
  if (input.model) return input.model;
  if (input.intent === "commercial" || input.style === "commercial") {
    return "marketing_studio_image";
  }
  if (input.intent === "player" || input.playerEntity) {
    return "soul_2";
  }
  return "nano_banana_2";
}

function subjectClause(input: EngineerImagePromptInput): string {
  const { concept, playerEntity, intent } = input;
  if (playerEntity) {
    const parts = [
      `Cagliari Calcio ${playerEntity.role ?? "footballer"} ${playerEntity.name}`,
    ];
    if (playerEntity.number !== undefined && playerEntity.number !== "") {
      parts.push(`wearing the #${playerEntity.number} home shirt`);
    } else {
      parts.push("in the rossoblù home kit");
    }
    if (playerEntity.imageHint) parts.push(playerEntity.imageHint);
    parts.push(`scene context: ${concept}`);
    return parts.join(", ");
  }
  if (intent === "commercial") {
    return `Cagliari Calcio branded product hero shot — ${concept}`;
  }
  if (intent === "matchday") {
    return `Cagliari Calcio matchday atmosphere — ${concept}`;
  }
  return `Cagliari Calcio marketing visual — ${concept}`;
}

/**
 * Engineer a structured Higgsfield prompt for a concept.
 *
 * The function is fully deterministic: identical inputs produce identical
 * prompts (and identical `seedKey`). This is the contract the stub client
 * relies on to return stable sample assets across re-runs.
 */
export function engineerImagePrompt(
  input: EngineerImagePromptInput,
): HiggsfieldPrompt {
  const style: ImageStyle = input.style ?? (input.playerEntity ? "editorial" : "graphic");
  const aspect_ratio: AspectRatio =
    input.aspectRatio ?? PLATFORM_DEFAULT_RATIO[input.platform] ?? "1:1";
  const model = pickModel(input);
  const intent =
    input.intent ??
    (input.playerEntity ? "player" : style === "commercial" ? "commercial" : "marketing");

  const subject = subjectClause(input);
  const styleClause = STYLE_DESCRIPTORS[style];
  const lighting = LIGHTING_FOR_INTENT[intent];
  const composition = COMPOSITION_FOR_RATIO[aspect_ratio];
  const colorTreatment =
    "color palette anchored in Cagliari red (#C8102E) and deep navy (#0A1B3D), cinematic contrast, deep blacks";
  const textSafe =
    aspect_ratio === "9:16"
      ? "leave the top 35% as a clean text-safe zone (low detail, soft gradient)"
      : aspect_ratio === "16:9"
        ? "leave the left third as a clean text-safe zone for headline overlay"
        : "leave the bottom 25% as a clean text-safe zone for caption overlay";

  const prompt = [
    subject,
    styleClause,
    `lighting: ${lighting}`,
    `composition: ${composition}`,
    `color: ${colorTreatment}`,
    `text safety: ${textSafe}`,
    "4K, ultra detailed, professional sports media quality",
  ].join(". ");

  const seedKey = createHash("sha256")
    .update(`${model}::${aspect_ratio}::${style}::${prompt}`)
    .digest("hex")
    .slice(0, 12);

  return {
    model,
    prompt,
    aspect_ratio,
    negative_prompt: BASE_NEGATIVE_PROMPT,
    style,
    seedKey,
  };
}
