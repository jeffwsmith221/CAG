---
name: upload-post API reference
description: Where to find the canonical upload-post.com API docs and key contract facts for Content Engine publishing.
---

# Canonical docs location
The complete upload-post.com API documentation was provided by the user and lives
in the repo under `attached_assets/` as an `llm_*.md` export (one large markdown
file covering every endpoint). Grep `attached_assets` for `Upload-Post API` to find
the current file — the exact filename carries a timestamp and may change if re-uploaded.

# Contract facts worth knowing before grepping
- **Auth:** `Authorization: Apikey <key>` header. The key is the `DAIS01` secret in
  this project (NOT currently set → client runs in stub mode; fail loudly when set).
- **Async model:** uploads process in the background — request `async_upload=true`,
  get a `request_id`, then poll status until terminal. This matches the existing
  `lib/integrations/uploadPost.ts` + `scheduleWorker.ts` reconcile loop.
- **Profiles:** profiles are referenced by username (`user` param). `listProfiles()`
  exists in the client; account mapping is currently manual entry in the admin UI.
- **Beyond posting:** docs also cover Current User (key validation + plan), an FFmpeg
  Editor job API, and AutoDM monitors (Instagram-only auto-DM on comments) — none of
  these are wired into the Content Engine yet.

**How to apply:** start any future upload-post feature work by reading the attached
docs file rather than guessing endpoint shapes; verify the live contract there since
the external API can change.
