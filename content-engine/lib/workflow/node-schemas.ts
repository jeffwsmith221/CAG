import type { NodeSchema } from "./types";
import { PLATFORM_OPTIONS } from "@/lib/integrations/platforms";

const platformOptions = PLATFORM_OPTIONS;

const languageOptions = [
  { value: "en", label: "English" },
  { value: "it", label: "Italian" },
  { value: "both", label: "Both" },
];

export const NODE_SCHEMAS: NodeSchema[] = [
  // ─── Triggers ───────────────────────────────────────────────────────────
  {
    type: "TriggerManual",
    category: "trigger",
    label: "Manual Trigger",
    description: "Run on demand with a concept input.",
    inputs: 0,
    outputs: 1,
    defaults: { concept: "" },
    fields: [
      {
        key: "concept",
        label: "Default Concept",
        type: "textarea",
        placeholder: "e.g. Match day vs Juventus — hero player Lapadula",
      },
    ],
  },
  {
    type: "TriggerScheduled",
    category: "trigger",
    label: "Scheduled Trigger",
    description: "Run on a cron schedule.",
    inputs: 0,
    outputs: 1,
    defaults: { cron: "0 9 * * *", timezone: "Europe/Rome" },
    fields: [
      { key: "cron", label: "Cron Expression", type: "text", required: true, placeholder: "0 9 * * *" },
      { key: "timezone", label: "Timezone", type: "text", placeholder: "Europe/Rome" },
    ],
  },
  {
    type: "TriggerResearch",
    category: "trigger",
    label: "Research Trigger",
    description: "Research agent fires first, feeds concept downstream.",
    inputs: 0,
    outputs: 1,
    defaults: { topic: "", sources: "trending" },
    fields: [
      { key: "topic", label: "Topic", type: "text", placeholder: "Cagliari Calcio trending news" },
      {
        key: "sources",
        label: "Source",
        type: "select",
        options: [
          { value: "trending", label: "Trending" },
          { value: "news", label: "News" },
          { value: "stats", label: "Player Stats" },
        ],
      },
    ],
  },
  {
    type: "TriggerWebhook",
    category: "trigger",
    label: "Webhook Trigger",
    description: "Receives POST from an external source (DAIS, CRM).",
    inputs: 0,
    outputs: 1,
    defaults: { path: "/webhook/incoming", secret: "" },
    fields: [
      { key: "path", label: "Webhook Path", type: "text", required: true, placeholder: "/webhook/incoming" },
      { key: "secret", label: "Shared Secret", type: "text", placeholder: "optional" },
    ],
  },

  // ─── Agents ─────────────────────────────────────────────────────────────
  {
    type: "ResearchAgent",
    category: "agent",
    label: "Research Agent",
    description: "Scrapes trends, news, stats; outputs content ideas.",
    inputs: 1,
    outputs: 1,
    defaults: { depth: "standard", maxIdeas: 5 },
    fields: [
      {
        key: "depth",
        label: "Research Depth",
        type: "select",
        options: [
          { value: "quick", label: "Quick" },
          { value: "standard", label: "Standard" },
          { value: "deep", label: "Deep" },
        ],
      },
      { key: "maxIdeas", label: "Max Ideas", type: "number" },
    ],
  },
  {
    type: "CopyAgent",
    category: "agent",
    label: "Copy Agent",
    description: "Generates platform-specific copy in EN and/or IT.",
    inputs: 1,
    outputs: 1,
    defaults: { tone: "match-day", language: "both", platform: "instagram" },
    fields: [
      { key: "platform", label: "Platform", type: "select", required: true, options: platformOptions },
      { key: "language", label: "Language", type: "select", required: true, options: languageOptions },
      {
        key: "tone",
        label: "Tone",
        type: "select",
        options: [
          { value: "match-day", label: "Match Day" },
          { value: "informative", label: "Informative" },
          { value: "celebratory", label: "Celebratory" },
          { value: "playful", label: "Playful" },
        ],
      },
    ],
  },
  {
    type: "TranslationAgent",
    category: "agent",
    label: "Translation Agent",
    description: "Translates EN↔IT with football/club context.",
    inputs: 1,
    outputs: 1,
    defaults: { from: "en", to: "it" },
    fields: [
      { key: "from", label: "From", type: "select", required: true, options: [
        { value: "en", label: "English" },
        { value: "it", label: "Italian" },
      ] },
      { key: "to", label: "To", type: "select", required: true, options: [
        { value: "en", label: "English" },
        { value: "it", label: "Italian" },
      ] },
    ],
  },
  {
    type: "ImagePromptAgent",
    category: "agent",
    label: "Image Prompt Agent",
    description: "Engineers prompts for Higgsfield image generation.",
    inputs: 1,
    outputs: 1,
    defaults: { style: "editorial", aspectRatio: "1:1", intent: "" },
    fields: [
      {
        key: "style",
        label: "Style",
        type: "select",
        options: [
          { value: "editorial", label: "Editorial" },
          { value: "cinematic", label: "Cinematic" },
          { value: "graphic", label: "Graphic" },
          { value: "photoreal", label: "Photoreal" },
          { value: "commercial", label: "Commercial" },
        ],
      },
      {
        key: "aspectRatio",
        label: "Aspect Ratio",
        type: "select",
        options: [
          { value: "1:1", label: "1:1 (Square)" },
          { value: "9:16", label: "9:16 (Story)" },
          { value: "16:9", label: "16:9 (Wide)" },
          { value: "4:5", label: "4:5 (Portrait)" },
        ],
      },
      {
        key: "intent",
        label: "Intent (auto-selects model)",
        type: "select",
        help: "Leave blank to infer from style + upstream player entity",
        options: [
          { value: "", label: "Auto" },
          { value: "player", label: "Player (soul_2)" },
          { value: "marketing", label: "Marketing (nano_banana_2)" },
          { value: "commercial", label: "Commercial (marketing_studio_image)" },
          { value: "matchday", label: "Matchday (nano_banana_2)" },
        ],
      },
    ],
  },
  {
    type: "VideoPromptAgent",
    category: "agent",
    label: "Video Prompt Agent",
    description: "Engineers prompts for Seedance 2.0 video gen.",
    inputs: 1,
    outputs: 1,
    defaults: { presetId: "", cta: "", duration: 7, motion: "", style: "", cameraMove: "", aspectRatio: "", intent: "" },
    fields: [
      {
        key: "presetId",
        label: "Motion Preset",
        type: "text",
        help: "Named preset from the video template library (e.g. matchday-hype, signing-reveal). Seeds style/motion/camera/duration/intent; fields below override.",
        placeholder: "matchday-hype",
      },
      { key: "cta", label: "On-screen Copy / CTA", type: "text", placeholder: "MATCHDAY · {opponent} · {kickoff}" },
      { key: "duration", label: "Duration (sec, 5–10)", type: "number" },
      {
        key: "motion",
        label: "Motion Intensity",
        type: "select",
        options: [
          { value: "", label: "Auto (from style)" },
          { value: "subtle", label: "Subtle" },
          { value: "medium", label: "Medium" },
          { value: "high", label: "High" },
        ],
      },
      {
        key: "style",
        label: "Style",
        type: "select",
        options: [
          { value: "", label: "Auto" },
          { value: "cinematic", label: "Cinematic" },
          { value: "kinetic", label: "Kinetic" },
          { value: "documentary", label: "Documentary" },
        ],
      },
      {
        key: "aspectRatio",
        label: "Aspect Ratio",
        type: "select",
        options: [
          { value: "", label: "Auto (from platform)" },
          { value: "9:16", label: "9:16 (Reels/TikTok)" },
          { value: "16:9", label: "16:9 (YouTube)" },
          { value: "1:1", label: "1:1 (Feed)" },
        ],
      },
      {
        key: "cameraMove",
        label: "Camera Move",
        type: "select",
        options: [
          { value: "", label: "Auto" },
          { value: "static", label: "Static" },
          { value: "slow_push_in", label: "Slow Push-In" },
          { value: "slow_pull_back", label: "Slow Pull-Back" },
          { value: "pan_left", label: "Pan Left" },
          { value: "pan_right", label: "Pan Right" },
          { value: "whip_pan", label: "Whip Pan" },
          { value: "orbit", label: "Orbit" },
          { value: "tilt_up", label: "Tilt Up" },
          { value: "handheld", label: "Handheld" },
        ],
      },
      {
        key: "intent",
        label: "Intent",
        type: "select",
        options: [
          { value: "", label: "Auto" },
          { value: "player", label: "Player feature" },
          { value: "marketing", label: "Marketing" },
          { value: "commercial", label: "Commercial / product" },
          { value: "matchday", label: "Matchday" },
          { value: "celebration", label: "Celebration" },
        ],
      },
    ],
  },

  // ─── Generation ─────────────────────────────────────────────────────────
  {
    type: "HTMLTemplate",
    category: "generation",
    label: "HTML Template",
    description: "Select template, inject variables, render HTML.",
    inputs: 1,
    outputs: 1,
    defaults: { templateId: "", variables: "" },
    fields: [
      { key: "templateId", label: "Template ID", type: "text", required: true, placeholder: "tpl-ig-square-player" },
      { key: "variables", label: "Variable Overrides (JSON)", type: "textarea", placeholder: "{\"HEADLINE\":\"...\"}" },
    ],
  },
  {
    type: "PuppeteerRender",
    category: "generation",
    label: "Puppeteer Render",
    description: "Convert HTML → PNG via headless Chromium.",
    inputs: 1,
    outputs: 1,
    defaults: { width: 1080, height: 1080, deviceScale: 2 },
    fields: [
      { key: "width", label: "Width (px)", type: "number", required: true },
      { key: "height", label: "Height (px)", type: "number", required: true },
      { key: "deviceScale", label: "Device Scale", type: "number" },
    ],
  },
  {
    type: "HiggsfieldImage",
    category: "generation",
    label: "Higgsfield Image",
    description: "Generate AI image via Higgsfield MCP.",
    inputs: 1,
    outputs: 1,
    defaults: { model: "", aspectRatio: "", style: "" },
    fields: [
      {
        key: "model",
        label: "Model (override)",
        type: "select",
        help: "Leave blank to use the model chosen by the upstream Image Prompt Agent",
        options: [
          { value: "", label: "Auto (from prompt agent)" },
          { value: "nano_banana_2", label: "nano_banana_2 — marketing 4K" },
          { value: "soul_2", label: "soul_2 — portraits / players" },
          { value: "marketing_studio_image", label: "marketing_studio_image — commercial" },
        ],
      },
      {
        key: "aspectRatio",
        label: "Aspect Ratio (override)",
        type: "select",
        options: [
          { value: "", label: "Auto (from prompt agent)" },
          { value: "1:1", label: "1:1 (Square)" },
          { value: "9:16", label: "9:16 (Story)" },
          { value: "16:9", label: "16:9 (Wide)" },
          { value: "4:5", label: "4:5 (Portrait)" },
        ],
      },
      {
        key: "style",
        label: "Style (override)",
        type: "select",
        options: [
          { value: "", label: "Auto (from prompt agent)" },
          { value: "editorial", label: "Editorial" },
          { value: "cinematic", label: "Cinematic" },
          { value: "graphic", label: "Graphic" },
          { value: "photoreal", label: "Photoreal" },
          { value: "commercial", label: "Commercial" },
        ],
      },
    ],
  },
  {
    type: "SeedanceVideo",
    category: "generation",
    label: "Seedance Video",
    description: "Generate video via Seedance 2.0 API.",
    inputs: 1,
    outputs: 1,
    defaults: { presetId: "", duration: 0, aspectRatio: "", style: "", motion: "", cameraMove: "" },
    fields: [
      {
        key: "presetId",
        label: "Motion Preset (standalone)",
        type: "text",
        help: "Only used when no upstream Video Prompt Agent is wired. Leave blank when one is.",
        placeholder: "matchday-hype",
      },
      {
        key: "duration",
        label: "Duration (sec, override)",
        type: "number",
        help: "Leave 0 to use the duration chosen by the upstream Video Prompt Agent",
      },
      {
        key: "aspectRatio",
        label: "Aspect Ratio (override)",
        type: "select",
        options: [
          { value: "", label: "Auto (from prompt agent)" },
          { value: "9:16", label: "9:16 (Reels/TikTok)" },
          { value: "16:9", label: "16:9 (YouTube)" },
          { value: "1:1", label: "1:1 (Feed)" },
        ],
      },
      {
        key: "style",
        label: "Style (override)",
        type: "select",
        options: [
          { value: "", label: "Auto (from prompt agent)" },
          { value: "cinematic", label: "Cinematic" },
          { value: "kinetic", label: "Kinetic" },
          { value: "documentary", label: "Documentary" },
        ],
      },
      {
        key: "motion",
        label: "Motion (override)",
        type: "select",
        options: [
          { value: "", label: "Auto" },
          { value: "subtle", label: "Subtle" },
          { value: "medium", label: "Medium" },
          { value: "high", label: "High" },
        ],
      },
      {
        key: "cameraMove",
        label: "Camera Move (override)",
        type: "select",
        options: [
          { value: "", label: "Auto" },
          { value: "static", label: "Static" },
          { value: "slow_push_in", label: "Slow Push-In" },
          { value: "slow_pull_back", label: "Slow Pull-Back" },
          { value: "pan_left", label: "Pan Left" },
          { value: "pan_right", label: "Pan Right" },
          { value: "whip_pan", label: "Whip Pan" },
          { value: "orbit", label: "Orbit" },
          { value: "tilt_up", label: "Tilt Up" },
          { value: "handheld", label: "Handheld" },
        ],
      },
    ],
  },
  {
    type: "EmailRender",
    category: "generation",
    label: "Email Render",
    description: "Render email HTML (MJML or inline).",
    inputs: 1,
    outputs: 1,
    defaults: { format: "mjml", subject: "" },
    fields: [
      {
        key: "format",
        label: "Format",
        type: "select",
        options: [
          { value: "mjml", label: "MJML" },
          { value: "inline", label: "Inline HTML" },
        ],
      },
      { key: "subject", label: "Subject", type: "text", required: true },
    ],
  },

  // ─── Logic ──────────────────────────────────────────────────────────────
  {
    type: "LanguageSplitter",
    category: "logic",
    label: "Language Splitter",
    description: "Fork into EN and IT branches.",
    inputs: 1,
    outputs: 2,
    defaults: { languages: ["en", "it"] },
    fields: [
      {
        key: "languages",
        label: "Languages",
        type: "multiselect",
        options: [
          { value: "en", label: "English" },
          { value: "it", label: "Italian" },
        ],
      },
    ],
  },
  {
    type: "PlatformSplitter",
    category: "logic",
    label: "Platform Splitter",
    description: "Fork into one branch per target platform.",
    inputs: 1,
    outputs: 3,
    defaults: { platforms: ["instagram", "tiktok", "x"] },
    fields: [
      {
        key: "platforms",
        label: "Platforms",
        type: "multiselect",
        required: true,
        options: platformOptions,
      },
    ],
  },
  {
    type: "Conditional",
    category: "logic",
    label: "Conditional",
    description: "If/else on content type or metadata.",
    inputs: 1,
    outputs: 2,
    defaults: { field: "platform", op: "equals", value: "instagram" },
    fields: [
      { key: "field", label: "Field", type: "text", required: true, placeholder: "platform" },
      {
        key: "op",
        label: "Operator",
        type: "select",
        options: [
          { value: "equals", label: "equals" },
          { value: "notEquals", label: "not equals" },
          { value: "contains", label: "contains" },
        ],
      },
      { key: "value", label: "Value", type: "text", required: true },
    ],
  },
  {
    type: "Loop",
    category: "logic",
    label: "Loop",
    description: "Iterate over an array (concepts or templates).",
    inputs: 1,
    outputs: 1,
    defaults: { over: "concepts", parallel: false },
    fields: [
      { key: "over", label: "Iterate Over", type: "text", required: true, placeholder: "concepts" },
      { key: "parallel", label: "Run in Parallel", type: "checkbox" },
    ],
  },

  // ─── Output ─────────────────────────────────────────────────────────────
  {
    type: "ApprovalGate",
    category: "output",
    label: "Approval Gate",
    description: "Pause workflow, send to review queue.",
    inputs: 1,
    outputs: 1,
    defaults: { reviewers: "", autoApproveAfterHours: 0 },
    fields: [
      { key: "reviewers", label: "Reviewers (comma-separated)", type: "text", placeholder: "marketing@cagliari" },
      { key: "autoApproveAfterHours", label: "Auto-approve after (hrs)", type: "number" },
    ],
  },
  {
    type: "Scheduler",
    category: "output",
    label: "Scheduler",
    description: "Set publish time for each content item.",
    inputs: 1,
    outputs: 1,
    defaults: { mode: "immediate", at: "" },
    fields: [
      {
        key: "mode",
        label: "Mode",
        type: "select",
        options: [
          { value: "immediate", label: "Immediate" },
          { value: "schedule", label: "Schedule" },
          { value: "drip", label: "Drip" },
        ],
      },
      { key: "at", label: "Publish At (ISO)", type: "text", placeholder: "2026-05-18T09:00:00Z" },
    ],
  },
  {
    type: "Publish",
    category: "output",
    label: "Publish",
    description: "Post to connected social platforms.",
    inputs: 1,
    outputs: 1,
    defaults: { platforms: ["instagram"] },
    fields: [
      {
        key: "platforms",
        label: "Platforms",
        type: "multiselect",
        required: true,
        options: platformOptions,
      },
    ],
  },
  {
    type: "SocialPlan",
    category: "output",
    label: "Social Marketing Agent",
    description: "Propose a multi-platform publishing plan for human approval.",
    inputs: 1,
    outputs: 1,
    defaults: { objective: "", horizonDays: 7, maxPosts: 7, platforms: [] },
    fields: [
      { key: "objective", label: "Objective", type: "text", placeholder: "e.g. match-day hype, jersey drop" },
      { key: "horizonDays", label: "Horizon (days)", type: "number" },
      { key: "maxPosts", label: "Max Posts", type: "number" },
      {
        key: "platforms",
        label: "Platforms (optional)",
        type: "multiselect",
        options: platformOptions,
      },
    ],
  },
  {
    type: "Storage",
    category: "output",
    label: "Storage",
    description: "Save generated assets to filesystem.",
    inputs: 1,
    outputs: 1,
    defaults: { dir: "content-output" },
    fields: [
      { key: "dir", label: "Output Directory", type: "text", required: true, placeholder: "content-output" },
    ],
  },
  {
    type: "Notify",
    category: "output",
    label: "Notify",
    description: "Send Slack/email when batch is ready.",
    inputs: 1,
    outputs: 0,
    defaults: { channel: "slack", target: "" },
    fields: [
      {
        key: "channel",
        label: "Channel",
        type: "select",
        options: [
          { value: "slack", label: "Slack" },
          { value: "email", label: "Email" },
        ],
      },
      { key: "target", label: "Target (channel or email)", type: "text", required: true },
    ],
  },
];

export const NODE_SCHEMA_MAP: Record<string, NodeSchema> = Object.fromEntries(
  NODE_SCHEMAS.map((s) => [s.type, s]),
);

export function getNodeSchema(type: string): NodeSchema | undefined {
  return NODE_SCHEMA_MAP[type];
}

export function createNodeData(type: string): { label: string; config: Record<string, unknown> } {
  const schema = NODE_SCHEMA_MAP[type];
  return {
    label: schema?.label ?? type,
    config: { ...(schema?.defaults ?? {}) },
  };
}
