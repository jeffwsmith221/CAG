# Enterprise Hardening Review — Cagliari Digital Strategy Platform

### What a senior "enterprise" reviewer would flag, and how to address each item on Replit

_Prepared for internal planning · Generated 2026-06-15 from a review of the live codebase._

---

## How to read this document

This is written to do two things:

1. **Anticipate the critique.** If an experienced enterprise developer audited this code, this is the list of things they would say are "not hardened" or "not production-grade." None of it is unusual — almost every product that grows fast hits exactly these items. The point is to know them before someone else raises them.
2. **Give you the answer.** For each item, there's a plain-English explanation of *why it matters* and a concrete *way to fix it using Replit's built-in tooling* — so you can turn "it's not enterprise-ready" into "here is our hardening roadmap."

A fair reviewer would also acknowledge what is **already done well** (Section 1). Leading with that is the right framing: the foundation is solid, and the gaps are the normal "productionisation" layer.

---

## 1. What is already done right (lead with this)

A credible reviewer will concede these are genuinely good practices already present in the code:

- **Passwords are hashed with bcrypt** — not stored in plaintext (main dashboard users).
- **Database-backed sessions** with HttpOnly, SameSite, and Secure-in-production cookie flags, plus a 12-hour expiry and automatic cleanup of expired sessions.
- **CSRF protection** on the dashboard's state-changing admin routes (header-token model).
- **Login rate-limiting** (max 10 failures per IP per 15 minutes) to blunt brute-force attempts.
- **A real audit trail** — admin writes are recorded in an `audit_log`, which is an enterprise-grade feature many products lack.
- **Role-based access control** (admin / editor / viewer) and gated routes.
- **CORS restricted to an allowlist**, and **Helmet** security headers are enabled.
- **SQLite running in WAL mode** for better read/write concurrency.
- **Secrets read from environment variables** via the platform's secret store (the API keys themselves are not committed).

This is not a beginner codebase. The findings below are the standard "harden for scale" layer.

---

## 2. The critique — and the Replit fix for each

Each item below is structured as: **What they'd say → Why it matters → Fix it on Replit.**

---

### 🔴 CRITICAL — 2.1 A plaintext credential is committed to the source code

**What they'd say:** "There is a hardcoded admin username and password sitting in a source file (`content-engine/lib/admin-credentials.ts`). Anyone with access to the repository has the keys."

**Why it matters:** Committed credentials are the single most common cause of real breaches. They live forever in git history even after deletion, and they can't be rotated without a code change. This is the one item a reviewer would treat as a blocker.

**Fix it on Replit:**
- **Rotate the password immediately** — assume it is compromised the moment it's in code.
- Move the value into **Replit Secrets** (the built-in secrets manager). Secrets are encrypted, never committed, injected as environment variables at runtime, and separated between development and your published deployment.
- Replace the hardcoded constants with `process.env` reads, with the app refusing to start if the secret is missing (fail loud, not silent).
- Run Replit's **built-in security/secret scanner** to confirm nothing else is exposed, and remove the `.env.smoke` style files from version control.

---

### 🔴 HIGH — 2.2 "Hardcoded partner login" on the public gate

**What they'd say:** "The public viewer gate uses fixed credentials baked into `server.js`. That's a shared password that can't be revoked per-user and will leak."

**Why it matters:** Shared static passwords can't be audited (you can't tell *who* logged in) and can't be revoked individually. Fine for a demo, not for anything an outsider can reach.

**Fix it on Replit:**
- Short term: move the gate credentials to **Replit Secrets** and rotate them.
- Better: replace the gate with **Replit Auth** (one-click integration) so partners log in with real, individual identities you can grant and revoke — no password handling on your side.

---

### 🟠 HIGH — 2.3 SQLite won't survive enterprise load or scaling

**What they'd say:** "Both apps run on a single-file SQLite database. You can't run more than one server instance, there's no managed backup, and a disk problem loses everything."

**Why it matters:** SQLite is excellent for a single machine, but enterprises expect a database that supports concurrent instances, automated backups, point-in-time recovery, and high availability. With SQLite you are limited to one server (vertical scaling only).

**Fix it on Replit:**
- Migrate to **Replit's managed PostgreSQL database** (built in, one click). It's a networked, fully-managed Postgres with automated backups — and it allows multiple app instances to share one database, which is the prerequisite for scaling.
- The Content Engine already uses **Prisma**, so switching its provider from SQLite to Postgres is a configuration + migration change, not a rewrite.
- Use Replit's **database tooling** to run the migration and the **checkpoint/rollback** system as a safety net.

---

### 🟠 HIGH — 2.4 Generated media is stored on the local disk

**What they'd say:** "Rendered images and AI media are written to `public/generated/` on the container's filesystem. On a fresh deploy or a scaled instance, those files vanish or aren't shared."

**Why it matters:** Container filesystems are ephemeral. Anything written to local disk can disappear on restart and isn't visible to a second instance — so it blocks both durability and scaling.

**Fix it on Replit:**
- Store generated assets in **Replit Object Storage** (built-in, backed by Google Cloud Storage). Files become durable, shareable across instances, and servable via stable URLs.
- This pairs with the Postgres migration to make the whole app **stateless**, which is what unlocks autoscaling.

---

### 🟠 MEDIUM-HIGH — 2.5 Single instance, no horizontal scaling or HA

**What they'd say:** "It's one process. There's no redundancy, no autoscaling, and a crash means downtime." (We already saw health-check failures during deploys.)

**Why it matters:** Enterprise SLAs assume the service stays up under load and survives a single instance failing.

**Fix it on Replit:**
- Once state is externalised (2.3 + 2.4), deploy on **Replit Autoscale Deployments** — they spin instances up and down with traffic and handle TLS, health checks, and zero-downtime rollouts automatically.
- For the always-on background workers (the scheduler/cron loop), use a **Reserved VM Deployment** so the worker runs continuously, while the web tier autoscales.
- Replit deployments give you **automatic HTTPS/TLS and custom domains** out of the box — another box reviewers tick.

---

### 🟠 MEDIUM — 2.6 SQL built with string interpolation (injection surface)

**What they'd say:** "Several dashboard admin routes (`routes/admin/crud.js`, `csv.js`, `audit.js`) build SQL by interpolating table/column names directly into the query string. That's an injection risk."

**Why it matters:** Even when the inputs come from an internal "registry," string-built SQL is fragile and is the classic path to data exfiltration if any input becomes attacker-influenced.

**Fix it on Replit:**
- Parameterise all values and **allowlist** table/column names against a fixed enum rather than interpolating request-derived strings.
- After migrating to Postgres (2.3), lean on **Prisma/parameterised queries** for these routes too.
- Use Replit's **security scanner** (static analysis) to flag remaining interpolation sites, and the architect/code-review tooling to verify the rewrite.

---

### 🟡 MEDIUM — 2.7 Two separate auth systems with uneven protection

**What they'd say:** "The Express app and the Content Engine each have their own login and session model. The Content Engine has **no CSRF protection and no rate-limiting** on its API routes; its session is a stateless signed cookie that can't be revoked server-side."

**Why it matters:** Inconsistent auth is hard to reason about and audit. The weaker of the two systems sets your real security level.

**Fix it on Replit:**
- Standardise on **Replit Auth** across both apps for a single, revocable, individually-audited identity layer.
- If keeping custom auth, add CSRF checks and rate-limiting to the Content Engine routes to match the dashboard, and store sessions in the shared Postgres so they can be revoked.

---

### 🟡 MEDIUM — 2.8 Input validation & race conditions

**What they'd say:** "Workflow definitions are stored as raw JSON with little validation — malformed data has already crashed the editor. And the publish path has a check-then-act race that can double-dispatch."

**Why it matters:** Unvalidated persisted data turns into runtime crashes (we hit exactly this), and check-then-act races cause duplicate side-effects (a post going out twice).

**Fix it on Replit:**
- Validate all persisted JSON with **Zod schemas** before save (the Content Engine already uses Zod in places — extend it to workflow nodes).
- Make the publish dispatch atomic: reserve the job in a single database transaction (or a unique constraint) before the network call. A managed Postgres (2.3) supports the row-level locking this needs.
- Use Replit's **checkpoints** so any risky data migration is reversible.

---

### 🟡 MEDIUM — 2.9 Content Security Policy is disabled

**What they'd say:** "Helmet is on, but `contentSecurityPolicy` is explicitly turned off, so there's no defence-in-depth against cross-site scripting."

**Why it matters:** A CSP is a key XSS mitigation that enterprise security checklists expect.

**Fix it on Replit:** Re-enable a tuned Content Security Policy in Helmet (allowlisting only the sources the apps actually use). Iterate using the Replit preview and deployment logs to catch blocked resources.

---

### 🟡 MEDIUM — 2.10 No automated tests or CI pipeline

**What they'd say:** "There's no test suite and no CI. Every change is a manual gamble, and there's no gate before deploy."

**Why it matters:** Enterprises require repeatable verification. Without tests, regressions ship silently.

**Fix it on Replit:**
- Add a test suite and register it as a **Replit Validation** step so it runs as a named check before you publish.
- Promote the existing "smoke" scripts into real automated tests.
- Use the **deploy-time health checks** as a final gate, and **checkpoints/rollback** to recover instantly if something slips through.

---

### 🟡 LOW-MEDIUM — 2.11 Limited observability & no error tracking

**What they'd say:** "Logging is basic console/morgan. There's no centralised error tracking or alerting, so you'd find out about a production failure from a user, not a dashboard."

**Why it matters:** You can't operate what you can't see. Enterprises expect metrics, log retention, and alerting.

**Fix it on Replit:**
- Use **Replit Deployment logs and monitoring** for production visibility (searchable, time-filtered).
- Add an error-tracking service (e.g. Sentry) wired in via **Replit Secrets** for stack-trace alerting.
- Keep the strong **audit_log** you already have and surface it in the admin UI.

---

### 🟢 LOW — 2.12 "Silent stub" fallbacks in production

**What they'd say:** "When AI API keys are missing, the code silently switches to stub/fake output. In a misconfigured production environment that means fake content shipping as if real."

**Why it matters:** Silent fallbacks hide misconfiguration. Failures should be loud.

**Fix it on Replit:** Gate stub mode strictly to development (`NODE_ENV`), and require the real keys (from **Replit Secrets**) in the deployed environment — failing startup if they're absent.

---

## 3. Prioritised remediation roadmap (Replit-native)

| # | Item | Severity | Replit capability | Effort |
|---|---|---|---|---|
| 1 | Rotate & remove committed credentials | 🔴 Critical | Secrets manager + security scanner | Low |
| 2 | Replace hardcoded partner gate | 🔴 High | Secrets / Replit Auth | Low–Med |
| 3 | SQLite → managed Postgres | 🟠 High | Replit PostgreSQL | Med |
| 4 | Media → durable storage | 🟠 High | Replit Object Storage | Med |
| 5 | Single instance → autoscale + worker VM | 🟠 High | Autoscale + Reserved VM Deployments | Med |
| 6 | Parameterise SQL / allowlist | 🟠 Medium | Security scanner + Prisma | Med |
| 7 | Unify & harden auth (CSRF, rate-limit) | 🟡 Medium | Replit Auth / shared sessions | Med |
| 8 | Validate JSON + atomic publish | 🟡 Medium | Zod + Postgres transactions | Low–Med |
| 9 | Re-enable CSP | 🟡 Medium | Helmet config | Low |
| 10 | Tests + CI gate | 🟡 Medium | Validation steps + health checks | Med |
| 11 | Observability + error tracking | 🟡 Low–Med | Deployment logs + Sentry via Secrets | Low–Med |
| 12 | Remove silent stub fallbacks | 🟢 Low | Secrets + NODE_ENV gating | Low |

**Suggested sequencing:** Do **1–2 today** (credentials — pure risk, low effort). Then the **state-externalisation block (3–5)** together, because Postgres + Object Storage are what unlock autoscaling and HA in one push. Items **6–12** are steady hardening that can follow.

---

## 4. What to say back to the reviewer

> "You're right that it isn't fully hardened for enterprise yet — and we have a specific, costed roadmap to get there. The foundations are already in place: hashed passwords, server-side sessions with secure cookies, CSRF and rate-limiting on the admin tier, RBAC, and a full audit log. The remaining work is the standard productionisation layer — externalising state to a managed Postgres database and object storage so we can autoscale, rotating credentials into a secrets manager, unifying authentication, and adding tests, CSP, and monitoring. Every one of those is supported natively by our platform (Replit), so it's configuration and migration work, not a rewrite."

That is an accurate, defensible position — the platform is substantial and well-built, and the path to enterprise-grade is clear and achievable.
