# Cagliari Content Engine

Standalone Next.js 14 (App Router) application that produces AI-generated,
platform-optimised social and email content for Cagliari Calcio. The engine
researches a concept, drafts captions, renders 1080×1080 / 1080×1920 / email
/ event-cover assets with Puppeteer + Handlebars, optionally generates short
hero clips via Higgsfield + Seedance, and schedules everything through an
admin calendar that ticks once a minute and dispatches to stubbed social
APIs (Instagram, Facebook, X, Weibo, email).

## Stack

- Next.js 14 (App Router) + TypeScript (strict)
- Tailwind CSS with Cagliari brand tokens (red `#C8102E`, navy `#0A1B3D`,
  white `#FFFFFF`, teal `#1BA3B8`)
- Prisma ORM + SQLite (`prisma/cagliari-content.db`)
- Puppeteer 1080×1080/1920 PNG rendering with auto-resized headlines
- React Flow workflow canvas (`/admin/workflows/:id/edit`)
- Dev server runs on port **5000** (`npm run dev`)

## Getting started

```bash
cd content-engine
npm install
cp .env.example .env          # fill in keys you want active; everything has a no-op stub
npm run db:migrate
npm run db:seed
npm run dev                   # http://localhost:5000
```

Default admin login (overridable via `ADMIN_PASSWORD` env var): visit
`/admin/login`. With no `ADMIN_PASSWORD` set, any value works — the auth is
deliberately a thin stub.

## Scripts

| Script          | What it does                                                       |
| --------------- | ------------------------------------------------------------------ |
| `dev`           | Start Next.js dev server on port 5000                              |
| `build`         | Production build                                                   |
| `start`         | Run the production build on port 5000                              |
| `lint`          | `next lint`                                                        |
| `db:migrate`    | `prisma migrate dev` against the SQLite database                   |
| `db:seed`       | Insert sample workflow, 21 templates, brand assets                 |
| `db:studio`     | Open Prisma Studio for the local database                          |
| `render:smoke`  | Render every template against `SAMPLE_VARIABLES` to a fresh batch  |
| `tsx scripts/qa-end-to-end.ts` | Canonical Yerry Mina 94th-minute QA scenario        |

## Operations guide

### Admin surfaces

- `/admin/dashboard` — counts of recent runs, items pending approval.
- `/admin/workflows` — list + React Flow canvas for editing graphs.
- `/admin/content` — review queue. Approve / unschedule / publish items.
- `/admin/content/:batchId` — drill into a single batch.
- `/admin/templates` — gallery with live test-render against samples.
- `/admin/schedule` — month-grid calendar (custom, no `react-big-calendar`
  dep). Filter chips per platform, click a day to open a drawer of items,
  click a dot to open the item drawer (reschedule, unschedule, approve,
  publish-now).
- Top-bar EN/IT language switcher persists in the `ce_locale` cookie.

### Pipeline overview

1. **Trigger** (`TriggerManual`, `TriggerScheduled` via `node-cron`,
   `TriggerResearch`, `TriggerWebhook`) seeds a `RunInput`.
2. **Research / Copy agents** call Anthropic (gated on `ANTHROPIC_API_KEY`,
   otherwise return deterministic stubs).
3. **PlatformSplitter / LanguageSplitter** fan branches out per platform &
   language.
4. **PuppeteerRender** rasterises HTML templates from `templates/<folder>/`
   into `public/generated/<batchId>/<folder>/<lang>/<file>.png`.
5. **HiggsfieldImage → VideoPromptAgent → SeedanceVideo** optionally produce
   `.mp4` hero clips (stubbed if the matching API keys are absent).
6. **Scheduler** sets `meta.schedule = { mode, at, publishAt }`. The `at`
   field accepts an ISO timestamp **or** a relative offset like `+30m`,
   `+2h`, `+1d`.
7. **Publish** dispatches each branch to the platform-specific stub in
   `lib/integrations/social.ts`. If Scheduler upstream picked a future
   `publishAt`, Publish defers and lets the in-memory worker pick it up.
8. **persistBatch** writes `ContentItem` rows with `scheduledFor`,
   `publishedAt`, and `metadata.publish.<platform>` populated.

### Schedule worker

`lib/scheduleWorker.ts` is a single-process, in-memory worker bootstrapped
from `instrumentation.ts`. It ticks every 60 seconds, selects
`approved | ready` items whose `scheduledFor <= now()`, and dispatches each
through `getPublisher(platform)`. Successful publishes flip the item to
`published`, set `publishedAt`, and record the publisher's `PublishResult`
into `metadata.publish.<platform>`.

Set `DISABLE_CRON=1` to disable **both** cron and the schedule worker (used
during `next build` and tests).

### Social integrations

`lib/integrations/social.ts` exports `publishToInstagram`,
`publishToFacebook`, `publishToX`, `publishToWeibo`, `publishToEmail`, and a
`getPublisher(platform)` resolver (TikTok folds onto Instagram). Each is
gated on a per-platform token env var:

| Platform   | Env var                  |
| ---------- | ------------------------ |
| Instagram  | `INSTAGRAM_ACCESS_TOKEN` |
| Facebook   | `FACEBOOK_ACCESS_TOKEN`  |
| X          | `TWITTER_API_KEY`        |
| Weibo      | `WEIBO_ACCESS_TOKEN`     |
| Email      | `EMAIL_PROVIDER_API_KEY` |

Without the token, the publisher records a clearly-marked `stub: true`
post id + timestamp so the rest of the system (admin UI, schedule worker,
metadata) works end-to-end. Wiring a real client means replacing the body
of the corresponding `publish*` function while keeping its return shape.

### Templates

21 templates ship out of the box, registered in
`lib/render/puppeteer.ts:TEMPLATE_REGISTRY`:

- **Instagram square (1080×1080)**: `square-player`, `square-matchday`,
  `square-stat`, `square-quote`, `square-promo`, `square-milestone`,
  `square-cn` (CJK)
- **Instagram story (1080×1920)**: `story-announce`, `story-countdown`,
  `story-player`, `story-promo`
- **Facebook**: `post-wide` (1200×630), `event-cover` (820×312)
- **X**: `post-card` (1600×900)
- **Weibo**: `square-cn` (1080×1080, CJK font stack)
- **Email**: `newsletter`, `matchday` (600px width, fluid height)
- **Ecommerce** (1080×1080): `product-drop`, `bundle-promo`, `flash-sale`,
  `seasonal`

Adding a template:

1. Drop `<name>.html` + `<name>.variables.json` into
   `templates/<folder>/`.
2. Append an entry to `TEMPLATE_REGISTRY` with the `[longThreshold,
   longSize, midThreshold, midSize, shortSize]` headline tuple.
3. Add a `SAMPLE_VARIABLES` row in `lib/templates/samples.ts` so the
   template-library thumbnail and "Test render" button work.

CJK variants (`*-cn`) use a `Noto Sans SC / PingFang SC / Microsoft YaHei /
Hiragino Sans GB / WenQuanYi Micro Hei` font stack to render Chinese
characters wherever a CJK-capable font is available on the host.

### i18n

`lib/i18n/messages.ts` ships EN / IT dictionaries; `useLocale()` (client)
reads + writes the `ce_locale` cookie. The top-bar switcher in
`components/admin/shell.tsx` flips locale instantly. Server components can
read `cookies().get('ce_locale')` to pick a locale during SSR.

### QA harness

`scripts/qa-end-to-end.ts` runs the canonical Yerry Mina 94th-minute
scenario end-to-end against the renderer:

```bash
DATABASE_URL="file:./cagliari-content.db" npx tsx scripts/qa-end-to-end.ts
```

It verifies:
- 16 PNGs (one per new template)
- 2 video stubs (vertical + square)
- 5 caption sets (IG-en, IG-it, FB-en, X-en, Weibo-zh)
- 1 matchday email render

Artifacts land in `public/generated/_qa-yerry-mina-94th-<timestamp>/` and a
`qa-summary.json` is written next to them.

## Endpoints

- `GET /api/health` — Prisma + SQLite probe.
- `GET /api/content/schedule?from=YYYY-MM-DD&to=YYYY-MM-DD&platform=…` —
  Items the calendar renders.
- `PATCH /api/content/items/:id` — Accepts `copyText`, `hashtags`, `status`,
  `variables` (re-render), `rerender`, and **`scheduledFor`** (ISO string
  or `null` to unschedule).
- `POST /api/content/items/:id/publish` — Immediate publish via the social
  stubs.
- Standard `/api/workflows`, `/api/templates`, `/api/render`,
  `/api/runs/:id/events` (SSE) endpoints remain unchanged.

## Auth stub

If `ADMIN_PASSWORD` is set, the `/admin/*` routes require either an
`Authorization: Bearer <password>` header or a `ce_admin=<password>`
cookie. Real auth (NextAuth) is a later task.

## Killswitches

| Env var              | Effect                                              |
| -------------------- | --------------------------------------------------- |
| `DISABLE_CRON=1`     | Skip cron + schedule worker bootstrap               |
| `ANTHROPIC_API_KEY`  | Unset → CopyAgent / ResearchAgent run deterministic stubs |
| `HIGGSFIELD_API_KEY` | Unset → image generation falls back to placeholder  |
| `SEEDANCE_API_KEY`   | Unset → video generation returns stub mp4 paths     |
| Social tokens above  | Unset → publishers record stub `postId`s            |
