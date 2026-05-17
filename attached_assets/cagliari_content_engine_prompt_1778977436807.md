# CAGLIARI CALCIO — CONTENT ENGINE PLATFORM
## Master Build Prompt for Replit (Claude Code / Sonnet 4.5)
### Stack: Next.js 14 · TypeScript · Tailwind · SQLite/Prisma · Puppeteer · Higgsfield MCP · Seedance API

---

## ROLE & OBJECTIVE

You are building a professional AI-powered content engine for Cagliari Calcio, an Italian Serie A football club. This is a full-stack Next.js application that functions as an automated content production studio. It ingests a single idea or concept and outputs perfectly formatted, platform-optimised social media content — posts, images, videos, and emails — in both English and Italian, ready to publish.

The platform has two distinct areas:
1. **Admin Studio** — where staff build workflows, manage templates, approve content, and schedule publishing
2. **Content Engine** — the AI orchestration layer that researches, generates, and renders all content formats

This is not a prototype. Build production-quality code with proper error handling, TypeScript types throughout, and a clean, professional UI using the Cagliari brand system (red `#C8102E`, navy `#003087`, white `#FFFFFF`, teal `#1BA3B8`).

---

## TECH STACK — DO NOT DEVIATE

```
Framework:     Next.js 14 (App Router)
Language:      TypeScript (strict mode)
Styling:       Tailwind CSS + shadcn/ui components
Database:      SQLite via Prisma ORM (file: prisma/cagliari-content.db)
AI:            Anthropic Claude API (claude-sonnet-4-5 for agents, claude-haiku-4-5-20251001 for classification)
Image gen:     Higgsfield AI via MCP (already configured in .mcp.json)
Video gen:     Seedance 2.0 via Higgsfield MCP OR direct Seedance API
HTML→PNG:      Puppeteer (headless Chromium, server-side only)
Scheduling:    node-cron for automated content runs
Email:         Nodemailer (SMTP) for email content preview/send
State:         Zustand for client-side workflow canvas state
Canvas:        React Flow for the visual workflow builder
Queue:         Bull + Redis (or in-memory queue for Replit)
```

---

## CORE ARCHITECTURE

### Directory Structure

```
/app
  /admin                    ← Admin area (protected route)
    /dashboard              ← Stats overview
    /workflows              ← Visual workflow canvas builder
    /templates              ← HTML template library manager
    /content                ← Content review & approval queue
    /schedule               ← Publishing calendar
    /brands                 ← Brand/campaign settings
  /api
    /workflows              ← Workflow CRUD + execute
    /content                ← Content generation endpoints
    /render                 ← Puppeteer HTML→PNG renderer
    /publish                ← Social publishing endpoints
    /research               ← Content research agent
    /templates              ← Template CRUD
    /queue                  ← Job queue status
/components
  /canvas                   ← React Flow workflow canvas
  /nodes                    ← Individual workflow node components
  /templates                ← Template preview components
  /content                  ← Content card components
/lib
  /agents                   ← AI agent implementations
    researchAgent.ts        ← Content Research Agent
    copyAgent.ts            ← Copy generation agent
    imagePromptAgent.ts     ← Image prompt engineering agent
    translationAgent.ts     ← EN↔IT translation agent
    orchestrator.ts         ← Master workflow orchestrator
  /render
    puppeteer.ts            ← HTML→PNG renderer
    templates.ts            ← Template loader
  /integrations
    higgsfield.ts           ← Higgsfield MCP client
    seedance.ts             ← Seedance direct API client
    social.ts               ← Social platform publishers
  /db
    prisma.ts               ← Prisma client singleton
/templates                  ← HTML template files
  /instagram
    square-player.html      ← 1080×1080 player feature
    square-matchday.html    ← 1080×1080 match day
    square-stat.html        ← 1080×1080 stat card
    square-quote.html       ← 1080×1080 player quote
    square-promo.html       ← 1080×1080 merch/ecommerce
    story-announce.html     ← 1080×1920 announcement
    story-countdown.html    ← 1080×1920 match countdown
  /tiktok
    caption-hook.html       ← TikTok caption overlay template
  /facebook
    post-wide.html          ← 1200×630 link preview
    event-cover.html        ← 820×312 event cover
  /x
    post-card.html          ← 1600×900 Twitter card
  /weibo
    square-cn.html          ← 1080×1080 Chinese market
  /email
    newsletter.html         ← Full email template
    matchday.html           ← Match day email
  /ecommerce
    product-drop.html       ← Product launch post
    bundle-promo.html       ← Bundle promotion
    flash-sale.html         ← Flash sale (timer-enabled)
/prisma
  schema.prisma
```

---

## DATABASE SCHEMA (Prisma)

```prisma
model Workflow {
  id          String   @id @default(cuid())
  name        String
  description String?
  nodes       Json     // React Flow node definitions
  edges       Json     // React Flow edge definitions
  trigger     String   // manual | scheduled | webhook | research
  schedule    String?  // cron expression if scheduled
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  runs        WorkflowRun[]
}

model WorkflowRun {
  id          String   @id @default(cuid())
  workflowId  String
  workflow    Workflow @relation(fields: [workflowId], references: [id])
  status      String   // pending | running | completed | failed
  input       Json
  output      Json?
  logs        Json     @default("[]")
  startedAt   DateTime @default(now())
  completedAt DateTime?
  contentBatch ContentBatch?
}

model ContentBatch {
  id          String   @id @default(cuid())
  runId       String   @unique
  run         WorkflowRun @relation(fields: [runId], references: [id])
  concept     String   // The source idea/concept
  language    String   @default("both") // en | it | both
  status      String   @default("draft") // draft | review | approved | published
  items       ContentItem[]
  createdAt   DateTime @default(now())
}

model ContentItem {
  id           String   @id @default(cuid())
  batchId      String
  batch        ContentBatch @relation(fields: [batchId], references: [id])
  platform     String   // instagram | tiktok | facebook | x | weibo | email | video
  format       String   // square | story | wide | email | reel
  language     String   // en | it
  templateId   String
  copyText     String   // The final copy/caption
  hashtags     String?
  htmlContent  String   @db.Text // Final rendered HTML
  imagePath    String?  // Path to rendered PNG
  videoPath    String?  // Path to generated video
  videoJobId   String?  // Higgsfield/Seedance job ID
  status       String   @default("generating") // generating | ready | approved | published | failed
  publishedAt  DateTime?
  scheduledFor DateTime?
  metadata     Json     @default("{}")
  createdAt    DateTime @default(now())
}

model Template {
  id          String   @id @default(cuid())
  name        String
  platform    String
  format      String
  language    String   @default("both")
  htmlPath    String   // Path to template file
  thumbnail   String?  // Preview image path
  variables   Json     // List of template variables
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
}

model ContentResearch {
  id          String   @id @default(cuid())
  source      String   // trending | manual | scheduled
  topic       String
  data        Json     // Research findings
  usedAt      DateTime?
  createdAt   DateTime @default(now())
}

model BrandAsset {
  id          String   @id @default(cuid())
  type        String   // logo | player-photo | crest | pattern | color
  name        String
  path        String
  metadata    Json     @default("{}")
  createdAt   DateTime @default(now())
}
```

---

## THE WORKFLOW CANVAS

Build using **React Flow** (`@xyflow/react`). This is the centrepiece of the admin area.

### Node Types to Implement

Each node is a draggable, connectable component on the canvas. Build all of these:

**Trigger Nodes** (entry points — green border)
- `TriggerManualNode` — User clicks "Run" with a concept input
- `TriggerScheduledNode` — Cron expression, runs automatically
- `TriggerResearchNode` — Research agent fires first, feeds concept to next node
- `TriggerWebhookNode` — Receives POST from external source (DAIS, CRM)

**Agent Nodes** (blue border)
- `ResearchAgentNode` — Scrapes trends, news, player stats, generates content ideas
- `CopyAgentNode` — Generates platform-specific copy in EN and/or IT
- `TranslationAgentNode` — Translates EN↔IT with football/club context
- `ImagePromptAgentNode` — Engineers optimal prompts for Higgsfield image gen
- `VideoPromptAgentNode` — Engineers prompts for Seedance 2.0 video gen

**Generation Nodes** (purple border)
- `HTMLTemplateNode` — Selects template, injects variables, renders HTML
- `PuppeteerRenderNode` — Converts HTML → PNG via headless Chromium
- `HiggsfieldImageNode` — Calls Higgsfield MCP to generate AI image
- `SeedanceVideoNode` — Calls Seedance 2.0 API to generate video
- `EmailRenderNode` — Renders email HTML with Mjml or inline styles

**Logic Nodes** (yellow border)
- `LanguageSplitterNode` — Forks workflow into EN branch and IT branch simultaneously
- `PlatformSplitterNode` — Forks into one branch per target platform
- `ConditionalNode` — If/else based on content type or metadata
- `LoopNode` — Iterates over array of concepts or templates

**Output Nodes** (red border)
- `ApprovalGateNode` — Pauses workflow, sends to review queue for human approval
- `SchedulerNode` — Sets publish time for each content item
- `PublishNode` — Posts to connected social platforms via APIs
- `StorageNode` — Saves all generated assets to filesystem
- `NotifyNode` — Sends Slack/email notification when batch is ready

### Canvas UI Requirements
- Dark background (`#0F0F13`) with subtle grid
- Minimap in bottom-right
- Node palette sidebar on the left (drag to add)
- Click any node to open its config panel on the right
- Workflow name + Save button in top bar
- Run button (green) that executes the current workflow
- Live run status overlay showing which node is currently executing
- Connection lines with animated dashes when workflow is running

---

## THE CONTENT AGENTS

### 1. Research Agent (`lib/agents/researchAgent.ts`)

```typescript
// This agent is the content ideation engine
// It runs autonomously or is triggered by a workflow node

async function runResearchAgent(context: ResearchContext): Promise<ResearchResult> {
  // STEP 1: Gather signals
  // - Fetch latest Cagliari match results and upcoming fixtures
  // - Check trending hashtags on Italian football Twitter
  // - Pull recent player stats from public Serie A feeds
  // - Check Cagliari's social media for top-performing posts
  // - Look for upcoming dates: match days, player birthdays, anniversaries
  // - Check ecommerce calendar: product launches, sale events, seasonal moments

  // STEP 2: Score and rank ideas
  // Use Claude Haiku to score each idea on:
  // - Timeliness (0-10): Is this happening now or very soon?
  // - Engagement potential (0-10): Based on past performance patterns
  // - Commercial potential (0-10): Does this naturally support a product or sponsor?
  // - Visual potential (0-10): How easy is it to make a great image/video from this?

  // STEP 3: Return top 3-5 ranked content concepts
  // Each concept includes: topic, angle, suggested platforms, suggested formats,
  // suggested player/entity focus, relevant hashtags, commercial hook if applicable
}
```

### 2. Copy Agent (`lib/agents/copyAgent.ts`)

```typescript
// Generates final copy for every platform and language combination

async function generateCopy(
  concept: string,
  platform: Platform,
  language: 'en' | 'it',
  tone: ContentTone,
  template: Template
): Promise<CopyResult> {
  // System prompt must include:
  // - Cagliari brand voice guidelines
  // - Platform-specific constraints (X: 280 chars, IG caption: 2200 chars max, etc.)
  // - Character and emoji limits per platform
  // - Italian football vocabulary and cultural context
  // - Club-specific terminology (Unipol Domus, Rossoblù, I Quattro Mori, etc.)
  // - Current sponsor mentions where appropriate
  // - Call-to-action style per platform

  // Returns:
  // - headline (for template H1)
  // - subheadline (for template H2)
  // - bodyText (for template body)
  // - caption (for social post)
  // - hashtags (platform-appropriate)
  // - ctaText (button/link copy)
  // - altText (image accessibility)
}
```

### 3. Image Prompt Agent (`lib/agents/imagePromptAgent.ts`)

```typescript
// Engineers optimal prompts for Higgsfield image generation
// This is a specialist agent — prompt engineering for football imagery is nuanced

async function engineerImagePrompt(
  concept: string,
  platform: Platform,
  playerEntity: EntityProfile | null,
  style: ImageStyle
): Promise<HiggsfieldPrompt> {
  // Output must include:
  // model: 'nano_banana_2' for marketing, 'soul_2' for player-focused
  // prompt: detailed, structured prompt with:
  //   - Subject (player, stadium, match action, product)
  //   - Style (dramatic, celebratory, atmospheric, commercial)
  //   - Lighting (golden hour, stadium lights, studio)
  //   - Composition (rule of thirds, centered, dynamic angle)
  //   - Color treatment (Cagliari red/navy, warm tones, cinematic)
  //   - Text space (always specify safe zone for template text overlay)
  // aspect_ratio: platform-correct (1:1, 9:16, 16:9, 4:5)
  // negative_prompt: specify what to exclude
}
```

### 4. Translation Agent (`lib/agents/translationAgent.ts`)

```typescript
// Not just translation — cultural adaptation for Italian football audience
// Uses Claude with a carefully crafted football/club context system prompt

async function adaptContent(
  sourceText: string,
  sourceLang: 'en' | 'it',
  targetLang: 'en' | 'it',
  contentType: string,
  platform: Platform
): Promise<string> {
  // System prompt context:
  // - Native speaker tone, not literal translation
  // - Italian football culture and Sardinian identity awareness
  // - Platform-appropriate formality (X is casual, email is formal)
  // - Preserve hashtag strategy (some hashtags stay in English globally)
  // - Club-specific terms have official Italian versions
  // - Emoji usage differs between EN and IT audiences
}
```

---

## HTML TEMPLATE SYSTEM

This is the core rendering engine. Build it meticulously.

### Template Architecture

Every HTML template is a standalone file with CSS variables for brand injection and Mustache/Handlebars-style `{{variable}}` placeholders.

```html
<!-- EXAMPLE: /templates/instagram/square-player.html -->
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  /* CRITICAL: Puppeteer viewport must be set to EXACT pixel dimensions */
  /* Instagram Square: 1080×1080px */
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: 1080px;
    height: 1080px;
    overflow: hidden;
    font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif;
    background: #000;
    position: relative;
  }
  .hero-image {
    position: absolute;
    inset: 0;
    background-image: url('{{HERO_IMAGE_URL}}');
    background-size: cover;
    background-position: center top;
  }
  .gradient-overlay {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to bottom,
      rgba(0,0,0,0) 30%,
      rgba(0,48,135,0.4) 60%,
      rgba(200,16,46,0.9) 85%,
      rgba(0,0,0,0.95) 100%
    );
  }
  .logo {
    position: absolute;
    top: 32px;
    left: 32px;
    width: 72px;
    height: 72px;
  }
  .sponsor-logo {
    position: absolute;
    top: 32px;
    right: 32px;
    height: 48px;
    opacity: 0.9;
  }
  .content-area {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    padding: 0 40px 40px;
  }
  .player-number {
    font-size: 120px;
    font-weight: 900;
    color: rgba(255,255,255,0.12);
    position: absolute;
    bottom: 30px;
    right: 32px;
    line-height: 1;
    font-style: italic;
  }
  .label {
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: #1BA3B8;
    margin-bottom: 8px;
  }
  .headline {
    font-size: {{HEADLINE_SIZE}}px;  /* injected based on text length */
    font-weight: 800;
    color: #FFFFFF;
    line-height: 1.1;
    margin-bottom: 12px;
    letter-spacing: -0.02em;
  }
  .subheadline {
    font-size: 22px;
    color: rgba(255,255,255,0.8);
    font-weight: 400;
    line-height: 1.4;
    margin-bottom: 20px;
  }
  .stat-row {
    display: flex;
    gap: 24px;
    border-top: 1px solid rgba(255,255,255,0.2);
    padding-top: 16px;
  }
  .stat {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .stat-value {
    font-size: 32px;
    font-weight: 800;
    color: #C8102E;
    line-height: 1;
  }
  .stat-label {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: rgba(255,255,255,0.5);
  }
  .watermark {
    position: absolute;
    bottom: 40px;
    right: 40px;
    font-size: 13px;
    color: rgba(255,255,255,0.4);
    font-weight: 600;
    letter-spacing: 0.08em;
  }
</style>
</head>
<body>
  <div class="hero-image"></div>
  <div class="gradient-overlay"></div>
  <img class="logo" src="{{CLUB_LOGO_URL}}" alt="Cagliari Calcio">
  {{#if SPONSOR_LOGO}}<img class="sponsor-logo" src="{{SPONSOR_LOGO}}" alt="{{SPONSOR_NAME}}">{{/if}}
  <div class="player-number">{{PLAYER_NUMBER}}</div>
  <div class="content-area">
    <div class="label">{{LABEL_TEXT}}</div>
    <div class="headline" style="font-size:{{HEADLINE_SIZE}}px">{{HEADLINE}}</div>
    <div class="subheadline">{{SUBHEADLINE}}</div>
    {{#if SHOW_STATS}}
    <div class="stat-row">
      {{#each STATS}}
      <div class="stat">
        <div class="stat-value">{{this.value}}</div>
        <div class="stat-label">{{this.label}}</div>
      </div>
      {{/each}}
    </div>
    {{/if}}
  </div>
  <div class="watermark">cagliaricalcio.com</div>
</body>
</html>
```

### Required Template Library (build all of these)

**Instagram Square (1080×1080)**
- `square-player.html` — Player feature: hero photo, name, stat row
- `square-matchday.html` — Match announcement: opponent, date, time, venue
- `square-stat.html` — Stat highlight: big number hero, supporting context
- `square-quote.html` — Player quote: portrait background, pull quote overlay
- `square-promo.html` — Merch/ecommerce: product photo, price, CTA button
- `square-milestone.html` — Achievement: celebratory, confetti treatment
- `square-cn.html` — Chinese market: same layouts but CJK font support

**Instagram Story / TikTok (1080×1920)**
- `story-announce.html` — Full-height announcement with countdown timer
- `story-countdown.html` — Match countdown: animated (CSS) timer display
- `story-player.html` — Full-height player portrait
- `story-promo.html` — Full-height product promotion

**Facebook / Open Graph (1200×630)**
- `post-wide.html` — Standard link preview card
- `event-cover.html` — Event announcement

**X / Twitter (1600×900)**
- `post-card.html` — Wide card, bold type, clean

**Email (600px wide, fluid height)**
- `newsletter.html` — Weekly digest template
- `matchday.html` — Pre-match send
- `product-drop.html` — Ecommerce product launch

**Ecommerce / Promotions**
- `product-drop.html` — Square: product hero, price, CTA
- `bundle-promo.html` — Bundle offer: product grid, savings callout
- `flash-sale.html` — Flash sale: countdown timer, urgency treatment
- `seasonal.html` — Season/holiday themed

### Template Variables

Each template must document its variables in a `variables.json` alongside it:

```json
{
  "template": "square-player",
  "variables": [
    { "key": "HERO_IMAGE_URL", "type": "url", "required": true, "description": "Player photo, ideally portrait, centered face" },
    { "key": "HEADLINE", "type": "string", "required": true, "maxLength": 40, "description": "Player name or bold statement" },
    { "key": "HEADLINE_SIZE", "type": "number", "auto": true, "description": "Auto-calculated based on text length: >30 chars = 52px, >20 = 64px, else 80px" },
    { "key": "SUBHEADLINE", "type": "string", "required": false, "maxLength": 80 },
    { "key": "LABEL_TEXT", "type": "string", "required": true, "examples": ["PLAYER SPOTLIGHT", "PROFILO GIOCATORE"] },
    { "key": "PLAYER_NUMBER", "type": "string", "required": false },
    { "key": "STATS", "type": "array", "maxItems": 3, "itemSchema": { "value": "string", "label": "string" } },
    { "key": "SHOW_STATS", "type": "boolean", "default": false },
    { "key": "CLUB_LOGO_URL", "type": "url", "default": "/assets/CAG-01-nobg.png" },
    { "key": "SPONSOR_LOGO", "type": "url", "required": false },
    { "key": "LANGUAGE", "type": "enum", "values": ["en", "it"], "required": true }
  ]
}
```

---

## PUPPETEER RENDERER (`lib/render/puppeteer.ts`)

```typescript
import puppeteer from 'puppeteer';
import Handlebars from 'handlebars';
import fs from 'fs/promises';
import path from 'path';

interface RenderOptions {
  templatePath: string;
  variables: Record<string, any>;
  outputPath: string;
  width: number;
  height: number;
  deviceScaleFactor?: number; // default 2 for retina-quality output
}

export async function renderTemplateToPNG(options: RenderOptions): Promise<string> {
  // CRITICAL REQUIREMENTS:
  // 1. Load template HTML from file
  // 2. Compile with Handlebars (supports {{var}}, {{#if}}, {{#each}})
  // 3. Auto-calculate HEADLINE_SIZE based on text length
  // 4. Inject all variables
  // 5. Launch Puppeteer with EXACT viewport matching template dimensions
  // 6. Wait for all images to load (waitForNetworkIdle)
  // 7. Wait for custom fonts to load (document.fonts.ready)
  // 8. Screenshot at deviceScaleFactor: 2 for @2x output
  // 9. Save PNG to outputPath
  // 10. Return absolute path to rendered file
  // 11. Always close browser, even on error

  // Viewport must be EXACTLY the template size
  // For Instagram 1080×1080: viewport = { width: 1080, height: 1080 }
  // Screenshot will be 2160×2160 at @2x scale — this is correct for Instagram

  // Font loading: embed Google Fonts via @import in template or
  // use local font files at /public/fonts/ for reliability in headless mode
}

export const PLATFORM_DIMENSIONS: Record<string, { width: number; height: number }> = {
  'instagram-square':   { width: 1080, height: 1080 },
  'instagram-portrait': { width: 1080, height: 1350 },
  'instagram-story':    { width: 1080, height: 1920 },
  'tiktok':             { width: 1080, height: 1920 },
  'facebook-post':      { width: 1200, height: 630 },
  'facebook-event':     { width: 820,  height: 312  },
  'x-card':             { width: 1600, height: 900  },
  'weibo-square':       { width: 1080, height: 1080 },
  'youtube-thumbnail':  { width: 1280, height: 720  },
  'email-header':       { width: 600,  height: 300  },
};
```

---

## HIGGSFIELD MCP INTEGRATION (`lib/integrations/higgsfield.ts`)

```typescript
// Connect via Claude Code MCP — Higgsfield is already configured in .mcp.json
// Use the MCP tools directly through Claude API tool_use

// Models to use:
// - nano_banana_2: Top quality 4K, marketing images, text/diagrams
// - soul_2: Portraits, fashion, editorial, player features
// - marketing_studio_image: Commercial/product/ads

// Image generation workflow:
// 1. Image Prompt Agent engineers the prompt
// 2. Call Higgsfield generate_image via MCP
// 3. Poll for completion (job_display)
// 4. Download result URL
// 5. Pass URL to Puppeteer template renderer as HERO_IMAGE_URL
// 6. Or composite it directly into the template

// For each content batch, generate:
// - 1 hero image per platform group (shared across templates)
// - Separate EN and IT versions if text is baked into the image
// - Player portrait for player-focused content (use soul_2)
// - Product shot for ecommerce content (use marketing_studio_image)

export async function generateContentImage(prompt: HiggsfieldPrompt): Promise<string> {
  // Returns URL of generated image
  // Handle rate limits with exponential backoff
  // Log job_id for audit trail in ContentItem.metadata
}
```

---

## SEEDANCE 2.0 VIDEO INTEGRATION (`lib/integrations/seedance.ts`)

```typescript
// Seedance 2.0 via Higgsfield MCP (model: 'seedance_2_0')
// Your $200/mo Seedance membership covers direct API access

// Video content types to generate:
// - Player highlight reel (15-30 sec): action clips + text overlays
// - Match announcement (10-15 sec): stadium atmosphere, opponent reveal
// - Goal celebration (8-10 sec): celebration sequence
// - Product reveal (15-20 sec): merch/ecommerce drop announcement
// - Chinese New Year / seasonal (20-30 sec): themed content

// Video workflow:
// 1. Generate or select hero image as start_image for Seedance
// 2. Construct video prompt with motion direction and style
// 3. Submit to Seedance 2.0 via Higgsfield generate_video tool
// 4. Set duration: 5-8 seconds for Reels/TikTok, up to 10 for YouTube
// 5. Poll for completion (jobs can take 2-5 minutes)
// 6. Store video URL/path in ContentItem.videoPath

export async function generateVideo(params: VideoGenerationParams): Promise<string> {
  // model: 'seedance_2_0'
  // medias: [{ value: heroImageUrl, role: 'start_image' }]
  // prompt: motion-aware prompt (pan, zoom, camera movement)
  // aspect_ratio: '9:16' for Reels/TikTok, '16:9' for YouTube, '1:1' for feed
  // duration: 5-10 seconds
}
```

---

## LANGUAGE HANDLING — EN + IT

This is non-negotiable. Every piece of content must be generated in both languages unless the user explicitly selects one.

### Language Flow

1. **LanguageSplitter Node** forks the workflow into parallel EN and IT branches
2. Copy Agent runs twice — once per language — with language-specific system prompts
3. Template variable injection happens per language
4. Puppeteer renders separate PNGs per language:
   - `post_en_instagram_square.png`
   - `post_it_instagram_square.png`
5. The Content Review UI shows both side by side for approval

### Template Language Support

Templates must handle both languages gracefully:
- Use `lang="{{LANGUAGE}}"` on the `<html>` tag
- Font: Inter works for both, add CJK font for Chinese market
- Text length varies 20-30% between EN and IT — auto-size fonts using the `HEADLINE_SIZE` variable
- Italian uses more formal constructions — leave 15% extra vertical space in templates
- Some elements are language-agnostic: player photos, stats, scores, logos

### Bilingual Weibo/Chinese Market
- Chinese content is a third track, not just a translation
- Generate with simplified Chinese copy via a dedicated ChinaCopyAgent
- Use CJK-compatible fonts in templates (`Noto Sans SC`)
- Different hashtag strategy (Weibo topics vs Twitter hashtags)

---

## CONTENT ORCHESTRATOR (`lib/agents/orchestrator.ts`)

This is the master conductor that executes a workflow run. It reads the workflow node graph, resolves execution order (topological sort), and runs each node in sequence or parallel as the graph dictates.

```typescript
export async function executeWorkflow(
  workflow: Workflow,
  input: WorkflowInput
): Promise<WorkflowRun> {
  // 1. Create WorkflowRun record, status: 'running'
  // 2. Parse nodes and edges into execution graph
  // 3. Topological sort to find execution order
  // 4. For each node in order:
  //    a. Emit progress event (SSE to frontend)
  //    b. Execute node handler with accumulated context
  //    c. Store node output in run context
  //    d. Handle errors (retry logic, fail gracefully)
  // 5. On completion: create ContentBatch with all generated items
  // 6. Send to ApprovalGate or auto-publish based on workflow config
  // 7. Update WorkflowRun status, completedAt, output
  // 8. Return completed run

  // PARALLEL EXECUTION:
  // When LanguageSplitter or PlatformSplitter nodes are encountered,
  // fan out to Promise.all() for parallel generation
  // This means a single concept generates ALL platform formats simultaneously
  // Track independent progress for each branch
}
```

### Node Execution Handlers

Each node type has a handler function:

```typescript
const nodeHandlers: Record<NodeType, NodeHandler> = {
  TriggerManual:     handleManualTrigger,
  TriggerScheduled:  handleScheduledTrigger,
  TriggerResearch:   handleResearchTrigger,
  ResearchAgent:     handleResearchAgent,
  CopyAgent:         handleCopyAgent,
  TranslationAgent:  handleTranslationAgent,
  ImagePromptAgent:  handleImagePromptAgent,
  VideoPromptAgent:  handleVideoPromptAgent,
  HTMLTemplate:      handleHTMLTemplate,
  PuppeteerRender:   handlePuppeteerRender,
  HiggsfieldImage:   handleHiggsfieldImage,
  SeedanceVideo:     handleSeedanceVideo,
  LanguageSplitter:  handleLanguageSplitter,
  PlatformSplitter:  handlePlatformSplitter,
  ApprovalGate:      handleApprovalGate,
  Scheduler:         handleScheduler,
  Storage:           handleStorage,
};
```

---

## ADMIN UI — KEY SCREENS

### 1. Dashboard (`/admin/dashboard`)
- Active workflow count
- Content items generated this week
- Pending approval count (badge on nav)
- Recent batch cards with thumbnail preview grid
- Quick "New Content Run" button → opens concept input modal

### 2. Workflow Canvas (`/admin/workflows`)
- Full-screen React Flow canvas with dark theme
- Left sidebar: node palette grouped by category
- Top bar: workflow name input, Save, Run, Duplicate, Delete
- Right panel: selected node configuration
- Bottom: execution log when running (SSE-powered live updates)
- "New Workflow" button → blank canvas with a TriggerManual node pre-placed

### 3. Content Review (`/admin/content`)
- Grid of ContentBatch cards, newest first
- Filter by: platform, language, status, date
- Click batch → opens batch detail page
- Batch detail: shows all ContentItems in a masonry grid
- Each item: PNG preview, copy text, hashtags, EN/IT toggle, Approve/Reject/Edit buttons
- Bulk approve button for fast approval workflows
- Download button (downloads ZIP of all approved PNGs)

### 4. Template Library (`/admin/templates`)
- Grid of template cards with live preview thumbnails
- Filter by platform and format
- Click → opens template editor (HTML editor with live preview)
- Template variables panel showing all `{{variables}}`
- Test render button (fires Puppeteer with dummy data, shows result)

### 5. Schedule Calendar (`/admin/schedule`)
- Month/week calendar view (react-big-calendar or similar)
- Each scheduled content item shows as a coloured dot on its publish date
- Click → opens item detail sidebar with approve/reschedule options
- Platform filter chips at top

---

## CONTENT TYPES TO SUPPORT

Build the workflow logic to handle all of these:

### Match Content
- Pre-match announcement (3 days before, 1 day before, day of)
- Starting lineup reveal (2 hours before kick-off)
- Live match updates (goal, half-time, full-time)
- Post-match report (result, man of match, top stats)
- Match highlights (video format)

### Player Content
- Player spotlight / feature
- Goal celebration post
- Player quote / interview excerpt
- Milestone achievement (caps, goals, appearances)
- New signing announcement
- Contract renewal

### Club Content
- Training ground behind-the-scenes
- Stadium atmosphere
- Fan engagement (polls, questions)
- Club news / announcement
- Historical content (club archive, anniversary)
- Sardinia / cultural identity content

### Commercial / Ecommerce
- New kit / product launch
- Limited edition merch drop
- Player capsule collection (Mina, Kılıçsoy, Belotti)
- Bundle promotion
- Flash sale
- Matchday merchandise reminder
- Fan token promotion
- Chinese market campaigns (Singles Day, CNY, Golden Week)
- Sponsor integration posts

### Sponsored Content
- Series episode announcement
- Sponsored match-day takeover
- Brand partnership content
- Goal celebration sponsor tag

---

## ENVIRONMENT VARIABLES

```env
# Anthropic
ANTHROPIC_API_KEY=

# Higgsfield (via MCP — configured in .mcp.json)
HIGGSFIELD_API_KEY=

# Seedance (direct API)
SEEDANCE_API_KEY=
SEEDANCE_BASE_URL=https://api.seedance.ai/v1

# Database
DATABASE_URL=file:./prisma/cagliari-content.db

# Storage
CONTENT_OUTPUT_DIR=./public/generated
TEMPLATE_DIR=./templates

# Optional: Social publishing
INSTAGRAM_ACCESS_TOKEN=
FACEBOOK_ACCESS_TOKEN=
TWITTER_API_KEY=
TWITTER_API_SECRET=
WEIBO_ACCESS_TOKEN=

# App
NEXTAUTH_SECRET=
ADMIN_PASSWORD=
NODE_ENV=production
```

---

## BUILD SEQUENCE — DO THIS IN ORDER

1. **Database first**: Set up Prisma schema, run migrations, seed with initial data
2. **Template system**: Build 5 core HTML templates (player square, matchday square, story, wide, email), write Puppeteer renderer, test render all 5
3. **Agents**: Build CopyAgent and TranslationAgent first (no external dependencies beyond Claude API)
4. **Canvas**: Build React Flow canvas with all node types as visual components (no logic yet, just UI)
5. **Orchestrator**: Connect canvas to execution engine, start with manual trigger → copy → template → render pipeline
6. **Higgsfield**: Add image generation node, test full pipeline: concept → image → template → PNG
7. **Seedance**: Add video generation node
8. **Research agent**: Build last — it's standalone and can be tested independently
9. **Admin UI**: Build review/approval screens using the data you're already generating
10. **Polish**: Language switcher, approval workflow, scheduling, social publishing stubs

---

## QUALITY REQUIREMENTS

- All TypeScript — no `any` types except at API boundaries, use `unknown` then validate
- Every API route has error handling and returns consistent `{ success, data, error }` shape
- Puppeteer renders must be pixel-perfect — test each template at its target resolution
- Content generation must be idempotent — re-running same workflow with same input should not duplicate content
- SSE progress events must fire for every node execution so the canvas shows live status
- Mobile-responsive admin UI (content review must work on iPad — the approval use case)
- All generated files stored at deterministic paths: `/public/generated/{batchId}/{platform}/{language}/{templateId}.png`
- Log every AI call with model, tokens, duration, cost estimate in `ContentItem.metadata`

---

## THE NORTH STAR

When complete, a Cagliari staff member should be able to:

1. Open the admin dashboard
2. Click "New Content Run"
3. Type: *"Yerry Mina scored a header in the 94th minute to beat Roma 1-0"*
4. Select platforms: Instagram, TikTok, Facebook, X, Weibo
5. Select languages: English + Italian
6. Click Run
7. Watch the workflow canvas execute in real time
8. Within 8-10 minutes receive: 16 platform-specific PNG images (8 EN, 8 IT), 2 short videos (Reels/TikTok), 5 sets of optimised captions and hashtags per platform, 1 email template
9. Review the batch in the content review screen
10. Approve and schedule in 60 seconds
11. Done — one goal, 25 pieces of content, both languages, all platforms

**That is the product. Build it.**
