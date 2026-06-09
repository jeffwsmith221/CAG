import cron, { type ScheduledTask } from "node-cron";
import { prisma } from "@/lib/db";
import {
  executeWorkflow,
  type WorkflowGraphEdge,
  type WorkflowGraphNode,
} from "@/lib/agents/orchestrator";
import { runResearchAgent, claimTopResearchConcept } from "@/lib/agents/researchAgent";

/**
 * Per-process registry of scheduled cron tasks keyed by workflowId. We keep
 * a reference to each `ScheduledTask` so subsequent re-registrations can
 * replace stale ones (e.g. when a workflow's `schedule` field is edited).
 */
const tasks = new Map<string, { task: ScheduledTask; expr: string }>();

interface SchedulableWorkflow {
  id: string;
  name: string;
  schedule: string;
  trigger: string;
}

/**
 * Run a single scheduled workflow tick. Research-triggered workflows first
 * generate fresh concepts and consume the top one as input; other triggers
 * use a default placeholder concept.
 *
 * Errors are swallowed (and logged) so a broken workflow can't crash the
 * Node process — the next tick will try again.
 */
async function tick(wf: SchedulableWorkflow): Promise<void> {
  try {
    const workflow = await prisma.workflow.findUnique({ where: { id: wf.id } });
    if (!workflow || !workflow.isActive) return;

    const nodes = parseNodes(workflow.nodes);
    const edges = parseEdges(workflow.edges);

    // Default concept: prefer a concept configured on the workflow's trigger
    // node so scheduled rotations generate on-topic content instead of a
    // generic placeholder. Research-triggered workflows override this below.
    let concept = "Scheduled run";
    const triggerNode = nodes.find((n) => n.type.startsWith("Trigger"));
    const triggerConcept = triggerNode?.data?.config?.concept;
    if (typeof triggerConcept === "string" && triggerConcept.trim()) {
      concept = triggerConcept.trim();
    }

    if (workflow.trigger === "research") {
      // Try the queue first, then top up if it's empty.
      let claimed = await claimTopResearchConcept();
      if (!claimed) {
        await runResearchAgent({ triggerSource: "scheduled" }).catch(() => null);
        claimed = await claimTopResearchConcept();
      }
      if (claimed) {
        concept = claimed.concept.topic;
      }
    }

    if (nodes.length === 0) {
      // eslint-disable-next-line no-console
      console.warn(`[cron] workflow ${wf.id} has no valid nodes; skipping tick`);
      return;
    }

    await executeWorkflow(
      { id: workflow.id, name: workflow.name, nodes, edges },
      { concept },
    );
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error(`[cron] workflow ${wf.id} failed:`, (e as Error).message);
  }
}

function parseNodes(raw: string): WorkflowGraphNode[] {
  const arr = safeJsonArray(raw);
  const out: WorkflowGraphNode[] = [];
  for (const n of arr) {
    if (!n || typeof n !== "object") continue;
    const obj = n as Record<string, unknown>;
    if (typeof obj.id !== "string" || typeof obj.type !== "string") continue;
    const data =
      obj.data && typeof obj.data === "object"
        ? (obj.data as Record<string, unknown>)
        : undefined;
    out.push({
      id: obj.id,
      type: obj.type,
      data: data
        ? {
            label: typeof data.label === "string" ? data.label : undefined,
            config:
              data.config && typeof data.config === "object"
                ? (data.config as Record<string, unknown>)
                : undefined,
          }
        : undefined,
    });
  }
  return out;
}

function parseEdges(raw: string): WorkflowGraphEdge[] {
  const arr = safeJsonArray(raw);
  const out: WorkflowGraphEdge[] = [];
  for (const e of arr) {
    if (!e || typeof e !== "object") continue;
    const obj = e as Record<string, unknown>;
    if (
      typeof obj.id !== "string" ||
      typeof obj.source !== "string" ||
      typeof obj.target !== "string"
    )
      continue;
    out.push({ id: obj.id, source: obj.source, target: obj.target });
  }
  return out;
}

function safeJsonArray(raw: string): unknown[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? (v as unknown[]) : [];
  } catch {
    return [];
  }
}

/**
 * Idempotently register all active workflows that have a valid cron schedule.
 * Re-callable: tasks that already exist with the same expression are left
 * alone; changed expressions are torn down and re-registered; workflows
 * that have lost their schedule are stopped.
 */
export async function registerSchedules(): Promise<{ registered: number; skipped: number }> {
  const rows = await prisma.workflow.findMany({
    where: { isActive: true, NOT: { schedule: null } },
    select: { id: true, name: true, schedule: true, trigger: true },
  });

  let registered = 0;
  let skipped = 0;
  const seen = new Set<string>();

  for (const wf of rows) {
    const expr = wf.schedule?.trim();
    if (!expr) {
      skipped += 1;
      continue;
    }
    if (!cron.validate(expr)) {
      // eslint-disable-next-line no-console
      console.warn(`[cron] workflow ${wf.id} skipped — invalid expression "${expr}"`);
      skipped += 1;
      continue;
    }
    seen.add(wf.id);
    const existing = tasks.get(wf.id);
    if (existing && existing.expr === expr) {
      // Already registered with the same expression — no-op.
      continue;
    }
    if (existing) existing.task.stop();
    const task = cron.schedule(
      expr,
      () => {
        void tick({ id: wf.id, name: wf.name, schedule: expr, trigger: wf.trigger });
      },
      { timezone: process.env.CRON_TIMEZONE || "Europe/Rome" },
    );
    tasks.set(wf.id, { task, expr });
    registered += 1;
  }

  // Stop any tasks whose workflow is no longer schedulable.
  for (const [id, entry] of [...tasks]) {
    if (!seen.has(id)) {
      entry.task.stop();
      tasks.delete(id);
    }
  }

  return { registered, skipped };
}

/** Stop everything (used in tests / graceful shutdown). */
export function stopAllSchedules(): void {
  for (const { task } of tasks.values()) task.stop();
  tasks.clear();
}

/** Lightweight snapshot for diagnostics. */
export function listSchedules(): Array<{ workflowId: string; expression: string }> {
  return [...tasks.entries()].map(([workflowId, { expr }]) => ({
    workflowId,
    expression: expr,
  }));
}

let bootstrapped = false;

/**
 * Called once at app start (from `instrumentation.ts`). Safe to call multiple
 * times — repeated calls re-sync the schedule registry instead of stacking.
 */
export async function bootstrapCron(): Promise<void> {
  if (bootstrapped) {
    await registerSchedules();
    return;
  }
  bootstrapped = true;
  try {
    const { registered, skipped } = await registerSchedules();
    // eslint-disable-next-line no-console
    console.log(`[cron] bootstrap complete — ${registered} registered, ${skipped} skipped`);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("[cron] bootstrap failed:", (e as Error).message);
  }
}
