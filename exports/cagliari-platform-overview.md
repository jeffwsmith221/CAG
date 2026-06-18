# Cagliari Calcio — Digital Strategy Platform

### Build & Capability Overview

_Prepared for executive review · Generated 2026-06-15 from the live codebase and databases._

---

## 1. Executive Summary

This is not a single website — it is a **two-part enterprise platform** purpose-built for a professional football club's commercial and digital operations. It combines, in one system:

1. **A Digital Strategy Dashboard & CRM** — revenue tracking, sponsorship/deal management, a full scouting & player-analytics console, a match simulator, and an AI agent layer that keeps everything current.
2. **A Content Engine** — an AI-powered, visual "drag-and-drop" automation studio that writes, designs, renders, schedules, and publishes social media content across 12+ platforms automatically.

The two apps run side by side and share a common interface. Together they cover the full lifecycle: **understand the business → make decisions → produce the content → publish it → measure the result.**

**At a glance — what's actually built and running:**

| Metric | Count |
|---|---|
| Distinct applications | 2 (Dashboard + Content Engine) |
| Database tables (live, with data) | **68** (57 dashboard + 11 content engine) |
| AI agents / automation nodes | **25+** distinct agent and node types |
| Social/content templates | **40+** ready-to-render designs |
| Publishing platforms supported | **12** (TikTok, Instagram, YouTube, LinkedIn, Facebook, X, Threads, Pinterest, Bluesky, Reddit, Weibo, Email) |
| Player records analysed | **627** players, league-wide |
| Per-match player data points | **31,000+** action coordinates, **6,200+** match-stat rows |
| Workflows configured | 16 (dashboard) + 36 (content engine) |
| Content pieces generated | 62 content items across 15 batches |

---

## 2. The Two Applications

### A. Digital Strategy Dashboard (the "front office")
A Node.js + Express application serving several rich single-page interfaces. This is the commercial and sporting brain of the operation.

### B. Content Engine (the "studio")
A modern Next.js application, accessed seamlessly under the `/ce` path of the same site. This is the creative production line — it turns an idea into finished, scheduled, published social posts with minimal human effort.

Both are protected behind secure logins and share the club's data.

---

## 3. Technology Stack

A professional, modern, production-grade stack — the same families of technology used by commercial SaaS companies.

| Layer | Dashboard App | Content Engine |
|---|---|---|
| **Language** | Node.js (JavaScript) | TypeScript |
| **Framework** | Express 4 | Next.js 14 (App Router) + React |
| **Database** | SQLite via `better-sqlite3` | SQLite via Prisma ORM |
| **AI** | OpenAI + Anthropic (Claude) | Anthropic Claude 4.5 (Sonnet + Haiku), OpenAI |
| **Security** | bcrypt password hashing, sessions, CSRF protection, rate-limiting, Helmet, CORS | Session-gated admin, middleware auth |
| **Rendering** | — | Puppeteer (headless Chrome) + Handlebars templates |
| **Workflow UI** | Internal job engine | React Flow (`@xyflow`) visual canvas |
| **Media** | Provider integrations | Higgsfield (images), Seedance 2.0 (video), audio generation |
| **Publishing** | — | upload-post.com multi-platform API |
| **Scheduling** | cron-lite job runner | `node-cron` + 60-second background worker |

---

## 4. Dashboard — Feature Inventory

### 4.1 Revenue & ROI Dashboard (home)
Real-time view of the club's digital business: revenue streams (sponsorship, media rights, commerce), ROI analysis, fan-reach concentration, forecast vs. target, and stretch goals. Backed by `revenue_streams`, `forecast_snapshots`, `kpi_targets`, and sensitivity-analysis tables.

### 4.2 Deals & Commercial CRM
A full partnership management system: brands, sponsor deals, contractual obligations, deliverables, payments, and revenue-share arrangements. (`brands` — 13 records, `sponsor_deals`, `revshare_rows`, `commerce_drops`, `creator_programs`.)

### 4.3 Player Console (scouting & analytics)
An advanced, league-wide scouting and performance hub — the deepest part of the platform:
- **627 players** across Serie A, not just Cagliari, so every comparison has real league context.
- **Role-based scouting** (e.g. "mezzala", "inverted full-back"), market-value filters, and peer comparison.
- **Percentile engine** — per-metric, per-position rankings (`player_percentile_cache`).
- **Performance detail** — fit scores, age curves, form index, FotMob-style ratings.
- **Position heatmaps** — 16×10 zone-density activity maps built from **31,000+ player action coordinates**.
- **Supporting depth:** market-value history (5,000+ rows), injury history (639 rows), per-season aggregates and per-match logs (6,200+ rows), role clusters, and team style metrics.

### 4.4 Match Simulator
A Monte-Carlo prediction engine running **20,000 simulations** using a Poisson model to forecast match outcomes and simulate in-match events.

### 4.5 Social & Audience Intelligence
Tracked follower counts across all platforms for the club, coach, and every player (`entity_platform_followers` — 119 rows), plus rich profile cards, content benchmarks, and China-platform tracking (Weibo, Douyin, etc.).

### 4.6 Risk & Forecasting
Automated risk register flagging contractual/legal exposure, plus revenue forecasting and executive digests (`risks`, `forecast_snapshots`).

---

## 5. The AI Agent Layer

The platform is genuinely "agentic" — software that performs knowledge work automatically. Agents fall into two groups.

### 5.1 Dashboard Agents (keep the data live)
- **Player Stats Sync / Data Refresh** — ingests live data from external football data providers (FotMob and others) to keep player profiles current.
- **Risk Watcher** — monitors deal obligations and flags contractual risk.
- **Revenue Forecast** — projects season-end revenue against targets.
- **Weekly Digest** — generates executive summaries of digital performance.
- **Player Social Sync** — keeps follower/engagement numbers updated.

Activity is fully logged and auditable: **584 agent runs**, **589 agent logs**, **738 notifications**, plus a human-in-the-loop approval queue (`pending_changes` — 504 entries).

### 5.2 External Data Providers
Pluggable adapters for **FotMob** (primary stats/bio/results), **API-Football** and **Football-Data** (standings/fixtures), a **social aggregator** (reach metrics), and creative providers **Higgsfield** and **Seedance** for AI media.

---

## 6. Content Engine — the Automation Studio

This is the standout capability. Staff build content "recipes" visually on a drag-and-drop canvas, then run them on demand or on a schedule. Each recipe is a flowchart of nodes; **25+ node types** are available.

### 6.1 How a workflow runs
A workflow is a flowchart: **Trigger → AI Agents → Template/Media → Approval → Schedule → Publish.** The orchestrator executes nodes in parallel where possible, streams live progress to the screen, and de-duplicates repeat runs automatically.

### 6.2 Available building blocks (nodes)

**Triggers** — Manual (on demand), Scheduled (cron), Research-driven (auto-pick the best trending idea), Webhook (fired by another system).

**AI Agents**
- **Research Agent** — scrapes trends, news and stats to produce content ideas grounded in reality.
- **Copy Agent** — writes platform-specific copy (headline, body, caption, CTA, alt-text) in English and Italian.
- **Translation Agent** — football-aware EN↔IT (and CN) localisation.
- **Image Prompt Agent / Video Prompt Agent** — engineer detailed prompts for AI image and video generation.

**Generation & Logic**
- **HTML Template + Puppeteer Render** — inject data into a branded design and render a pixel-perfect PNG.
- **Higgsfield Image / Seedance Video** — generate original AI media.
- **Language Splitter / Platform Splitter** — fan one idea out into parallel branches per language and per platform.
- **Conditional / Loop** — control flow for sophisticated campaigns.

**Output**
- **Approval Gate** — pause for human sign-off in the admin UI.
- **Scheduler** — publish immediately, at a set time, or "drip" across days.
- **Publish** — push to the social pipeline.
- **Social Plan** — let the Social Marketing Agent propose a full multi-day, multi-platform campaign.
- **Storage / Notify** — archive assets, send Slack/email alerts.

### 6.3 Design template library (40+)
Ready-made, on-brand designs spanning every content need:
- **Matchday** — preview cards, starting XI, live score updates, result cards, player ratings, man-of-the-match.
- **Player** — square player graphics, birthdays, signing welcomes, contract renewals, player-of-the-month.
- **Commercial** — membership promos, ticket on-sale, hospitality, kit launches, product drops.
- **Formats** — sized correctly for Instagram (square/story/portrait), Facebook, X, Weibo, TikTok, YouTube, and email newsletters.

### 6.4 Publishing pipeline
Finished content is distributed automatically through **upload-post.com** to **TikTok, Instagram, YouTube, LinkedIn, Facebook, X, Threads, Pinterest, Bluesky, and Reddit**, with **Weibo** and **email** handled by dedicated channels. The system dispatches the post, tracks it through `queued → processing → published`, and reconciles status every 60 seconds via a background worker — no manual checking required.

### 6.5 Content Engine admin pages
Dashboard (system health & recent runs), Content (all generated batches/items), Workflows (the visual builder), Social (connected accounts), Social Plans (approve AI-proposed campaigns), Schedule (calendar of upcoming/published posts), and Templates (design catalog & editor).

---

## 7. Admin, Security & Access Control

- **Two-tier login:** a partner/viewer gate for the public-facing dashboard, and a secure staff login for the admin areas.
- **Role-based access:** `admin`, `editor`, and `viewer` permission levels.
- **Hardened:** bcrypt-hashed passwords, server-side sessions (40 active), CSRF tokens on all state-changing actions, login rate-limiting, audit logging (91 audit entries, 738 notifications), and HTTP security headers.
- **Human-in-the-loop:** AI changes land in an approval queue rather than going live blindly.

---

## 8. Data Footprint (proof of substance)

The platform is backed by **68 live database tables** holding real, structured data — not mock-ups.

**Dashboard database (57 tables)** — highlights: 627 players, 6,270 match-stat rows, 31,350 action coordinates, 5,016 market-value history points, 627 season aggregates, 639 injury records, 119 follower snapshots, 584 agent runs, 504 pending changes, 91 audit entries.

**Content Engine database (11 tables)** — 36 workflows, 30 workflow runs, 62 content items, 15 content batches, 35 research records, 7 templates, 7 planned posts, 4 connected social accounts, plus publish-job tracking.

---

## 9. What This Represents

In conventional terms, this single platform delivers the work of several separate commercial products:

- a **commercial CRM** (deals, sponsors, payments, revenue forecasting),
- a **sports-analytics / scouting suite** (league-wide data, percentile engine, heatmaps, simulator),
- a **business-intelligence dashboard** (revenue, ROI, audience),
- an **AI content-generation studio** (copy, design, image & video),
- a **multi-channel social publishing & scheduling system**, and
- an **autonomous agent layer** that keeps data fresh and flags risks.

Each of these is independently a meaningful product. Here they are integrated, share one dataset, and operate behind a single secure login — built specifically around Cagliari Calcio's commercial and sporting needs.
