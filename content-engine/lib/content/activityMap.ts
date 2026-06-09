/**
 * Cagliari Calcio content activity map — the single source of truth for the
 * club's sales & marketing content operation. Each activity declares its
 * pillar, cadence/trigger, the platforms it ships to, the languages it runs in,
 * the template id that renders it, and the approval policy that governs it.
 *
 * Automation (workflow scheduling) and the admin UI read from this map so the
 * "what needs to get done" lives in one typed place. Every `templateId` here
 * MUST exist in `TEMPLATE_REGISTRY` (lib/render/puppeteer.ts) so nothing in the
 * calendar is un-renderable.
 */

import { TEMPLATE_REGISTRY } from "@/lib/render/puppeteer";

export type Pillar =
  | "matchday"
  | "player"
  | "commercial"
  | "brand"
  | "crm";

/** How an activity is triggered / how often it recurs. */
export type Cadence =
  | "per-fixture"
  | "live"
  | "weekly"
  | "monthly"
  | "daily"
  | "seasonal"
  | "event"
  | "data-trigger"
  | "calendar";

/** Distribution surfaces an activity targets. */
export type Channel =
  | "instagram"
  | "instagram-story"
  | "facebook"
  | "x"
  | "weibo"
  | "email"
  | "ecommerce";

export type ContentLanguage = "en" | "it" | "zh";

/**
 * Who must sign off before an activity publishes. `auto` = safe to schedule and
 * publish without a human (evergreen/brand). `review` = a human approves the
 * generated draft. `legal` = commercial/contractual copy that needs sign-off
 * (sponsors, partners, ticketing prices).
 */
export type ApprovalPolicy = "auto" | "review" | "legal";

export interface ContentActivity {
  /** Stable id, kebab-case, unique across the map. */
  id: string;
  /** Human-readable activity name. */
  name: string;
  pillar: Pillar;
  cadence: Cadence;
  /** Short description of the moment that triggers this activity. */
  trigger: string;
  channels: Channel[];
  languages: ContentLanguage[];
  /**
   * Template ids (keys of TEMPLATE_REGISTRY) that render this activity. An
   * activity can fan out to more than one template (e.g. square + story).
   */
  templateIds: string[];
  /** The copy intent used to steer the copy agent (see copyAgent intents). */
  intent: ContentIntent;
  approval: ApprovalPolicy;
}

/**
 * Editorial intents that map an activity to brand-voice guidance in the copy
 * agent. Kept in sync with `INTENT_GUIDANCE` in lib/agents/brandVoice.ts.
 */
export const CONTENT_INTENTS = [
  "fixture-announce",
  "opponent-preview",
  "lineup",
  "matchday-live",
  "result",
  "player-ratings",
  "stat",
  "motm",
  "post-match-quote",
  "matchday-email",
  "player-spotlight",
  "milestone",
  "birthday",
  "signing",
  "contract-renewal",
  "player-of-month",
  "status-update",
  "call-up",
  "membership",
  "ticket-onsale",
  "hospitality",
  "kit-launch",
  "sponsor",
  "partner",
  "on-this-day",
  "academy-result",
  "fan-feature",
  "newsletter",
  "community",
] as const;

export type ContentIntent = (typeof CONTENT_INTENTS)[number];

/** Runtime guard — true when `value` is a known content intent. */
export function isContentIntent(value: unknown): value is ContentIntent {
  return typeof value === "string" && (CONTENT_INTENTS as readonly string[]).includes(value);
}

export const CONTENT_ACTIVITY_MAP: ContentActivity[] = [
  // ── Pillar A — Matchday engine ──────────────────────────────────────────
  {
    id: "fixture-announcement",
    name: "Fixture announcement",
    pillar: "matchday",
    cadence: "per-fixture",
    trigger: "T-5d before kickoff",
    channels: ["instagram", "instagram-story", "facebook", "x"],
    languages: ["it", "en"],
    templateIds: ["instagram/square-matchday", "instagram/story-announce", "facebook/event-cover", "x/post-card"],
    intent: "fixture-announce",
    approval: "auto",
  },
  {
    id: "opponent-preview",
    name: "Opponent preview / form guide",
    pillar: "matchday",
    cadence: "per-fixture",
    trigger: "T-2d before kickoff",
    channels: ["instagram", "x", "facebook"],
    languages: ["it", "en"],
    templateIds: ["instagram/preview-card", "instagram/square-stat"],
    intent: "opponent-preview",
    approval: "auto",
  },
  {
    id: "confirmed-lineup",
    name: "Confirmed line-up / XI",
    pillar: "matchday",
    cadence: "per-fixture",
    trigger: "T-1h before kickoff",
    channels: ["instagram", "instagram-story", "x"],
    languages: ["it", "en"],
    templateIds: ["instagram/lineup-xi"],
    intent: "lineup",
    approval: "auto",
  },
  {
    id: "matchday-countdown",
    name: "Matchday countdown",
    pillar: "matchday",
    cadence: "per-fixture",
    trigger: "T-3h before kickoff",
    channels: ["instagram-story"],
    languages: ["it", "en"],
    templateIds: ["instagram/story-countdown"],
    intent: "fixture-announce",
    approval: "auto",
  },
  {
    id: "kickoff-live",
    name: "Kickoff — we're live",
    pillar: "matchday",
    cadence: "live",
    trigger: "T-0 kickoff",
    channels: ["instagram-story", "x"],
    languages: ["it", "en"],
    templateIds: ["instagram/score-update"],
    intent: "matchday-live",
    approval: "auto",
  },
  {
    id: "live-events",
    name: "Live goal / card / sub / HT",
    pillar: "matchday",
    cadence: "live",
    trigger: "In-play event",
    channels: ["x", "instagram-story"],
    languages: ["it", "en"],
    templateIds: ["instagram/score-update"],
    intent: "matchday-live",
    approval: "auto",
  },
  {
    id: "full-time-result",
    name: "Full-time result",
    pillar: "matchday",
    cadence: "per-fixture",
    trigger: "Final whistle",
    channels: ["instagram", "facebook", "x", "instagram-story"],
    languages: ["it", "en"],
    templateIds: ["instagram/result-card"],
    intent: "result",
    approval: "review",
  },
  {
    id: "player-ratings",
    name: "Player ratings",
    pillar: "matchday",
    cadence: "per-fixture",
    trigger: "FT+1h",
    channels: ["instagram", "instagram-story"],
    languages: ["it", "en"],
    templateIds: ["instagram/ratings-card"],
    intent: "player-ratings",
    approval: "review",
  },
  {
    id: "stat-of-match",
    name: "Stat of the match",
    pillar: "matchday",
    cadence: "per-fixture",
    trigger: "FT+2h",
    channels: ["instagram", "x"],
    languages: ["it", "en"],
    templateIds: ["instagram/square-stat"],
    intent: "stat",
    approval: "auto",
  },
  {
    id: "man-of-the-match",
    name: "Man of the Match",
    pillar: "matchday",
    cadence: "per-fixture",
    trigger: "FT+2h",
    channels: ["instagram", "instagram-story"],
    languages: ["it", "en"],
    templateIds: ["instagram/motm-card"],
    intent: "motm",
    approval: "review",
  },
  {
    id: "post-match-quotes",
    name: "Post-match quotes",
    pillar: "matchday",
    cadence: "per-fixture",
    trigger: "FT+3h",
    channels: ["instagram", "x"],
    languages: ["it", "en"],
    templateIds: ["instagram/square-quote"],
    intent: "post-match-quote",
    approval: "review",
  },
  {
    id: "matchday-email",
    name: "Matchday email",
    pillar: "matchday",
    cadence: "per-fixture",
    trigger: "FT+1d",
    channels: ["email"],
    languages: ["it", "en"],
    templateIds: ["email/matchday"],
    intent: "matchday-email",
    approval: "review",
  },

  // ── Pillar B — Player content engine ────────────────────────────────────
  {
    id: "player-spotlight",
    name: "Player spotlight (rotation)",
    pillar: "player",
    cadence: "weekly",
    trigger: "Editorial rotation",
    channels: ["instagram", "instagram-story", "x", "email"],
    languages: ["it", "en"],
    templateIds: ["instagram/square-player", "instagram/story-player"],
    intent: "player-spotlight",
    approval: "auto",
  },
  {
    id: "stat-milestone",
    name: "Stat milestone (100 apps, 50 goals)",
    pillar: "player",
    cadence: "data-trigger",
    trigger: "Career data threshold reached",
    channels: ["instagram", "instagram-story", "x"],
    languages: ["it", "en"],
    templateIds: ["instagram/square-milestone"],
    intent: "milestone",
    approval: "review",
  },
  {
    id: "player-birthday",
    name: "Player birthday",
    pillar: "player",
    cadence: "calendar",
    trigger: "Player birthday",
    channels: ["instagram", "instagram-story"],
    languages: ["it", "en"],
    templateIds: ["instagram/birthday-card"],
    intent: "birthday",
    approval: "auto",
  },
  {
    id: "new-signing",
    name: "New signing — Welcome",
    pillar: "player",
    cadence: "event",
    trigger: "Transfer completed",
    channels: ["instagram", "instagram-story", "facebook", "x", "weibo", "email"],
    languages: ["it", "en", "zh"],
    templateIds: ["instagram/signing-welcome"],
    intent: "signing",
    approval: "legal",
  },
  {
    id: "contract-renewal",
    name: "Contract renewal",
    pillar: "player",
    cadence: "event",
    trigger: "Contract extension signed",
    channels: ["instagram", "x"],
    languages: ["it", "en"],
    templateIds: ["instagram/contract-renewal"],
    intent: "contract-renewal",
    approval: "legal",
  },
  {
    id: "player-of-month",
    name: "Player / Goal of the Month",
    pillar: "player",
    cadence: "monthly",
    trigger: "End of month",
    channels: ["instagram", "instagram-story"],
    languages: ["it", "en"],
    templateIds: ["instagram/potm-card"],
    intent: "player-of-month",
    approval: "review",
  },
  {
    id: "status-update",
    name: "Injury / return update",
    pillar: "player",
    cadence: "event",
    trigger: "Medical update",
    channels: ["x", "instagram"],
    languages: ["it", "en"],
    templateIds: ["instagram/status-update"],
    intent: "status-update",
    approval: "review",
  },
  {
    id: "international-callup",
    name: "International call-up",
    pillar: "player",
    cadence: "event",
    trigger: "National team squad named",
    channels: ["instagram", "x"],
    languages: ["it", "en"],
    templateIds: ["instagram/callup-card"],
    intent: "call-up",
    approval: "auto",
  },

  // ── Pillar C — Commercial / sales engine ────────────────────────────────
  {
    id: "membership-campaign",
    name: "Season ticket / membership campaign",
    pillar: "commercial",
    cadence: "seasonal",
    trigger: "Campaign window",
    channels: ["instagram", "instagram-story", "facebook", "x", "email"],
    languages: ["it", "en"],
    templateIds: ["instagram/membership-promo"],
    intent: "membership",
    approval: "legal",
  },
  {
    id: "single-match-tickets",
    name: "Single-match tickets on-sale",
    pillar: "commercial",
    cadence: "per-fixture",
    trigger: "Tickets released",
    channels: ["instagram", "instagram-story", "facebook", "email"],
    languages: ["it", "en"],
    templateIds: ["instagram/ticket-onsale"],
    intent: "ticket-onsale",
    approval: "legal",
  },
  {
    id: "hospitality",
    name: "Hospitality / VIP",
    pillar: "commercial",
    cadence: "per-fixture",
    trigger: "Hospitality availability",
    channels: ["instagram", "email", "x"],
    languages: ["it", "en"],
    templateIds: ["instagram/hospitality"],
    intent: "hospitality",
    approval: "legal",
  },
  {
    id: "last-tickets-urgency",
    name: "Last-tickets urgency",
    pillar: "commercial",
    cadence: "data-trigger",
    trigger: "Low remaining inventory",
    channels: ["instagram-story", "x"],
    languages: ["it", "en"],
    templateIds: ["ecommerce/flash-sale"],
    intent: "ticket-onsale",
    approval: "review",
  },
  {
    id: "kit-launch",
    name: "New kit launch",
    pillar: "commercial",
    cadence: "event",
    trigger: "Kit reveal",
    channels: ["instagram", "instagram-story", "facebook", "x", "ecommerce"],
    languages: ["it", "en"],
    templateIds: ["ecommerce/kit-launch"],
    intent: "kit-launch",
    approval: "legal",
  },
  {
    id: "product-commerce",
    name: "Product drop / bundle / flash sale / seasonal",
    pillar: "commercial",
    cadence: "event",
    trigger: "Shop campaign",
    channels: ["ecommerce", "instagram", "instagram-story"],
    languages: ["it", "en"],
    templateIds: [
      "ecommerce/product-drop",
      "ecommerce/bundle-promo",
      "ecommerce/flash-sale",
      "ecommerce/seasonal",
      "instagram/square-promo",
      "instagram/story-promo",
    ],
    intent: "kit-launch",
    approval: "review",
  },
  {
    id: "sponsor-activation",
    name: "Sponsor activation",
    pillar: "commercial",
    cadence: "event",
    trigger: "Sponsor contract deliverable",
    channels: ["instagram", "facebook", "x", "email"],
    languages: ["it", "en"],
    templateIds: ["instagram/square-promo", "instagram/sponsor-feature"],
    intent: "sponsor",
    approval: "legal",
  },
  {
    id: "partner-announcement",
    name: "Partner announcement",
    pillar: "commercial",
    cadence: "event",
    trigger: "Partnership signed",
    channels: ["instagram", "facebook", "x", "email"],
    languages: ["it", "en"],
    templateIds: ["instagram/partner-announce"],
    intent: "partner",
    approval: "legal",
  },

  // ── Pillar D — Brand & community ─────────────────────────────────────────
  {
    id: "on-this-day",
    name: "On this day / heritage",
    pillar: "brand",
    cadence: "daily",
    trigger: "Calendar anniversary",
    channels: ["instagram", "instagram-story"],
    languages: ["it", "en"],
    templateIds: ["instagram/on-this-day"],
    intent: "on-this-day",
    approval: "auto",
  },
  {
    id: "quote-of-week",
    name: "Quote of the week",
    pillar: "brand",
    cadence: "weekly",
    trigger: "Editorial",
    channels: ["instagram"],
    languages: ["it", "en"],
    templateIds: ["instagram/square-quote"],
    intent: "post-match-quote",
    approval: "auto",
  },
  {
    id: "academy-results",
    name: "Academy / Primavera & Women's results",
    pillar: "brand",
    cadence: "per-fixture",
    trigger: "Academy/Women's fixture final whistle",
    channels: ["instagram", "x"],
    languages: ["it", "en"],
    templateIds: ["instagram/academy-result"],
    intent: "academy-result",
    approval: "auto",
  },
  {
    id: "community-csr",
    name: "Community / CSR",
    pillar: "brand",
    cadence: "event",
    trigger: "Community initiative",
    channels: ["instagram", "facebook", "email"],
    languages: ["it", "en"],
    templateIds: ["facebook/post-wide"],
    intent: "community",
    approval: "review",
  },
  {
    id: "fan-feature",
    name: "Fan UGC / matchday atmosphere",
    pillar: "brand",
    cadence: "weekly",
    trigger: "Matchweek atmosphere",
    channels: ["instagram", "instagram-story"],
    languages: ["it", "en"],
    templateIds: ["instagram/fan-feature"],
    intent: "fan-feature",
    approval: "review",
  },

  // ── Pillar E — CRM & international (cross-cutting) ───────────────────────
  {
    id: "weekly-newsletter",
    name: "Weekly newsletter",
    pillar: "crm",
    cadence: "weekly",
    trigger: "Weekly digest",
    channels: ["email"],
    languages: ["it", "en"],
    templateIds: ["email/newsletter"],
    intent: "newsletter",
    approval: "review",
  },
  {
    id: "china-market",
    name: "China market",
    pillar: "crm",
    cadence: "weekly",
    trigger: "Parallel CN push",
    channels: ["weibo", "instagram", "email"],
    languages: ["zh"],
    templateIds: ["weibo/square-cn", "instagram/square-cn", "email/matchday"],
    intent: "newsletter",
    approval: "review",
  },
];

/** Lookup an activity by id. */
export function getActivity(id: string): ContentActivity | undefined {
  return CONTENT_ACTIVITY_MAP.find((a) => a.id === id);
}

/** All activities for a given pillar. */
export function activitiesByPillar(pillar: Pillar): ContentActivity[] {
  return CONTENT_ACTIVITY_MAP.filter((a) => a.pillar === pillar);
}

/**
 * Validate that every template id referenced by the activity map exists in the
 * template registry. Returns the list of missing ids (empty = fully covered).
 * Used by tests / the verify script so the map can never reference a template
 * that isn't renderable.
 */
export function findUnmappedTemplateIds(): string[] {
  const missing = new Set<string>();
  for (const activity of CONTENT_ACTIVITY_MAP) {
    for (const templateId of activity.templateIds) {
      if (!TEMPLATE_REGISTRY[templateId]) missing.add(templateId);
    }
  }
  return Array.from(missing);
}
