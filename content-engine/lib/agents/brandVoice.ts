// Shared brand-voice and platform-constraint primitives used by every text
// generation agent. Keeping these in one place means the copy and translation
// agents stay in lock-step, and downstream agents (research, image prompts)
// can reuse the same vocabulary.

export type Platform =
  | "instagram"
  | "tiktok"
  | "youtube"
  | "linkedin"
  | "facebook"
  | "x"
  | "threads"
  | "pinterest"
  | "bluesky"
  | "reddit"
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
  youtube: {
    captionMax: 5000,
    headlineMax: 100,
    subheadlineMax: 140,
    bodyMax: 1500,
    ctaMax: 30,
    altTextMax: 200,
    maxHashtags: 8,
    emojiBudget: "low",
    formality: "neutral",
  },
  linkedin: {
    captionMax: 3000,
    headlineMax: 90,
    subheadlineMax: 140,
    bodyMax: 1300,
    ctaMax: 30,
    altTextMax: 200,
    maxHashtags: 5,
    emojiBudget: "low",
    formality: "formal",
  },
  threads: {
    captionMax: 500,
    headlineMax: 50,
    subheadlineMax: 80,
    bodyMax: 480,
    ctaMax: 20,
    altTextMax: 200,
    maxHashtags: 5,
    emojiBudget: "medium",
    formality: "casual",
  },
  pinterest: {
    captionMax: 500,
    headlineMax: 100,
    subheadlineMax: 120,
    bodyMax: 480,
    ctaMax: 24,
    altTextMax: 200,
    maxHashtags: 8,
    emojiBudget: "low",
    formality: "neutral",
  },
  bluesky: {
    captionMax: 300,
    headlineMax: 50,
    subheadlineMax: 80,
    bodyMax: 280,
    ctaMax: 20,
    altTextMax: 200,
    maxHashtags: 4,
    emojiBudget: "medium",
    formality: "casual",
  },
  reddit: {
    captionMax: 4000,
    headlineMax: 300,
    subheadlineMax: 300,
    bodyMax: 2000,
    ctaMax: 40,
    altTextMax: 200,
    maxHashtags: 0,
    emojiBudget: "low",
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

/**
 * Per-intent editorial guidance. Keyed by `ContentIntent` (defined in
 * lib/content/activityMap.ts) so adding a new intent to the activity map forces
 * a matching entry here — the `Record<ContentIntent, string>` type makes a
 * missing intent a compile error. Each line steers the copy agent toward the
 * right angle, tone and call-to-action for that moment.
 */
export const INTENT_GUIDANCE: Record<
  import("@/lib/content/activityMap").ContentIntent,
  string
> = {
  "fixture-announce":
    "Build anticipation for an upcoming fixture. Name the opponent, the competition and the date. Confident, rallying — end looking ahead to kickoff.",
  "opponent-preview":
    "Preview the opponent with respect and a tactical eye. Acknowledge their strengths, then turn to our belief at home. No disrespect, no complacency.",
  lineup:
    "Reveal the starting XI. Crisp and factual, but proud — these are the eleven carrying the colours today. Keep it scannable.",
  "matchday-live":
    "Live in-play moment. Immediate, present-tense, high energy. Short bursts. Capture the emotion of the second it happened.",
  result:
    "Report the final result. If a win, celebrate the togetherness that earned it; if not, stay dignified and forward-looking. Always thank the support.",
  "player-ratings":
    "Frame individual ratings fairly. Highlight standout performers without burying those who struggled. Analytical but warm.",
  stat: "Surface a single striking stat as the hero. Let the number do the talking; one line of context, no filler.",
  motm: "Crown the man of the match. Make the chosen player the centre of the piece — their decisive moments, the fans' verdict.",
  "post-match-quote":
    "Carry a quote from a player or the mister. Keep the voice authentic to the speaker; minimal framing around their words.",
  "matchday-email":
    "Email recap/preview around a fixture. More room to breathe — set the scene, give the key details, point to a clear action (tickets/read more).",
  "player-spotlight":
    "Spotlight one player in the rotation. Mix personality with on-pitch identity. Make supporters feel closer to them.",
  milestone:
    "Mark a career milestone (apps, goals). Celebratory and historic — place the achievement in the club's story.",
  birthday:
    "Wish a player a happy birthday from the whole Rossoblù family. Warm, personal, community-first. Italian 'Auguri' welcome.",
  signing:
    "Welcome a new signing. Excited but measured — this is an official announcement. Welcome them to the Isola and the family. Legal-sensitive: stick to confirmed facts.",
  "contract-renewal":
    "Celebrate a contract renewal as a commitment to the colours. Emphasise belonging and the road ahead. Legal-sensitive: only confirmed terms.",
  "player-of-month":
    "Award player/goal of the month. Recap why they earned it across the month. Proud and celebratory.",
  "status-update":
    "Communicate an injury or return update. Calm, clear, caring. No speculation on timelines beyond what's confirmed; reassure the supporters.",
  "call-up":
    "Congratulate a player on an international call-up. Proud that the Rossoblù are represented on the world stage.",
  membership:
    "Sell season memberships. Lead with belonging and the matchday experience, then the value. Clear CTA. Legal-sensitive: prices must be accurate.",
  "ticket-onsale":
    "Announce single-match tickets on sale. Practical and urgent-but-friendly. State the match, date, venue, price-from and the buying action. Legal-sensitive on prices.",
  hospitality:
    "Sell premium hospitality. Aspirational, refined tone. Sell the experience (dining, lounge, the best seats) over a hard price. Legal-sensitive on terms.",
  "kit-launch":
    "Launch a new kit or product. Design-led and proud — tie the look to the rossoblù tradition. Drive to the shop. Legal-sensitive on price.",
  sponsor:
    "Activate a sponsor partnership. Respect the partner's brand while keeping our voice. Make the value to fans clear. Legal-sensitive: approved messaging only.",
  partner:
    "Announce a new partner. Welcoming and forward-looking — a shared journey. Legal-sensitive: confirmed, approved wording only.",
  "on-this-day":
    "Recall a moment from the club's history. Nostalgic and proud — honour the heritage and connect it to today's supporters.",
  "academy-result":
    "Report an academy / Primavera / Women's result. Celebrate the next generation and the wider club with the same pride as the first team.",
  "fan-feature":
    "Feature the supporters and matchday atmosphere. Community-first, grateful — the fans are the twelfth player. Credit the source.",
  newsletter:
    "Weekly digest. Friendly editorial voice that ties the week's threads together and points to the full stories. Room to breathe.",
  community:
    "Community / CSR initiative. Sincere and humble — focus on people and impact, never self-congratulatory marketing.",
};

/** Editorial guidance string for a content intent. */
export function intentGuidance(
  intent: import("@/lib/content/activityMap").ContentIntent,
): string {
  return `Editorial intent — ${intent}: ${INTENT_GUIDANCE[intent]}`;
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
