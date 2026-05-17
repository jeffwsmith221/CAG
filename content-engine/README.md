# Cagliari Content Engine

Standalone Next.js 14 (App Router) application that produces AI-generated,
platform-optimised social and email content for Cagliari Calcio.

This project lives alongside — but **independently of** — the existing
Express dashboard at the repo root. Cross-app data is fetched over REST from
`DASHBOARD_API_URL`; there are no filesystem imports across the two apps.

## Stack

- Next.js 14 (App Router) + TypeScript (strict)
- Tailwind CSS with Cagliari brand tokens (red `#C8102E`, navy `#003087`,
  white `#FFFFFF`, teal `#1BA3B8`)
- Prisma ORM + SQLite (`prisma/cagliari-content.db`)
- Dev server runs on port **5050** (so it does not collide with the Express
  dashboard on 5000)

## Getting started

```bash
cd content-engine
npm install            # or pnpm install

cp .env.example .env   # fill in values you need; DATABASE_URL is pre-set
npm run db:migrate     # creates the SQLite DB and applies the schema
npm run db:seed        # inserts a sample workflow, templates, brand assets

npm run dev            # http://localhost:5050
```

## Scripts

| Script        | What it does                                            |
| ------------- | ------------------------------------------------------- |
| `dev`         | Start Next.js dev server on port 5050                   |
| `build`       | Production build                                        |
| `start`       | Run the production build on port 5050                   |
| `lint`        | `next lint`                                             |
| `db:migrate`  | `prisma migrate dev` against the SQLite database        |
| `db:seed`     | Insert sample workflow, templates, and brand assets     |
| `db:studio`   | Open Prisma Studio for the local database               |

## Endpoints

- `GET /` — placeholder home page that confirms the app is alive.
- `GET /api/health` — returns `{ success, data: { status, db, timestamp } }`
  and verifies the Prisma/SQLite connection.

## Auth stub

If `ADMIN_PASSWORD` is set, the `/admin/*` routes require either an
`Authorization: Bearer <password>` header or a `ce_admin=<password>` cookie.
Real auth (NextAuth) is a later task; this is just a placeholder.

## Out of scope for this task

UI beyond the placeholder home, AI agents, Puppeteer renderer, Higgsfield /
Seedance integrations, React Flow canvas, and real auth screens are all
delivered in subsequent tasks.
