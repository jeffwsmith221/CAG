---
name: SPA catch-all must not serve dashboard for /api/* paths
description: Why the Express catch-all serving index.html for unmatched /api/* caused an unauthenticated SPA boot and a client crash
---

The Express catch-all `app.get('*', sendFile index.html)` must NOT serve the
dashboard SPA for paths starting with `/api/`. Return JSON 404 instead.

**Why:** An allowlisted-but-unhandled API path (`GET /api/viewer-login` — only a
POST handler existed) bypassed the viewer gate, fell through to the catch-all,
and booted the full dashboard in an *unauthenticated* context. `/api/bootstrap`
then 401'd, leaving the client data object empty, and the next user interaction
(mode/platform button) threw an uncaught TypeError, crashing the artifact.

**How to apply:**
- Any POST-only auth endpoint should also define a GET that redirects to the
  real login page (don't let it fall through to the SPA catch-all).
- Client render functions that read from bootstrap data must guard against the
  empty/failed-load state (early-return if data missing; fall back to the `all`
  aggregate when a specific slice is absent) so a failed bootstrap can't turn a
  button click into an uncaught exception.
- Serve ALL HTML shells and auth redirects with `Cache-Control: no-store`. A
  browser that cached the pre-fix dashboard HTML at `/api/viewer-login` will
  keep replaying it from disk cache (304) and re-loop on bootstrap, so the
  server-side route fix alone is not enough — the cached copy must be evicted.
  Static assets (js/images) can keep etag/304; only the HTML documents and
  login redirects need no-store.
