# Cagliari Calcio — Digital Strategy Platform
## Feature Status & QA Report

*Date: June 8, 2026*

This report covers two things: (1) a rundown of every feature with an estimate of how complete it is, and (2) the results of an active test pass of the running app — errors found and things that don't look right.

---

## 1. Feature Rundown & Completion Estimates

### Main App (Express, port 5000)

| Feature | Done | Notes |
|---|---|---|
| **Auth & access control** (partner gate + staff CRM, 3 roles, rate-limiting) | **95%** | Solid. Recently hardened. |
| **Public Strategy Dashboard** (6 tabs + EN/IT, dark/light, platform lens) | **90%** | All tabs pull real data from SQLite via `/api/bootstrap` (93 KB payload loads fine). Sensitivity sliders do live "what-if" math. |
| **Admin CRM CRUD** (Strategy, Commercial, Roster) | **90%** | Real DB writes via transactions, CSRF-protected, every change audit-logged. |
| **Player Console** (`/players` — radar, age curves, heatmaps, watchlist) | **85%** | Real data from snapshot tables; works off cached FotMob JSON. Some player photos fall back to initials placeholders. |
| **Match Simulator** (`/simulator`) | **90%** | Genuine 20,000-run Monte-Carlo with Poisson model + home advantage. Cagliari vs Juventus returns full lineup / probabilities / scorelines. |
| **Automation agents** (Workflows tab) | **70%** | 10 of 16 are real, working agents (digest, forecast, risk-watcher, stats-sync, etc.); 6 are intentionally "Manual" stubs (WF-02–06, etc.). |
| **Player Stats Sync** (FotMob / API-Football) | **80%** | Real API integration, but needs `API_FOOTBALL_KEY` (not set) for live sync — currently runs off file cache. |

### Content Engine (Next.js, `/ce`)

| Feature | Done | Notes |
|---|---|---|
| **Workflow engine + visual editor** | **90%** | Real orchestrator with topological sort + parallel execution; runs end-to-end. |
| **Template rendering** (Puppeteer + Handlebars → PNG) | **95%** | Fully works; renders branded images at correct per-platform sizes. |
| **Data persistence** (Prisma / SQLite) | **95%** | Complete schema, working. |
| **Scheduler** (cron + 60s tick worker) | **85%** | Real scheduling; firing is simulated (see Findings). |
| **Content library & review** | **85%** | Batches, side-by-side review, approve / publish all wired. |
| **AI text agents** (Research, Copy, Translation) | **75%** | Work, but see the naming issue in Findings. |
| **AI image generation** (Higgsfield) | **30%** | Real client throws "not implemented" — only sample-asset stubs work. |
| **AI video generation** (Seedance) | **30%** | Same — real client unimplemented, stubs only. |
| **Social publishing** (IG / FB / X / Weibo / Email) | **25%** | Fully stubbed. Records fake post IDs even if tokens are set; nothing actually posts. |

---

## 2. Errors & Things That Don't Look Right

### Important (affects the demo narrative)

1. **"Anthropic / Claude" is actually OpenAI.** The AI integration is named `anthropic.ts` and maps model names like `claude-sonnet-4-5`, but it's a **wrapper around the OpenAI SDK** and reads `OPENAI_API_KEY` (which *is* set). The `ANTHROPIC_API_KEY` shown as "missing" is a red herring — it's not used. The presentation guide currently says "Claude (Anthropic)." Either fix the doc to say OpenAI / GPT-4o, or actually wire up Claude. This is a factual accuracy issue for a stakeholder demo.

2. **Social publishing posts nothing.** Every platform returns `stub: true` with a fake post ID — even with real tokens. If anyone expects content to actually land on Instagram / X during the demo, it won't. Frame it as "dispatch simulated / integration-ready."

3. **AI image & video are stubs.** Higgsfield and Seedance "real" clients throw not-implemented; they serve pre-made sample assets. Fine for showing the pipeline, but it's not generating novel media.

### Friction / UX issues

4. **The Content Engine requires a *second* login.** Even when logged into the main app, hitting `/ce/admin/*` redirects to `/ce/admin/login` — it has its own separate auth. A presenter must log in twice. Worth deciding if you want single sign-on across the two.

5. **Partners can't see Players or Simulator.** `/players` and `/simulator` are staff-only — a partner-gated login gets redirected away (and `/api/players` returns 401). If the demo shows these to partners, confirm that's intended or open them up.

6. **Simulator validation is strict (minor).** Empty input → `400 unknown_club`, same team for both sides → `400 same_club`. Correct behavior, just make sure the UI prevents picking the same club on both sides so a presenter doesn't hit a raw error.

### Clean / no issues found

- No errors in either workflow's logs; both start cleanly (6 team admins verified, 10 agents registered).
- All pages return 200 (`/`, `/players/`, `/simulator/`, `/admin/`).
- Core data APIs healthy (`/api/bootstrap`, `/api/summary`, `/api/admin/status`, `/api/players`).
- Simulator, CRUD, and template rendering all verified working end-to-end.

---

## 3. Overall Read

The **strategy / analytics half** (dashboard, CRM, players, simulator) is genuinely production-quality at **~88%**.

The **content engine half** is structurally complete and impressive as a pipeline (**~80%**), but its three "outbound" integrations — image generation, video generation, and social publishing — are stubs, putting real autonomous publishing closer to **~40%**.

### Quickest high-value fixes
- Correct the Anthropic → OpenAI wording in the demo doc.
- Clearly label the stubbed integrations (image, video, social) so nothing surprises you on stage.
