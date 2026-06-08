---
name: Production DB rebuilds from seed (gitignored SQLite)
description: Why runtime DB edits never reach production, and the only reliable way to provision data there.
---

# Production database is rebuilt fresh on each deploy

This app stores everything in a **SQLite** file (`db/cagliari.db`), not Replit
managed PostgreSQL. That file is **gitignored** (`.gitignore` excludes `db/*.db`),
so it never ships with a deploy. On boot, production rebuilds its DB from the
schema modules + seed scripts.

**Consequence:** any row added at runtime in development (manual `node -e`
inserts, admin UI edits) exists ONLY in the dev SQLite file and will NOT appear
in production. The database skill's `executeSql` does not help here — it targets
PostgreSQL and is read-only against prod; this app has no PostgreSQL.

**How to provision data in production:** add it to a committed startup seed that
runs on every boot, written to be idempotent (create-if-missing / upsert). It
runs in prod after the user republishes.

**Credential convention:** never hardcode passwords. The bootstrap admin
(`db/admin-schema.js`) reads `ADMIN_EMAIL`/`ADMIN_PASSWORD` and refuses to create
a default account. Follow this: seed scripts hardcode only non-secret data
(emails, names) and read shared passwords from a secret (e.g.
`TEAM_ADMIN_PASSWORD`). Secrets are global, so they're available in prod too.
Team-admin seed lives in `db/seed-team-admins.js`, wired in `server.js` after
`admin-schema`.

**Production DB PERSISTS across deploys** (deploy log: "Database already seeded
— preserving live edits"). So a fresh deploy does NOT wipe it. Consequence: a
seed that only creates-if-missing and never touches existing rows cannot fix
stale data already in prod. Example failure: team accounts existed in prod with
an old password; a "don't overwrite passwords" seed left them un-loggable
(deploy log "created 0, verified 6"). For seed-defined shared accounts, the seed
must ENFORCE the intended state — e.g. reset the password when it doesn't match
(use bcrypt.compareSync to stay idempotent / avoid rehash every boot).

**Why:** discovered when manually-created CRM admins didn't appear on the
published site, then again when persistent prod rows carried stale passwords —
the gitignored SQLite + persistent-prod-disk model recurs for any "copy this
data to production" request.
