/**
 * Sample variable payloads used to render template thumbnails for the
 * template library, plus a "Test render" button. Mirrors scripts/render-smoke.ts
 * so library thumbnails always reflect a known-good input shape.
 */
export type Language = "en" | "it";

export const SAMPLE_VARIABLES: Record<string, Record<string, unknown>> = {
  "instagram/square-player": {
    HERO_IMAGE_URL: "/sample-assets/player-portrait.svg",
    HEADLINE: "ZITO LUVUMBO",
    LABEL_TEXT: "PLAYER SPOTLIGHT",
    SUBHEADLINE: "Pace, flair and a knack for the spectacular from the left flank.",
    PLAYER_NUMBER: "77",
    SHOW_STATS: true,
    STATS: [
      { value: "12", label: "Apps" },
      { value: "4", label: "Goals" },
      { value: "3", label: "Assists" },
    ],
  },
  "instagram/square-matchday": {
    HERO_IMAGE_URL: "/sample-assets/stadium.svg",
    HEADLINE: "FORZA CAGLIARI",
    LABEL_TEXT: "GIORNO PARTITA",
    HOME_TEAM: "CAGLIARI",
    AWAY_TEAM: "ROMA",
    HOME_CREST_URL: "/sample-assets/crest-home.svg",
    AWAY_CREST_URL: "/sample-assets/crest-away.svg",
    MATCH_DATE: "DOM 24 NOV",
    MATCH_TIME: "20:45",
    VENUE: "UNIPOL DOMUS",
    DATE_LABEL: "DATA",
    TIME_LABEL: "INIZIO",
    VENUE_LABEL: "STADIO",
  },
  "instagram/story-announce": {
    HERO_IMAGE_URL: "/sample-assets/stadium.svg",
    HEADLINE: "WE'RE BACK",
    LABEL_TEXT: "ANNOUNCEMENT",
    SUBHEADLINE: "The Rossoblù return to the Unipol Domus this weekend. Get your tickets before kick-off.",
    PILL_TEXT: "LIVE",
    CTA_TEXT: "GET TICKETS",
    SHOW_COUNTDOWN: true,
    COUNTDOWN: [
      { value: "02", label: "Days" },
      { value: "14", label: "Hours" },
      { value: "32", label: "Mins" },
    ],
  },
  "facebook/post-wide": {
    HERO_IMAGE_URL: "/sample-assets/editorial.svg",
    HEADLINE: "Cagliari Sign New Striker From Serie B",
    LABEL_TEXT: "TRANSFER NEWS",
    SUBHEADLINE: "The club has completed the signing of a promising young forward ahead of the winter window.",
    CTA_TEXT: "READ MORE",
    URL_LABEL: "CAGLIARICALCIO.COM",
  },
  "email/newsletter": {
    HERO_IMAGE_URL: "/sample-assets/editorial.svg",
    HEADLINE: "This Week At Cagliari",
    LABEL_TEXT: "WEEKLY DIGEST",
    ISSUE_LABEL: "ISSUE 12 · NOV 24",
    LEDE: "A big home win, news from the youth academy, and a fresh drop in the club shop. Here's everything you need to know.",
    STORIES: [
      { image: "/sample-assets/thumb-1.svg", tag: "MATCH REPORT", title: "Cagliari 2-1 Verona", meta: "3 min read · Nov 23" },
      { image: "/sample-assets/thumb-2.svg", tag: "ACADEMY", title: "Primavera Top Their Group", meta: "2 min read · Nov 22" },
      { image: "/sample-assets/thumb-3.svg", tag: "SHOP", title: "New Third Kit Drops Friday", meta: "1 min read · Nov 21" },
    ],
    CTA_TEXT: "READ ONLINE",
    FOOTER_TEXT: "You're receiving this because you're part of the Cagliari Calcio community.",
  },
};

export const SAMPLE_LANGUAGES: Record<string, Language> = {
  "instagram/square-player": "en",
  "instagram/square-matchday": "it",
  "instagram/story-announce": "en",
  "facebook/post-wide": "en",
  "email/newsletter": "en",
};

export function sampleLanguageFor(templateId: string): Language {
  return SAMPLE_LANGUAGES[templateId] ?? "en";
}
