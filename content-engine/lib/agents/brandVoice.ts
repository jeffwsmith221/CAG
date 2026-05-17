// Shared brand-voice and platform-constraint primitives used by every text
// generation agent. Keeping these in one place means the copy and translation
// agents stay in lock-step, and downstream agents (research, image prompts)
// can reuse the same vocabulary.

export type Platform =
  | "instagram"
  | "tiktok"
  | "facebook"
  | "x"
  | "weibo"
  | "email"
  | "video";

export type Language = "en" | "it";

export type ContentTone =
  | "celebratory"
  | "hype"
  | "informative"
  | "commercial"
  | "respectful"
  | "playful";

export interface PlatformConstraints {
  captionMax: number;
  headlineMax: number;
  subheadlineMax: number;
  bodyMax: number;
  ctaMax: number;
  altTextMax: number;
  maxHashtags: number;
  emojiBudget: "low" | "medium" | "high";
  formality: "casual" | "neutral" | "formal";
}

export const PLATFORM_CONSTRAINTS: Record<Platform, PlatformConstraints> = {
  instagram: {
    captionMax: 2200,
    headlineMax: 60,
    subheadlineMax: 90,
    bodyMax: 280,
    ctaMax: 24,
    altTextMax: 125,
    maxHashtags: 12,
    emojiBudget: "medium",
    formality: "casual",
  },
  tiktok: {
    captionMax: 2200,
    headlineMax: 50,
    subheadlineMax: 80,
    bodyMax: 220,
    ctaMax: 20,
    altTextMax: 125,
    maxHashtags: 6,
    emojiBudget: "high",
    formality: "casual",
  },
  facebook: {
    captionMax: 2000,
    headlineMax: 70,
    subheadlineMax: 110,
    bodyMax: 400,
    ctaMax: 28,
    altTextMax: 200,
    maxHashtags: 4,
    emojiBudget: "low",
    formality: "neutral",
  },
  x: {
    captionMax: 280,
    headlineMax: 50,
    subheadlineMax: 80,
    bodyMax: 240,
    ctaMax: 20,
    altTextMax: 200,
    maxHashtags: 3,
    emojiBudget: "low",
    formality: "casual",
  },
  weibo: {
    captionMax: 2000,
    headlineMax: 40,
    subheadlineMax: 70,
    bodyMax: 280,
    ctaMax: 16,
    altTextMax: 140,
    maxHashtags: 4,
    emojiBudget: "medium",
    formality: "neutral",
  },
  email: {
    captionMax: 600,
    headlineMax: 80,
    subheadlineMax: 140,
    bodyMax: 1200,
    ctaMax: 30,
    altTextMax: 200,
    maxHashtags: 0,
    emojiBudget: "low",
    formality: "formal",
  },
  video: {
    captionMax: 500,
    headlineMax: 60,
    subheadlineMax: 100,
    bodyMax: 300,
    ctaMax: 24,
    altTextMax: 200,
    maxHashtags: 6,
    emojiBudget: "medium",
    formality: "neutral",
  },
};

export const CAGLIARI_BRAND_VOICE = `
Cagliari Calcio brand voice:
- Proud, warm, Sardinian. The club is a community, not a corporation.
- Confident without arrogance. Respectful of opponents, fierce for our colours.
- Bilingual by default (Italian-first), with deep love for Sardinia and its identity.
- Use the present tense. Short, punchy sentences. Avoid corporate jargon.
- Lead with emotion (passion, pride, history) before facts (stats, fixtures).
- Always inclusive of every generation of supporters — nonni, genitori, bambini.
`.trim();

export const CLUB_TERMINOLOGY = `
Club-specific terminology — use these exact terms:
- "Unipol Domus" (current stadium name)
- "Rossoblù" (the red-and-blue, our identity colour)
- "I Quattro Mori" (the four Moors — Sardinia's emblem)
- "Casteddu" (Cagliari in Sardinian)
- "Isola" (the island, Sardinia)
- "Sardegna Arena" — only when referencing historical 2017–2021 era
- Never write "Cagliari FC" — it is "Cagliari Calcio" or simply "Cagliari".
- Never abbreviate as "CFC" in public copy.
`.trim();

export const ITALIAN_FOOTBALL_VOCABULARY = `
Italian football vocabulary cheatsheet:
- "Forza Cagliari", "Forza Casteddu" (rallying cries)
- "Match day" → "giornata"; "kick-off" → "fischio d'inizio"
- "Striker" → "attaccante"; "midfielder" → "centrocampista"; "defender" → "difensore"
- "Captain" → "capitano"; "head coach" → "mister" (informal) or "allenatore"
- "Stand" → "curva" (Curva Nord, Curva Sud); "ultras" → "tifoseria organizzata"
- "Comeback" → "rimonta"; "clean sheet" → "porta inviolata"
- "Derby" stays "derby"; "stoppage time" → "recupero"
- Hashtag staples: #ForzaCasteddu #CagliariCalcio #Rossoblù #IQuattroMori #SerieA
`.trim();

export function platformGuidance(
  platform: Platform,
  language: Language,
): string {
  const c = PLATFORM_CONSTRAINTS[platform];
  const formalityMap: Record<typeof c.formality, string> = {
    casual: "casual, conversational, emoji-friendly",
    neutral: "warm but composed, light emoji use",
    formal: "polished, no slang, minimal emoji",
  };
  const emojiMap: Record<typeof c.emojiBudget, string> = {
    low: "use 0–1 emoji per piece",
    medium: "use 1–3 emoji thoughtfully",
    high: "emoji-rich, expressive, but never spammy",
  };
  return [
    `Platform: ${platform} (${language === "it" ? "Italian" : "English"} copy).`,
    `Tone: ${formalityMap[c.formality]}.`,
    `Emoji: ${emojiMap[c.emojiBudget]}.`,
    `Hard limits — caption ≤ ${c.captionMax} chars, headline ≤ ${c.headlineMax}, subheadline ≤ ${c.subheadlineMax}, body ≤ ${c.bodyMax}, CTA ≤ ${c.ctaMax}, altText ≤ ${c.altTextMax}, hashtags ≤ ${c.maxHashtags}.`,
    `Never silently exceed these limits — produce shorter copy that fits.`,
  ].join("\n");
}

export function languageGuidance(language: Language): string {
  if (language === "it") {
    return [
      "Scrivi in lingua italiana naturale e idiomatica, non tradurre alla lettera.",
      "Usa la cultura calcistica italiana e l'identità sarda con orgoglio.",
      "Tu/Voi: rivolgiti ai tifosi con il 'tu' sui social, 'voi' nelle email.",
      "Mantieni alcuni hashtag in italiano (#ForzaCasteddu, #Rossoblù) — non tradurli.",
    ].join("\n");
  }
  return [
    "Write in natural, native English — not translated Italian.",
    "Address fans directly with 'you'. Stadium and team names stay in Italian.",
    "Keep core hashtags in their original form (#ForzaCasteddu, #Rossoblù) — never translate them.",
    "Explain Italian-only terms briefly the first time they appear if context demands it.",
  ].join("\n");
}
