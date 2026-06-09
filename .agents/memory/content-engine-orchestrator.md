---
name: Content Engine orchestrator constraints
description: Non-obvious workflow-graph rules for building/seeding Content Engine workflows (pause behavior, approval gating, persistence dedupe).
---

# Content Engine orchestrator constraints

Hard-won rules when authoring workflow graphs (seed.ts) for the Cagliari Content Engine. These are behavioral contracts of `lib/agents/orchestrator.ts` + `handlers.ts` + `scheduleWorker.ts`, not visible from a single file.

## ApprovalGate pauses break AFTER the current topological level
`ApprovalGate` throws `WorkflowPause`; the orchestrator runs each level with `Promise.all`, sets `paused=true`, then breaks BEFORE the next level. Consequences:
- **Never put an ApprovalGate and a deeper Publish/Scheduler in the same workflow** — the deeper node is skipped when the gate pauses, silently dropping publishes on sibling branches.
- For mixed auto/review fan-outs (e.g. the matchday sequence), put ALL stage terminals at the **same depth** (auto stage → `Scheduler`, review stage → `ApprovalGate`). Same-level siblings still run before the pause-break, so auto schedulers fire while review gates hold.

**How to apply:** single-stage workflows = gate XOR (scheduler+publish). Multi-stage sequences = every terminal at identical depth.

## Approval is enforced by absence of `scheduledFor`, not by status alone
`scheduleWorker` only publishes items with `status in (approved, ready)` AND `scheduledFor != null`. Gated branches never reach a `Scheduler`, so their items persist as `ready` with `scheduledFor = null` → worker skips them → human approval required. Auto branches go through a `Scheduler` (immediate → inline Publish, or schedule → worker publishes when due).

## persistBatch dedupes by (platform, language, templateId)
Two branches sharing the same platform+language+templateId collapse into ONE ContentItem (first wins). This bites multi-stage sequences that reuse a templateId across stages (e.g. matchday `instagram/score-update` in both kickoff-live and live-events, `instagram/square-stat` in opponent-preview and stat-of-match) — the later stage's item and its distinct schedule time are lost. Fixing requires changing the dedupe key (orchestrator-wide, risky) — treat as separate work.

## CopyAgent sets platform before HTMLTemplate can
`CopyAgent` always sets `ctx.platform` (config.platform, default `instagram`). `HTMLTemplate` only fills platform `if (!out.platform)`, so it never overrides. Result: every item gets `platform=instagram` regardless of channel; the true platform lives only in `templateId`. To get correct per-channel platforms you'd need a PlatformSplitter or per-branch platform config (existing bundles don't bother).
