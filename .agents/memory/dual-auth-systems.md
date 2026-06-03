---
name: Dual auth systems (admin vs partner-viewer)
description: This app has two independent login systems that don't share sessions; how they interact at the public dashboard gate.
---

# Two independent auth systems

This project gates surfaces with **two separate, unrelated login systems**:

1. **CRM admin auth** (`lib/auth.js`, SQLite `users`/`sessions` tables, bcrypt). Roles: `admin`, `editor`, `viewer`. Used by `/admin`, `/api/admin/*`, Player Console. Login endpoint is `/api/admin/auth/login` (note the `/auth/` segment — `routes/admin/index.js` mounts `auth` under `/auth`). Session cookie checked via `getSessionFromReq(req)`.
2. **Partner-viewer gate** (`middleware/viewer-gate.js`, hardcoded `PARTNERS` map, HMAC-signed `cag_viewer` cookie, 30-day). Gates the public dashboard `/` and read-only `/api/*`. Login at `/api/viewer-login`.

**Why this matters:** Logging into one system does NOT grant the other. A CRM admin who opens the public dashboard `/` previously hit `401 viewer_auth_required` on `/api/bootstrap` because the partner gate only recognized the `cag_viewer` cookie.

**Decision:** The partner gate now also honors a valid CRM session (role in admin/editor/viewer) so logged-in CRM users can view the partner dashboard without a second login. Unauthenticated requests are still blocked.
**Why:** an admin should be able to see everything; forcing a second partner password for the same person is bad UX.
**How to apply:** if you add new gated read surfaces, remember both cookies are valid entry paths. If you add new CRM roles, decide explicitly whether they should pass the partner gate (the allowlist in `gate()` is the control point).

## Debugging tip
The error string `{"error":"unauthorized"}` comes from `requireAuth` in `lib/auth.js`, NOT the login handler (which returns `invalid_credentials`/`too_many_attempts`). Seeing `unauthorized` on a login attempt usually means you hit the wrong path (the auth-gated `/api/admin/*` catch-all) rather than `/api/admin/auth/login`.

Passwords are bcrypt hashes — not recoverable. The bootstrap admin (`jeff.smith@dais.co`) password equals the `ADMIN_PASSWORD` secret value. To reset any user's password, update `password_hash` with `bcrypt.hashSync(newpass, 10)`.
