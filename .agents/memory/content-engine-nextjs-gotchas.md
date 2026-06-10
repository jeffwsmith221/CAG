---
name: Content Engine Next.js gotchas
description: Dev-server / middleware pitfalls in content-engine that cost real debugging time.
---

# Running `npm run build` corrupts the running dev server's `.next`
The `Content Engine` dev workflow (`next dev`) and `next build` share the same
`.next/` directory. Running a production build while the dev server is up wipes
files the dev server expects (e.g. `.next/server/middleware-manifest.json`),
and every request then 500s with "Cannot find module ... middleware-manifest.json".

**Why:** both processes write to the same `.next/` dir; build truncates it mid-serve.
**How to apply:** don't `npm run build` for verification while the dev workflow
runs. Prefer `npx tsc --noEmit` + hitting the live dev server. If you must build,
stop the dev workflow first. To recover a corrupted dev server, just
`restart_workflow("Content Engine")` — it regenerates `.next`.

# New API routes are NOT auth-gated unless added to middleware in TWO places
`content-engine/middleware.ts` gates admin/write APIs. Adding a route under e.g.
`/api/social` does nothing unless you add the prefix to BOTH:
- `PROTECTED_API_PREFIXES` (the runtime check), and
- the `config.matcher` array (so middleware even runs for that path).

**Why:** the matcher decides whether middleware executes at all; the prefix list
decides whether it enforces auth. Miss either and the route is publicly callable.
**How to apply:** when adding any new write-capable API surface, update both lists.
