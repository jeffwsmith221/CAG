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

## persistBatch dedupes by (platform, language, templateId, scheduledFor)
Branches sharing all four collapse into ONE ContentItem (first wins). `scheduledFor` (from `meta.schedule.publishAt`) is in the key specifically so multi-stage sequences that reuse a templateId at different times survive — e.g. matchday `instagram/score-update` in both kickoff-live and live-events, `instagram/square-stat` in opponent-preview and stat-of-match. **Why:** without the time component those distinct stages (and their separate publish times) silently merged into one post. **How to apply:** any two branches that must persist separately need to differ in at least one of the four key fields; same template + same publish time still collapses.

## HTMLTemplate is authoritative for platform/format
`CopyAgent` always stamps `ctx.platform` (config.platform, default `instagram`). `HTMLTemplate` then **overrides** platform/format from `TEMPLATE_REGISTRY[templateId]` (unconditionally, not `if (!out.platform)`). **Why:** the per-activity graph pattern is CopyAgent → one HTMLTemplate per channel; if the template didn't override, every branch kept the instagram default and the per-channel fan-out collapsed. Safe because templates are platform-specific. **How to apply:** to fan out across channels in an unattended (cron/webhook) run, give each channel its own HTMLTemplate node — don't rely on run-input platform fan-out, which only happens when the run modal passes `platforms`. Note copy text is still generated once with the CopyAgent platform's constraints and shared across template branches (platform-tailored copy would need platform set before CopyAgent).

## Sequence stages schedule relative to kickoff at RUN time
Scheduler supports `config.offsetMin` (minutes relative to kickoff; negative = before). Kickoff is resolved by the webhook trigger at run time: run-input `kickoff` → node `config.kickoff` → rolling default `now + config.leadMinutes` (default 7d). **Why:** baking absolute `Scheduler.at` timestamps at seed time meant re-running after the window scheduled stages into the past (→ immediate publish, broken timeline). **How to apply:** never bake absolute fixture-relative timestamps in seed; use `offsetMin` + a `leadMinutes` on the trigger that exceeds the most-negative offset so every pre-event stage stays in the future.
