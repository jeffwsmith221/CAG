import { PrismaClient } from "@prisma/client";
import {
  CONTENT_ACTIVITY_MAP,
  activitiesByPillar,
  type ContentActivity,
  type ContentIntent,
  type Pillar,
} from "../lib/content/activityMap";
import {
  getVideoPreset,
  imageIntentForStartImage,
  imageStyleForStartImage,
  type VideoPreset,
} from "../lib/content/videoPresets";

const prisma = new PrismaClient();

// ─── Video motion presets per workflow ───────────────────────────────────────
//
// Task #32: every relevant workflow/bundle gains ONE video item produced from a
// named motion preset (lib/content/videoPresets.ts). The preset drives the
// VideoPromptAgent (intent → aspect/style/motion/camera/duration/CTA) and the
// SeedanceVideo node renders the clip (a stub MP4 today). The video stage is a
// self-contained chain appended off the copy node:
//
//   Copy → ImagePromptAgent → HiggsfieldImage → VideoPromptAgent → SeedanceVideo
//
// so the start frame matches the clip's subject and Seedance gets a coherent
// start_image. The terminal SeedanceVideo node is wired into the same approval /
// scheduler path as the image renders, so the clip carries a scheduledFor and
// its videoPath surfaces in batch review.

/** Activity id → motion preset id. Activities not listed get no video stage. */
const PRESET_BY_ACTIVITY: Record<string, string> = {
  // Matchday (these live in the connected matchday sequence)
  "fixture-announcement": "matchday-hype",
  "matchday-countdown": "countdown-teaser",
  "live-events": "goal-celebration",
  "full-time-result": "full-time-result",
  "stat-of-match": "stat-motion",
  // Player
  "player-spotlight": "player-spotlight",
  "stat-milestone": "stat-motion",
  "new-signing": "signing-reveal",
  // Commercial
  "kit-launch": "merch-launch",
  "product-commerce": "merch-launch",
  "sponsor-activation": "sponsor-stinger",
};

/** Bundle id → motion preset id for the curated manual bundles. */
const VIDEO_PRESET_BY_BUNDLE: Record<string, string> = {
  "bundle-match-day": "matchday-hype",
  "bundle-player-spotlight": "player-spotlight",
  "bundle-merch-drop": "merch-launch",
  "bundle-sponsor-activation": "sponsor-stinger",
};

/**
 * Append a self-contained video stage off `sourceId` (a CopyAgent node):
 *   source → ImagePromptAgent → HiggsfieldImage → VideoPromptAgent → SeedanceVideo
 * Returns the terminal SeedanceVideo node id so the caller can wire it into the
 * workflow's approval / scheduler path alongside the image renders.
 */
function appendVideoStage(
  nodes: unknown[],
  edges: unknown[],
  opts: {
    sourceId: string;
    preset: VideoPreset;
    prefix: string;
    baseX: number;
    baseY: number;
  },
): string {
  const { sourceId, preset, prefix, baseX, baseY } = opts;
  const col = 280;
  const aspect = preset.aspects[0];
  const imgId = `${prefix}-vimg`;
  const higgsId = `${prefix}-vhiggs`;
  const vpId = `${prefix}-vprompt`;
  const seedId = `${prefix}-vseed`;

  nodes.push({
    id: imgId,
    type: "ImagePromptAgent",
    position: { x: baseX, y: baseY },
    data: {
      label: `${preset.name} — start frame`,
      config: {
        intent: imageIntentForStartImage(preset.startImage),
        style: imageStyleForStartImage(preset.startImage),
        aspectRatio: aspect,
      },
    },
  });
  nodes.push({
    id: higgsId,
    type: "HiggsfieldImage",
    position: { x: baseX + col, y: baseY },
    data: { label: "Start frame (AI)", config: {} },
  });
  nodes.push({
    id: vpId,
    type: "VideoPromptAgent",
    position: { x: baseX + col * 2, y: baseY },
    data: {
      label: `${preset.name} — video prompt`,
      config: { presetId: preset.id, cta: preset.copyCta },
    },
  });
  nodes.push({
    id: seedId,
    type: "SeedanceVideo",
    position: { x: baseX + col * 3, y: baseY },
    data: { label: `Seedance — ${preset.name}`, config: {} },
  });

  edges.push({ id: `e-${prefix}-src-vimg`, source: sourceId, target: imgId });
  edges.push({ id: `e-${prefix}-vimg-vhiggs`, source: imgId, target: higgsId });
  edges.push({ id: `e-${prefix}-vhiggs-vprompt`, source: higgsId, target: vpId });
  edges.push({ id: `e-${prefix}-vprompt-vseed`, source: vpId, target: seedId });

  return seedId;
}

type BundleStep = {
  templateId: string;
  label: string;
  width?: number;
  height?: number | null;
};

type Bundle = {
  id: string;
  name: string;
  description: string;
  language: "en" | "it" | "both" | "zh";
  tone: string;
  steps: BundleStep[];
};

function buildBundleNodesEdges(bundle: Bundle) {
  const colX = 280;
  const rowY = 140;
  const nodes: unknown[] = [
    {
      id: "n1",
      type: "TriggerManual",
      position: { x: 0, y: 0 },
      data: {
        label: "Concept",
        config: {
          concept: `Describe the ${bundle.name.toLowerCase()} (opponent, hero player, date, hook, etc.)`,
        },
      },
    },
    {
      id: "n2",
      type: "CopyAgent",
      position: { x: colX, y: 0 },
      data: {
        label: bundle.language === "zh" ? "Copy (CN)" : bundle.language === "both" ? "Copy EN+IT" : `Copy ${bundle.language.toUpperCase()}`,
        config: {
          language: bundle.language,
          tone: bundle.tone,
        },
      },
    },
  ];

  const edges: unknown[] = [{ id: "e0", source: "n1", target: "n2" }];

  bundle.steps.forEach((step, idx) => {
    const tplId = `t${idx + 1}`;
    const renderId = `r${idx + 1}`;
    const y = idx * rowY - ((bundle.steps.length - 1) * rowY) / 2;

    nodes.push({
      id: tplId,
      type: "HTMLTemplate",
      position: { x: colX * 2, y },
      data: {
        label: step.label,
        config: {
          templateId: step.templateId,
        },
      },
    });
    nodes.push({
      id: renderId,
      type: "PuppeteerRender",
      position: { x: colX * 3, y },
      data: {
        label: "Render PNG",
        config: {
          width: step.width ?? 1080,
          height: step.height ?? null,
          deviceScale: 2,
        },
      },
    });

    edges.push({ id: `e-cpy-${idx}`, source: "n2", target: tplId });
    edges.push({ id: `e-tpl-${idx}`, source: tplId, target: renderId });
  });

  // Append one video item (motion preset) for bundles that ship video.
  const presetId = VIDEO_PRESET_BY_BUNDLE[bundle.id];
  const preset = presetId ? getVideoPreset(presetId) : undefined;
  if (preset) {
    const videoY = (bundle.steps.length * rowY) / 2 + rowY;
    appendVideoStage(nodes, edges, {
      sourceId: "n2",
      preset,
      prefix: "bvid",
      baseX: colX * 2,
      baseY: videoY,
    });
  }

  return { nodes, edges };
}

const BUNDLES: Bundle[] = [
  {
    id: "bundle-match-day",
    name: "Match Day Bundle",
    description:
      "Pre-match through kickoff drop in EN+IT. Produces Instagram square + story countdown + Facebook event cover + Facebook wide post + X card + matchday email.",
    language: "both",
    tone: "sports-news",
    steps: [
      { templateId: "instagram/square-matchday", label: "IG Square — Matchday" },
      { templateId: "instagram/story-announce", label: "IG Story — Announce", width: 1080, height: 1920 },
      { templateId: "instagram/story-countdown", label: "IG Story — Countdown", width: 1080, height: 1920 },
      { templateId: "facebook/event-cover", label: "FB Event Cover", width: 1920, height: 1080 },
      { templateId: "x/post-card", label: "X — Post Card", width: 1600, height: 900 },
      { templateId: "email/matchday", label: "Email — Matchday", width: 600 },
    ],
  },
  {
    id: "bundle-player-spotlight",
    name: "Player Spotlight Bundle",
    description:
      "Feature one player across the network in EN+IT. Produces Instagram square player + story player + stat card + quote card + X card + email newsletter section.",
    language: "both",
    tone: "feature-story",
    steps: [
      { templateId: "instagram/square-player", label: "IG Square — Player" },
      { templateId: "instagram/story-player", label: "IG Story — Player", width: 1080, height: 1920 },
      { templateId: "instagram/square-stat", label: "IG Square — Stat" },
      { templateId: "instagram/square-quote", label: "IG Square — Quote" },
      { templateId: "x/post-card", label: "X — Post Card", width: 1600, height: 900 },
      { templateId: "email/newsletter", label: "Email — Newsletter", width: 600 },
    ],
  },
  {
    id: "bundle-merch-drop",
    name: "Merch Drop Bundle",
    description:
      "Commerce-focused product launch in EN+IT. Produces ecommerce product drop + bundle promo + flash sale + Instagram square promo + Instagram story promo + X card.",
    language: "both",
    tone: "promotional",
    steps: [
      { templateId: "ecommerce/product-drop", label: "Ecom — Product Drop" },
      { templateId: "ecommerce/bundle-promo", label: "Ecom — Bundle Promo" },
      { templateId: "ecommerce/flash-sale", label: "Ecom — Flash Sale" },
      { templateId: "instagram/square-promo", label: "IG Square — Promo" },
      { templateId: "instagram/story-promo", label: "IG Story — Promo", width: 1080, height: 1920 },
      { templateId: "x/post-card", label: "X — Post Card", width: 1600, height: 900 },
    ],
  },
  {
    id: "bundle-china-market",
    name: "China Market Bundle",
    description:
      "Localized push for Weibo + Douyin audience. Produces Weibo CN square + Instagram CN square + matchday email (CN body). Copy is generated in Simplified Chinese.",
    language: "zh",
    tone: "sports-news",
    steps: [
      { templateId: "weibo/square-cn", label: "Weibo — Square CN" },
      { templateId: "instagram/square-cn", label: "IG Square — CN" },
      { templateId: "email/matchday", label: "Email — Matchday CN", width: 600 },
    ],
  },
  {
    id: "bundle-sponsor-activation",
    name: "Sponsor Activation Bundle",
    description:
      "Sponsorship deliverables in one go (EN+IT). Produces Instagram square promo + story promo + Facebook wide post + X card + email newsletter mention.",
    language: "both",
    tone: "promotional",
    steps: [
      { templateId: "instagram/square-promo", label: "IG Square — Sponsor" },
      { templateId: "instagram/story-promo", label: "IG Story — Sponsor", width: 1080, height: 1920 },
      { templateId: "facebook/post-wide", label: "FB — Wide Post", width: 1920, height: 1080 },
      { templateId: "x/post-card", label: "X — Post Card", width: 1600, height: 900 },
      { templateId: "email/newsletter", label: "Email — Sponsor Mention", width: 600 },
    ],
  },
];

// ─── Activity → workflow automation ──────────────────────────────────────────
//
// Task #31: turn every activity in the content activity map into an automated
// workflow with the correct trigger, cadence, and approval policy. The map
// (lib/content/activityMap.ts) is the single source of truth — this builder
// reads each activity and emits a runnable workflow graph that matches the
// orchestrator's NodeType union exactly.

type TriggerKind = "manual" | "scheduled" | "research" | "webhook";

interface Automation {
  /** Workflow.trigger column value. */
  trigger: TriggerKind;
  /** Trigger node type in the graph. */
  triggerNode: "TriggerScheduled" | "TriggerResearch" | "TriggerWebhook" | "TriggerManual";
  /** Cron expression (Europe/Rome) — null = not auto-scheduled. */
  schedule: string | null;
}

/**
 * Copy tone per editorial intent. Values must be members of ContentTone
 * (lib/agents/brandVoice.ts): celebratory | hype | informative | commercial |
 * respectful | playful.
 */
const TONE_BY_INTENT: Record<ContentIntent, string> = {
  "fixture-announce": "hype",
  "opponent-preview": "informative",
  lineup: "informative",
  "matchday-live": "hype",
  result: "informative",
  "player-ratings": "informative",
  stat: "informative",
  motm: "celebratory",
  "post-match-quote": "respectful",
  "matchday-email": "informative",
  "player-spotlight": "celebratory",
  milestone: "celebratory",
  birthday: "celebratory",
  signing: "celebratory",
  "contract-renewal": "celebratory",
  "player-of-month": "celebratory",
  "status-update": "respectful",
  "call-up": "celebratory",
  membership: "commercial",
  "ticket-onsale": "commercial",
  hospitality: "commercial",
  "kit-launch": "commercial",
  sponsor: "commercial",
  partner: "commercial",
  "on-this-day": "respectful",
  "academy-result": "informative",
  "fan-feature": "playful",
  newsletter: "informative",
  community: "respectful",
};

/**
 * Explicit cron schedules (Europe/Rome) for the scheduled / data-triggered
 * activities. Times are spread across the week so the worker never fires a
 * burst of heavy render jobs at the same minute.
 */
const CRON_BY_ACTIVITY: Record<string, string> = {
  "player-spotlight": "0 10 * * 1", // Mon 10:00 — weekly rotation
  "weekly-newsletter": "0 9 * * 5", // Fri 09:00 — weekly digest
  "quote-of-week": "0 12 * * 3", // Wed 12:00 — quote of the week
  "fan-feature": "0 17 * * 1", // Mon 17:00 — matchweek atmosphere
  "china-market": "0 4 * * 2", // Tue 04:00 (Rome) — CN morning push
  "on-this-day": "0 8 * * *", // daily 08:00 — heritage
  "player-birthday": "0 8 * * *", // daily 08:00 — birthday check
  "player-of-month": "0 11 1 * *", // 1st of month 11:00
  "membership-campaign": "0 10 1 * *", // 1st of month 10:00 — campaign window
  "stat-milestone": "30 9 * * *", // daily 09:30 — career data thresholds
  "last-tickets-urgency": "0 14 * * *", // daily 14:00 — low inventory check
};

/** Default cron by cadence when an activity has no explicit override. */
function defaultCron(cadence: ContentActivity["cadence"]): string {
  switch (cadence) {
    case "daily":
      return "0 8 * * *";
    case "weekly":
      return "0 10 * * 1";
    case "monthly":
      return "0 11 1 * *";
    case "seasonal":
      return "0 10 1 * *";
    case "calendar":
      return "0 8 * * *";
    case "data-trigger":
      return "0 9 * * *";
    default:
      return "0 9 * * *";
  }
}

/** Derive the trigger type + cron schedule for an activity from its cadence. */
function automationFor(a: ContentActivity): Automation {
  switch (a.cadence) {
    case "weekly":
    case "daily":
    case "monthly":
    case "seasonal":
    case "calendar":
      return {
        trigger: "scheduled",
        triggerNode: "TriggerScheduled",
        schedule: CRON_BY_ACTIVITY[a.id] ?? defaultCron(a.cadence),
      };
    case "data-trigger":
      // Data thresholds are surfaced by the research agent (player-stats /
      // ecommerce-calendar fixtures), so these run on the research trigger and
      // poll daily.
      return {
        trigger: "research",
        triggerNode: "TriggerResearch",
        schedule: CRON_BY_ACTIVITY[a.id] ?? defaultCron(a.cadence),
      };
    case "event":
    case "live":
    case "per-fixture":
    default:
      // Event / live / standalone per-fixture moments are kicked off by an
      // external webhook (or run manually) — no fixed cadence.
      return { trigger: "webhook", triggerNode: "TriggerWebhook", schedule: null };
  }
}

/** Copy-agent language config from the activity's declared languages. */
function copyLanguage(a: ContentActivity): "both" | "zh" {
  // The copy agent generates EN+IT ("both"); Simplified Chinese activities run
  // a dedicated CN pass. Mixed it/en/zh activities still ship EN+IT here (the
  // China-market workflow covers the CN surface).
  if (a.languages.length === 1 && a.languages[0] === "zh") return "zh";
  return "both";
}

const PILLAR_LABEL: Record<Pillar, string> = {
  matchday: "Matchday",
  player: "Player",
  commercial: "Commercial",
  brand: "Brand",
  crm: "CRM",
};

const CADENCE_LABEL: Record<ContentActivity["cadence"], string> = {
  "per-fixture": "per fixture",
  live: "live",
  weekly: "weekly",
  monthly: "monthly",
  daily: "daily",
  seasonal: "seasonal",
  event: "event-triggered",
  "data-trigger": "data-triggered",
  calendar: "calendar-triggered",
};

const APPROVAL_LABEL = {
  auto: "auto-publish",
  review: "needs review",
  legal: "needs legal sign-off",
} as const;

interface BuiltGraph {
  nodes: unknown[];
  edges: unknown[];
}

/**
 * Build a single-stage activity workflow:
 *
 *   Trigger → CopyAgent → (per template: HTMLTemplate → PuppeteerRender)
 *           → [ApprovalGate]            (review / legal)
 *           → Scheduler(immediate) → Publish   (auto)
 *
 * Approval policy: `auto` activities flow straight through Scheduler → Publish
 * (the publish stub fires inline). `review` / `legal` activities terminate at
 * an ApprovalGate, which pauses the run (status awaiting_approval). Gated
 * branches never reach a Scheduler, so they carry no `scheduledFor` and the
 * schedule worker will not auto-publish them — a human must approve first.
 */
function buildActivityGraph(a: ContentActivity, autom: Automation): BuiltGraph {
  const col = 280;
  const rowGap = 160;
  const nodes: unknown[] = [];
  const edges: unknown[] = [];
  const needsGate = a.approval !== "auto";
  const lang = copyLanguage(a);

  const triggerConfig: Record<string, unknown> =
    autom.triggerNode === "TriggerResearch"
      ? { topic: a.name }
      : { concept: `${a.name} — ${a.trigger}` };

  nodes.push({
    id: "trigger",
    type: autom.triggerNode,
    position: { x: 0, y: 0 },
    data: { label: a.trigger, config: triggerConfig },
  });
  nodes.push({
    id: "copy",
    type: "CopyAgent",
    position: { x: col, y: 0 },
    data: {
      label: lang === "zh" ? "Copy (CN)" : "Copy EN+IT",
      config: { language: lang, tone: TONE_BY_INTENT[a.intent], intent: a.intent },
    },
  });
  edges.push({ id: "e-trigger-copy", source: "trigger", target: "copy" });

  const renderIds: string[] = [];
  a.templateIds.forEach((tpl, i) => {
    const ty = `tpl${i}`;
    const ry = `render${i}`;
    const y = i * rowGap - ((a.templateIds.length - 1) * rowGap) / 2;
    nodes.push({
      id: ty,
      type: "HTMLTemplate",
      position: { x: col * 2, y },
      data: { label: tpl, config: { templateId: tpl } },
    });
    nodes.push({
      id: ry,
      type: "PuppeteerRender",
      position: { x: col * 3, y },
      data: { label: "Render PNG", config: { deviceScale: 2 } },
    });
    edges.push({ id: `e-copy-${i}`, source: "copy", target: ty });
    edges.push({ id: `e-tpl-${i}`, source: ty, target: ry });
    renderIds.push(ry);
  });

  // Optional video item: append a motion-preset clip and feed its terminal
  // SeedanceVideo node into the same approval / scheduler path as the renders.
  const vPresetId = PRESET_BY_ACTIVITY[a.id];
  const vPreset = vPresetId ? getVideoPreset(vPresetId) : undefined;
  if (vPreset) {
    const videoY = ((a.templateIds.length - 1) * rowGap) / 2 + rowGap;
    const seedId = appendVideoStage(nodes, edges, {
      sourceId: "copy",
      preset: vPreset,
      prefix: "act",
      baseX: col * 2,
      baseY: videoY,
    });
    renderIds.push(seedId);
  }

  let x = col * 4;
  let upstream = renderIds;
  if (needsGate) {
    nodes.push({
      id: "gate",
      type: "ApprovalGate",
      position: { x, y: 0 },
      data: { label: `Approval — ${APPROVAL_LABEL[a.approval]}` },
    });
    for (const r of renderIds) edges.push({ id: `e-${r}-gate`, source: r, target: "gate" });
    upstream = ["gate"];
    x += col;
  } else {
    nodes.push({
      id: "scheduler",
      type: "Scheduler",
      position: { x, y: 0 },
      data: { label: "Schedule", config: { mode: "immediate" } },
    });
    for (const r of renderIds) edges.push({ id: `e-${r}-sched`, source: r, target: "scheduler" });
    upstream = ["scheduler"];
    x += col;
    nodes.push({
      id: "publish",
      type: "Publish",
      position: { x, y: 0 },
      data: { label: "Publish", config: {} },
    });
    for (const u of upstream) edges.push({ id: `e-${u}-publish`, source: u, target: "publish" });
  }

  return { nodes, edges };
}

function activityDescription(a: ContentActivity, autom: Automation): string {
  const cron = autom.schedule ? ` (cron ${autom.schedule})` : "";
  return [
    `${PILLAR_LABEL[a.pillar]} • ${CADENCE_LABEL[a.cadence]} • ${APPROVAL_LABEL[a.approval]}.`,
    `Trigger: ${a.trigger} → ${autom.trigger}${cron}.`,
    `Channels: ${a.channels.join(", ")}.`,
    `Renders ${a.templateIds.length} template(s): ${a.templateIds.join(", ")}.`,
  ].join(" ");
}

// ─── Matchday sequence (connected, fixture-keyed) ────────────────────────────
//
// The whole matchday pillar runs as ONE connected workflow off a fixture date.
// Each stage schedules itself relative to kickoff via a run-time offset
// (Scheduler config.offsetMin): the webhook trigger resolves the kickoff when
// the workflow actually runs (from a real fixture date passed in, or a rolling
// 7-day default), so re-runs always schedule into the future instead of
// replaying baked-in timestamps. Auto stages end in a Scheduler so the
// schedule worker publishes them when due; review stages end in an ApprovalGate
// so a human signs off the post-match package before it goes out.

/** Lead time (minutes) before the default rolling kickoff used when no real
 *  fixture date is supplied at run time. Must exceed the earliest (most
 *  negative) stage offset so every pre-match stage still lands in the future. */
const MATCHDAY_DEFAULT_LEAD_MIN = 7 * 1440; // 7 days

/** Minutes relative to kickoff for each matchday stage. */
const MATCHDAY_OFFSET_MIN: Record<string, number> = {
  "fixture-announcement": -5 * 1440, // T-5d
  "opponent-preview": -2 * 1440, // T-2d
  "matchday-countdown": -180, // T-3h
  "confirmed-lineup": -60, // T-1h
  "kickoff-live": 0, // kickoff
  "live-events": 25, // first-half event
  "full-time-result": 115, // full time
  "player-ratings": 175, // FT+1h
  "stat-of-match": 235, // FT+2h
  "man-of-the-match": 240, // FT+2h
  "post-match-quotes": 295, // FT+3h
  "matchday-email": 1440, // FT+~1d
};

function buildMatchdaySequence(): BuiltGraph & { fixtureLabel: string } {
  const fixtureLabel = "Cagliari vs Roma — Serie A (Unipol Domus)";
  const col = 280;
  const rowGap = 200;
  const nodes: unknown[] = [];
  const edges: unknown[] = [];

  nodes.push({
    id: "trigger",
    type: "TriggerWebhook",
    position: { x: 0, y: 0 },
    data: {
      label: "Fixture confirmed",
      // No baked kickoff: the webhook trigger resolves it at run time from a
      // supplied fixture date, or falls back to now + leadMinutes so the chain
      // always schedules into the future.
      config: {
        concept: `${fixtureLabel} — matchday`,
        leadMinutes: MATCHDAY_DEFAULT_LEAD_MIN,
      },
    },
  });

  const stages = activitiesByPillar("matchday");
  stages.forEach((a, si) => {
    const slug = a.id;
    const baseY = si * rowGap - ((stages.length - 1) * rowGap) / 2;
    const copyId = `${slug}-copy`;
    const lang = copyLanguage(a);
    nodes.push({
      id: copyId,
      type: "CopyAgent",
      position: { x: col, y: baseY },
      data: {
        label: `${a.name} — copy`,
        config: { language: lang, tone: TONE_BY_INTENT[a.intent], intent: a.intent },
      },
    });
    edges.push({ id: `e-trigger-${slug}`, source: "trigger", target: copyId });

    const renderIds: string[] = [];
    a.templateIds.forEach((tpl, ti) => {
      const ty = `${slug}-tpl${ti}`;
      const ry = `${slug}-render${ti}`;
      const y = baseY + ti * 60;
      nodes.push({
        id: ty,
        type: "HTMLTemplate",
        position: { x: col * 2, y },
        data: { label: tpl, config: { templateId: tpl } },
      });
      nodes.push({
        id: ry,
        type: "PuppeteerRender",
        position: { x: col * 3, y },
        data: { label: "Render PNG", config: { deviceScale: 2 } },
      });
      edges.push({ id: `e-${slug}-copy-${ti}`, source: copyId, target: ty });
      edges.push({ id: `e-${slug}-tpl-${ti}`, source: ty, target: ry });
      renderIds.push(ry);
    });

    // Optional video item for this matchday stage (motion preset).
    const vPresetId = PRESET_BY_ACTIVITY[a.id];
    const vPreset = vPresetId ? getVideoPreset(vPresetId) : undefined;
    if (vPreset) {
      const seedId = appendVideoStage(nodes, edges, {
        sourceId: copyId,
        preset: vPreset,
        prefix: slug,
        baseX: col * 2,
        baseY: baseY + a.templateIds.length * 60 + 60,
      });
      renderIds.push(seedId);
    }

    const offset = MATCHDAY_OFFSET_MIN[a.id] ?? 0;
    const offsetLabel = offset === 0 ? "kickoff" : `kickoff${offset > 0 ? "+" : ""}${offset}m`;

    if (a.approval === "auto") {
      const schedId = `${slug}-sched`;
      nodes.push({
        id: schedId,
        type: "Scheduler",
        position: { x: col * 4, y: baseY },
        data: {
          label: `Schedule @ ${offsetLabel}`,
          config: { mode: "schedule", offsetMin: offset },
        },
      });
      for (const r of renderIds) edges.push({ id: `e-${r}-sched`, source: r, target: schedId });
    } else {
      const gateId = `${slug}-gate`;
      nodes.push({
        id: gateId,
        type: "ApprovalGate",
        position: { x: col * 4, y: baseY },
        data: { label: `Approval — ${APPROVAL_LABEL[a.approval]}` },
      });
      for (const r of renderIds) edges.push({ id: `e-${r}-gate`, source: r, target: gateId });
    }
  });

  return { nodes, edges, fixtureLabel };
}

async function main() {
  console.log("Seeding Cagliari Content Engine database...");

  // Fix the original sample workflow: previous seed used "*Node" type names
  // that don't match the orchestrator's NodeType union, so runs silently no-op'd.
  // Reset it on every seed so existing rows pick up the fix.
  await prisma.workflow.upsert({
    where: { id: "seed-workflow-1" },
    update: {
      name: "Match Day — Sample",
      description:
        "Manual-triggered sample workflow that produces an Instagram square and an X card in EN + IT.",
      trigger: "manual",
      isActive: true,
      nodes: JSON.stringify([
        { id: "n1", type: "TriggerManual", position: { x: 0, y: 0 }, data: { label: "Concept" } },
        { id: "n2", type: "CopyAgent", position: { x: 280, y: 0 }, data: { label: "Copy EN/IT", config: { language: "both", tone: "sports-news" } } },
        { id: "t1", type: "HTMLTemplate", position: { x: 560, y: -80 }, data: { label: "IG Square", config: { templateId: "instagram/square-matchday" } } },
        { id: "r1", type: "PuppeteerRender", position: { x: 840, y: -80 }, data: { label: "Render PNG", config: { width: 1080, deviceScale: 2 } } },
        { id: "t2", type: "HTMLTemplate", position: { x: 560, y: 80 }, data: { label: "X Card", config: { templateId: "x/post-card" } } },
        { id: "r2", type: "PuppeteerRender", position: { x: 840, y: 80 }, data: { label: "Render PNG", config: { width: 1600, height: 900, deviceScale: 2 } } },
      ]),
      edges: JSON.stringify([
        { id: "e1", source: "n1", target: "n2" },
        { id: "e2", source: "n2", target: "t1" },
        { id: "e3", source: "t1", target: "r1" },
        { id: "e4", source: "n2", target: "t2" },
        { id: "e5", source: "t2", target: "r2" },
      ]),
    },
    create: {
      id: "seed-workflow-1",
      name: "Match Day — Sample",
      description:
        "Manual-triggered sample workflow that produces an Instagram square and an X card in EN + IT.",
      trigger: "manual",
      isActive: true,
      nodes: JSON.stringify([]),
      edges: JSON.stringify([]),
    },
  });
  console.log("  Workflow: Match Day — Sample (fixed)");

  // Pre-built content bundles (curated manual presets).
  for (const b of BUNDLES) {
    const { nodes, edges } = buildBundleNodesEdges(b);
    await prisma.workflow.upsert({
      where: { id: b.id },
      update: {
        name: b.name,
        description: b.description,
        trigger: "manual",
        isActive: true,
        nodes: JSON.stringify(nodes),
        edges: JSON.stringify(edges),
      },
      create: {
        id: b.id,
        name: b.name,
        description: b.description,
        trigger: "manual",
        isActive: true,
        nodes: JSON.stringify(nodes),
        edges: JSON.stringify(edges),
      },
    });
    console.log(`  Bundle: ${b.name} (${b.steps.length} outputs)`);
  }

  // Automated activity workflows — one per activity in the content map, except
  // the matchday pillar which is grouped into a single connected sequence.
  let activityCount = 0;
  let scheduledCount = 0;
  for (const a of CONTENT_ACTIVITY_MAP) {
    if (a.pillar === "matchday") continue; // handled by the matchday sequence
    const autom = automationFor(a);
    const { nodes, edges } = buildActivityGraph(a, autom);
    const id = `activity-${a.id}`;
    const data = {
      name: a.name,
      description: activityDescription(a, autom),
      trigger: autom.trigger,
      schedule: autom.schedule,
      isActive: true,
      nodes: JSON.stringify(nodes),
      edges: JSON.stringify(edges),
    };
    await prisma.workflow.upsert({ where: { id }, update: data, create: { id, ...data } });
    activityCount += 1;
    if (autom.schedule) scheduledCount += 1;
  }
  console.log(`  Activity workflows: ${activityCount} (${scheduledCount} cron-scheduled)`);

  // Matchday sequence — connected, keyed off the next fixture's kickoff,
  // resolved at run time by the webhook trigger (no baked timestamps).
  const seq = buildMatchdaySequence();
  const seqData = {
    name: "Matchday Sequence",
    description:
      `Connected matchday chain (announce → preview → countdown → line-up → live → result → ratings → MOTM → quotes → email) keyed off kickoff for ${seq.fixtureLabel}. ` +
      `Auto stages schedule relative to kickoff (resolved at run time) and publish via the schedule worker; result/ratings/MOTM/quotes/email pause for review.`,
    trigger: "webhook",
    schedule: null,
    isActive: true,
    nodes: JSON.stringify(seq.nodes),
    edges: JSON.stringify(seq.edges),
  };
  await prisma.workflow.upsert({
    where: { id: "sequence-matchday" },
    update: seqData,
    create: { id: "sequence-matchday", ...seqData },
  });
  console.log(`  Matchday sequence: ${activitiesByPillar("matchday").length} connected stages`);

  // Templates (registry rows for the admin UI listing)
  const templates = [
    { id: "tpl-ig-square-player",  name: "Instagram Square — Player Feature", platform: "instagram", format: "square", htmlPath: "templates/instagram/square-player.html",  variables: ["HERO_IMAGE_URL", "HEADLINE", "SUBHEADLINE", "HEADLINE_SIZE", "STATS"] },
    { id: "tpl-tiktok-caption",    name: "TikTok — Caption Hook",             platform: "tiktok",    format: "story",  htmlPath: "templates/tiktok/caption-hook.html",       variables: ["HOOK_TEXT", "PLAYER_NAME"] },
    { id: "tpl-fb-wide",           name: "Facebook — Wide Post",              platform: "facebook",  format: "wide",   htmlPath: "templates/facebook/post-wide.html",        variables: ["HEADLINE", "SUBHEADLINE", "HERO_IMAGE_URL"] },
    { id: "tpl-x-card",            name: "X — Post Card",                     platform: "x",         format: "wide",   htmlPath: "templates/x/post-card.html",               variables: ["HEADLINE", "HERO_IMAGE_URL"] },
    { id: "tpl-weibo-square",      name: "Weibo — Square CN",                 platform: "weibo",     format: "square", htmlPath: "templates/weibo/square-cn.html",           variables: ["HEADLINE_CN", "HERO_IMAGE_URL"] },
    { id: "tpl-email-newsletter",  name: "Email — Newsletter",                platform: "email",     format: "email",  htmlPath: "templates/email/newsletter.html",          variables: ["SUBJECT", "PREHEADER", "BODY_HTML"] },
    { id: "tpl-ecom-product",      name: "Ecommerce — Product Drop",          platform: "ecommerce", format: "square", htmlPath: "templates/ecommerce/product-drop.html",    variables: ["PRODUCT_NAME", "PRICE", "HERO_IMAGE_URL"] },
  ];

  for (const t of templates) {
    await prisma.template.upsert({
      where: { id: t.id },
      update: {},
      create: {
        id: t.id,
        name: t.name,
        platform: t.platform,
        format: t.format,
        htmlPath: t.htmlPath,
        variables: JSON.stringify(t.variables),
        language: "both",
        isActive: true,
      },
    });
  }
  console.log(`  Templates: ${templates.length}`);

  // Brand assets
  const assets = [
    { id: "brand-logo-primary", type: "logo",  name: "Cagliari Club Crest", path: "/brand/cagliari-crest.svg", metadata: { format: "svg", primary: true } },
    { id: "brand-color-red",    type: "color", name: "Cagliari Red",        path: "#C8102E", metadata: { role: "primary",   hex: "#C8102E" } },
    { id: "brand-color-navy",   type: "color", name: "Cagliari Navy",       path: "#003087", metadata: { role: "secondary", hex: "#003087" } },
  ];

  for (const a of assets) {
    await prisma.brandAsset.upsert({
      where: { id: a.id },
      update: {},
      create: {
        id: a.id,
        type: a.type,
        name: a.name,
        path: a.path,
        metadata: JSON.stringify(a.metadata),
      },
    });
  }
  console.log(`  Brand assets: ${assets.length}`);

  // Sample social account (upload-post profile mapping). Demonstrates the
  // connections admin without assuming any live credentials.
  const socialAccounts = [
    {
      platform: "instagram",
      displayName: "Cagliari Calcio — Instagram",
      profile: "cagliaricalcio",
      externalId: null as string | null,
    },
    {
      platform: "facebook",
      displayName: "Cagliari Calcio — Facebook",
      profile: "cagliaricalcio",
      externalId: null as string | null,
    },
    {
      platform: "x",
      displayName: "Cagliari Calcio — X",
      profile: "CagliariCalcio",
      externalId: null as string | null,
    },
  ];
  for (const acc of socialAccounts) {
    const existing = await prisma.socialAccount.findFirst({
      where: { platform: acc.platform, profile: acc.profile },
    });
    if (!existing) {
      await prisma.socialAccount.create({
        data: {
          platform: acc.platform,
          displayName: acc.displayName,
          profile: acc.profile,
          externalId: acc.externalId,
          active: true,
        },
      });
    }
  }
  console.log(`  Social accounts: ${socialAccounts.length}`);

  console.log("Done.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
