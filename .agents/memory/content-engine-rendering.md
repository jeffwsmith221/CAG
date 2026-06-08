---
name: Content Engine template rendering
description: Puppeteer rendering gotchas for the Cagliari Content Engine template system (content-engine/lib/render/puppeteer.ts).
---

# Template rendering (content-engine)

- The low-level `renderTemplateToPNG` launches AND closes its own Chromium per
  call. For rendering many templates at once (e.g. cross-platform preview), reuse
  ONE shared browser and a page per template instead of calling it in a loop.
  **Why:** 20+ browser launches per request is slow and memory-heavy.
  **How to apply:** use/extend `renderRegisteredTemplatesBatch`.

- Any feature that rasterises multiple templates to disk for later fetch must
  write to a UNIQUE per-request output folder (batchId), not a fixed dir.
  **Why:** concurrent requests sharing a fixed dir overwrite each other's PNGs
  between the API response and the browser fetching the image → wrong preview.
  **How to apply:** return the batchId/publicPaths in the response and let the
  client use them; prune old batch folders best-effort.

- The `test-render` API already accepts `{ html, variables, language }` and merges
  `SAMPLE_VARIABLES[id]` + overrides, so custom-content previews don't need a new
  endpoint — only cross-template batch rendering did.

## Puppeteer asset loading — use data: URIs, not file://

- Renders go through `page.setContent(html)`, which gives the document an
  `about:blank` origin. Chromium BLOCKS `file://` subresources from a non-file
  origin, so any `file://` image URL silently renders as a broken-image icon
  (logos, crests, hero images all blank). This was a pre-existing bug.
  **Fix:** inline local `public/` assets as base64 `data:` URIs (read file →
  `data:<mime>;base64,...`). `resolveAssetUrls()` in `lib/render/puppeteer.ts`
  is the shared resolver; every render path (registry render, batch, and the
  editor `test-render` route) must run variables through it. Never reintroduce
  `file://` rewriting.
- The resolver reads files from `public/` based on variable values that can come
  from request input, so it guards against `../` path traversal (resolved path
  must stay under `<root>/public`). Keep that guard if you touch it.

## Debugging gotchas

- The CE Next app runs under basePath `/ce` (port 3000). Content-item thumbnails
  use root-relative `/generated/batch_*/...png` paths that are served by the MAIN
  Express app (port 5000), NOT by CE. So hitting CE directly on :3000 makes those
  images 404 — that's a proxy/basePath artifact of direct-port testing, not a bug.
  Test through the proxy (:5000 / the preview) where they return 200.

- A transient React "Invalid hook call / more than one copy of React" in the
  browser console after editing a hooks-based client component is usually a Next
  dev Fast-Refresh (HMR) artifact, not a real duplicate-React bug. Confirm with
  `npm ls react` (should be deduped) and a clean workflow restart — it clears.
