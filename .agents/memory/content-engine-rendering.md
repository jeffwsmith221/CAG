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
