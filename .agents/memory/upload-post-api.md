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

# Scheduling hand-off model (decision)
Future-scheduled posts are handed to upload-post's OWN calendar, not held by the
engine. When an approved item has a future `scheduledFor`, dispatch passes
`scheduled_date` (ISO-8601 UTC, must be future & within 1 year) so the post sits in
upload-post awaiting its slot; the engine only reconciles status via `job_id`.
**Why:** the user wants posts "placed in that app awaiting the schedule and approval"
rather than the engine waiting locally then publishing immediately.
**How to apply:** the worker only does this early hand-off in LIVE mode
(`!isUploadPostStubMode()`); in stub/dev it keeps publish-when-due so the calendar
reads naturally offline. Don't "fix" the stub to dispatch future items early.

# Go-live profile gotcha + safe live-test pattern
The engine `SocialAccount.profile` (the `user` param) must EXACTLY equal an existing
upload-post profile username that has the target network connected, or dispatch is
rejected. List real profiles via `GET /api/uploadposts/users` before trusting the
admin mapping (e.g. engine had `cagliaricalcio`/`CagliariCalcio` but the account only
had a `JeffDAIS` profile with LinkedIn connected).
**Safe live test without a public post:** create an approved text/media item with a
*future* `scheduledFor`, dispatch it (lands in upload-post's calendar), verify via
`GET /api/uploadposts/schedule`, then cancel with
`DELETE /api/uploadposts/schedule/<job_id>` (returns 200) — nothing ever publishes.

# Dev media is publicly fetchable by upload-post
`absoluteAssetUrl` builds `https://$REPLIT_DEV_DOMAIN/ce/<asset>` (PUBLIC_BASE_URL
overrides). In this repl the dev domain (externalPort 80 → Express on :5000) proxies
`/ce/*` to Next on :3000, so generated PNGs ARE reachable over the public internet —
upload-post can fetch workflow-rendered media in dev, not just production. So a full
image post (not only text-only) can be live-tested without deploying. (Next on :3000
serves assets at `/generated/...`; the public path needs the `/ce` prefix.)

# Double-dispatch guard is NOT atomic (duplicate-post race)
`publishItem`'s guard (`findFirst` active PublishJob → dispatch → create PublishJob)
straddles the upload-post network call, so two concurrent dispatchers both pass the
guard before either inserts its row → TWO scheduled posts for one ContentItem.
**Why:** seen live — the schedule worker tick and a separate manual `publishItem`
ran ~2s apart and each created a job/calendar entry for the same item.
**How to apply:** any concurrent dispatch path (worker tick + "Publish now" button,
or double-clicks) can duplicate-post. A real fix needs an atomic claim (e.g. reserve
the PublishJob row in a write txn BEFORE the network call, or a unique constraint),
not the current check-then-act. Until fixed, don't run a manual publish while the
live worker is running.

# Media format requirement
upload-post accepts images as JPEG/PNG/GIF/WebP and video as MP4/MOV/WebM — **SVG is
rejected by every network**. Production media is already fine (templates render to PNG
via puppeteer; video is MP4); SVG only appears in the dev stub, which never hits the
real API. `publishService` guards formats in live mode only (extension-based — our own
URLs always carry real extensions).
