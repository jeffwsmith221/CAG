---
name: Video motion presets (Content Engine)
description: Where the typed video preset library lives and the rules that keep it consistent with the video pipeline.
---

# Video motion preset library

The named, typed catalogue of video "motion presets" lives in
`content-engine/lib/content/videoPresets.ts` (intent → aspect set, style,
motion, camera, start-image source, duration, platforms, copy/CTA).

## Rules that must hold

- **Presets are resolved in the node handlers, never inside `engineerVideoPrompt`.**
  `engineerVideoPrompt` (lib/agents/videoPromptAgent.ts) stays a PURE function.
  `videoPromptInputForPreset()` maps a preset onto its input; handlers then let
  node config override individual fields.
  **Why:** keeps the prompt engine deterministic/testable and avoids a circular
  import (videoPresets imports only TYPES from the prompt/image agents).

- **One video clip per workflow** (uses `preset.aspects[0]`). The preset library
  declares full aspect sets, but seeding more than one Seedance node per workflow
  risks persistBatch dedupe collisions.
  **Why:** video items have `templateId=""`, so multiple identical video stages
  in one batch could collapse. The smoke test exercises ALL aspects; the seed
  uses only the primary.

- **Seedance stub path is `/sample-assets/seedance-stubs/<folder>/<style>.mp4`.**
  Aspect→folder: `1:1`→square, `9:16`→portrait, `16:9`→wide. Filename = style
  (cinematic|kinetic|documentary). Presets only use cinematic/kinetic.

## How it's wired

`prisma/seed.ts` maps activities/bundles to preset ids and appends a
self-contained chain `Copy → ImagePromptAgent → HiggsfieldImage →
VideoPromptAgent → SeedanceVideo` via `appendVideoStage()`. The terminal
SeedanceVideo node is added to the workflow's render terminals so the clip flows
through the same gate/scheduler path and surfaces a stored `videoPath` in batch
review.

Verify with `scripts/video-presets-smoke.ts` (no OpenAI; runs in stub mode).
Full workflow runs hit CopyAgent (real OpenAI, slow) — verify the video path
with image/video-only chains instead.
