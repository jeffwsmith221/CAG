---
name: Workflow editor node shape (React Flow / @xyflow)
description: Programmatically-created Workflow rows must give every node a position {x,y} or the editor hard-crashes.
---

The visual workflow editor (`/admin/workflows/[id]`) renders stored nodes directly through `@xyflow/react`. Each node MUST be `{ id, type, position: { x:number, y:number }, data: { label, config } }`.

If a node is missing `position`, React Flow throws `TypeError: Cannot read properties of undefined (reading 'x')` in `getNodePositionWithOrigin` → `adoptUserNodes`, which takes down the whole editor page (NotFoundErrorBoundary). The list page survives but any attempt to open that workflow crashes.

**Why:** The store/loader passes DB nodes to React Flow with no defensive defaulting of `position`. The orchestrator/runtime only needs `id`/`type`/`data.config`, so a workflow row created for a backend run (e.g. a live integration test) executes fine but is un-openable in the UI.

**How to apply:** Whenever you insert/patch a Workflow row outside the UI, lay nodes out left-to-right (`x: 80 + i*240, y: 160`) and set `data.label` from `lib/workflow/node-schemas.ts`. After any such write, audit all rows for nodes missing `position` before considering it done.
