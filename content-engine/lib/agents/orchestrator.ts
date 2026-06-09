import { createHash } from "crypto";
import { prisma } from "@/lib/db";
import { runEventBus, cancelRegistry, type RunEvent } from "./eventBus";
import {
  WorkflowPause,
  nodeHandlers,
  type BranchContext,
  type NodeType,
} from "./handlers";
import type { Language, Platform } from "@/lib/agents/brandVoice";

export interface WorkflowGraphNode {
  id: string;
  type: string;
  data?: { label?: string; config?: Record<string, unknown> };
}
export interface WorkflowGraphEdge {
  id: string;
  source: string;
  target: string;
}

export interface WorkflowRecordInput {
  id: string;
  name: string;
  nodes: WorkflowGraphNode[];
  edges: WorkflowGraphEdge[];
}

export interface RunInput {
  concept: string;
  platforms?: Platform[];
  languages?: Language[];
  /**
   * Optional fixture/anchor timestamp (ISO) for sequence-style workflows. The
   * webhook trigger reads this so downstream Schedulers can place stages
   * relative to a real kickoff; when omitted the trigger falls back to a
   * rolling default so re-runs always schedule into the future.
   */
  kickoff?: string;
}

export interface RunLogEntry {
  at: string;
  type: string;
  nodeId?: string;
  nodeType?: string;
  message?: string;
  data?: unknown;
}

/**
 * Compute a deterministic hash of a run input so we can dedupe back-to-back
 * "Run" clicks with identical params. Order of platforms/languages does not
 * affect the hash; whitespace in the concept is normalized.
 */
export function hashRunInput(workflowId: string, input: RunInput): string {
  const normalized = {
    workflowId,
    concept: input.concept.trim().replace(/\s+/g, " ").toLowerCase(),
    platforms: [...(input.platforms ?? [])].sort(),
    languages: [...(input.languages ?? [])].sort(),
  };
  return createHash("sha1").update(JSON.stringify(normalized)).digest("hex");
}

/**
 * Topological sort with cycle detection. Returns null if a cycle is found.
 */
function topoSort(
  nodes: WorkflowGraphNode[],
  edges: WorkflowGraphEdge[],
): string[] | null {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of edges) {
    if (!inDegree.has(e.source) || !inDegree.has(e.target)) continue;
    adj.get(e.source)!.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }
  const queue: string[] = [];
  for (const [id, deg] of inDegree) if (deg === 0) queue.push(id);
  const out: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    out.push(id);
    for (const next of adj.get(id) ?? []) {
      const d = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, d);
      if (d === 0) queue.push(next);
    }
  }
  return out.length === nodes.length ? out : null;
}

export interface ExecuteOptions {
  /**
   * Optional pre-created runId. When provided, the orchestrator assumes the
   * caller already inserted the WorkflowRun row (status=running) and just
   * drives it to a terminal state. When omitted, the orchestrator creates
   * the run itself — matching the task's `executeWorkflow(workflow, input)`
   * contract.
   */
  runId?: string;
  /** Optional input hash to persist on the WorkflowRun row when self-creating. */
  inputHash?: string;
}

export interface ExecuteOutcome {
  runId: string;
  status:
    | "completed"
    | "failed"
    | "awaiting_approval"
    | "cancelled";
  contentBatchId?: string;
  itemsCreated: number;
  error?: string;
}

/**
 * Per-run write queue: serializes log appends so two concurrent handlers
 * (level-parallel execution) can never read-modify-write over each other.
 * Each `pushLog` call chains onto the previous one for the same runId and
 * is awaited before the next append runs. The bus emit still happens
 * inside the chain so SSE event order matches what's in the DB.
 */
const logChains = new Map<string, Promise<unknown>>();

export async function pushLog(
  runId: string,
  event: Omit<RunLogEntry, "at"> & { type: RunEvent["type"] },
): Promise<void> {
  const entry: RunLogEntry = { ...event, at: new Date().toISOString() };
  const prev = logChains.get(runId) ?? Promise.resolve();
  const next = prev
    .catch(() => {}) // never let a previous failure block the chain
    .then(async () => {
      const row = await prisma.workflowRun.findUnique({
        where: { id: runId },
        select: { logs: true },
      });
      let logs: RunLogEntry[] = [];
      if (row?.logs) {
        try {
          const parsed = JSON.parse(row.logs);
          if (Array.isArray(parsed)) logs = parsed;
        } catch {}
      }
      logs.push(entry);
      await prisma.workflowRun.update({
        where: { id: runId },
        data: { logs: JSON.stringify(logs) },
      });
      runEventBus.emit({
        type: event.type,
        runId,
        at: entry.at,
        nodeId: event.nodeId,
        nodeType: event.nodeType,
        message: event.message,
        data: event.data,
      });
    });
  logChains.set(runId, next);
  // Drop the chain entry once it settles so we don't leak per-run promises.
  next.finally(() => {
    if (logChains.get(runId) === next) logChains.delete(runId);
  });
  return next;
}

/**
 * Persist the final ContentItems from all leaf branches that produced both
 * copy and either an imagePath or html. Returns the count of items created.
 */
async function persistBatch(
  runId: string,
  batchId: string,
  input: RunInput,
  finalContexts: BranchContext[],
): Promise<number> {
  // Filter to contexts that actually produced a deliverable. A branch counts
  // as deliverable if it produced any rendered asset (image / html / video).
  // Copy is no longer mandatory — video-only chains (ImagePromptAgent →
  // HiggsfieldImage → VideoPromptAgent → SeedanceVideo) skip CopyAgent
  // entirely and must still persist as ContentItems so the admin review UI
  // can show them.
  const deliverable = finalContexts.filter(
    (c) => c.imagePath || c.html || c.videoPath,
  );
  if (deliverable.length === 0) return 0;

  // De-dupe by (platform, language, templateId, scheduledFor) so identical
  // branches that converge don't create duplicate items — while still keeping
  // distinct stages of a connected sequence that happen to reuse a templateId
  // (e.g. two matchday stages both rendering "instagram/score-update" at
  // different kickoff offsets). The publish time disambiguates them.
  const seen = new Set<string>();
  const unique: BranchContext[] = [];
  for (const c of deliverable) {
    const sched = c.meta.schedule as { publishAt?: string | null } | undefined;
    const when = sched?.publishAt ?? "";
    const key = `${c.platform ?? "?"}|${c.language ?? "?"}|${c.templateId ?? "?"}|${when}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(c);
  }

  const inferredLanguage =
    input.languages && input.languages.length === 1
      ? input.languages[0]
      : "both";

  await prisma.contentBatch.create({
    data: {
      id: batchId,
      runId,
      concept: input.concept,
      language: inferredLanguage,
      status: "draft",
      items: {
        create: unique.map((c) => {
          // If a Scheduler ran upstream and produced an absolute publishAt,
          // copy it into the column so the schedule worker + admin calendar
          // can see it. Past timestamps still count — the worker will pick
          // them up on the next tick.
          let scheduledFor: Date | null = null;
          const sched = c.meta.schedule as
            | { mode?: string; publishAt?: string | null }
            | undefined;
          if (sched?.publishAt) {
            const d = new Date(sched.publishAt);
            if (!Number.isNaN(d.getTime())) scheduledFor = d;
          }
          // If a Publish handler already ran inline, capture its result and
          // mark the item as published immediately.
          const publish = c.meta.publish as Record<string, unknown> | undefined;
          const wasPublished =
            publish &&
            typeof publish === "object" &&
            "postId" in publish &&
            typeof publish.postId === "string";
          return {
            platform: c.platform ?? "instagram",
            format: c.format ?? "square",
            language: c.language ?? "en",
            templateId: c.templateId ?? "",
            copyText: c.copy?.caption ?? c.copy?.bodyText ?? "",
            hashtags: (c.copy?.hashtags ?? []).join(" "),
            htmlContent: c.html ?? "",
            imagePath: c.imagePath ?? null,
            videoPath: c.videoPath ?? null,
            videoJobId: c.videoJobId ?? null,
            status: wasPublished ? "published" : "ready",
            publishedAt: wasPublished && publish && "publishedAt" in publish
              ? new Date(String(publish.publishedAt))
              : null,
            scheduledFor,
            metadata: JSON.stringify({
              copy: c.copy,
              variables: c.variables,
              agentCalls: c.agentCalls,
              ...c.meta,
              publish: publish
                ? { [c.platform ?? "instagram"]: publish }
                : undefined,
            }),
          };
        }),
      },
    },
  });

  return unique.length;
}

/**
 * Execute a workflow end-to-end. If `opts.runId` is provided the caller
 * already inserted the WorkflowRun row; otherwise this function creates one
 * itself so callers can use the simpler `executeWorkflow(workflow, input)`
 * form. Events are streamed on the run event bus; the function returns the
 * final outcome once the run reaches a terminal state.
 */
export async function executeWorkflow(
  workflow: WorkflowRecordInput,
  input: RunInput,
  opts: ExecuteOptions = {},
): Promise<ExecuteOutcome> {
  let runId = opts.runId;
  if (!runId) {
    const created = await prisma.workflowRun.create({
      data: {
        workflowId: workflow.id,
        status: "running",
        input: JSON.stringify(input),
        inputHash: opts.inputHash ?? hashRunInput(workflow.id, input),
      },
    });
    runId = created.id;
  }
  const batchId = `batch_${runId}`;

  await pushLog(runId, {
    type: "run.start",
    message: `Run started for workflow "${workflow.name}"`,
    data: { input },
  });

  const order = topoSort(workflow.nodes, workflow.edges);
  if (!order) {
    await pushLog(runId, {
      type: "run.failed",
      message: "Workflow graph contains a cycle",
    });
    await prisma.workflowRun.update({
      where: { id: runId },
      data: { status: "failed", completedAt: new Date() },
    });
    return { runId, status: "failed", itemsCreated: 0, error: "cycle_detected" };
  }

  // Build incoming-edge index so each node can collect its inputs.
  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  for (const n of workflow.nodes) {
    incoming.set(n.id, []);
    outgoing.set(n.id, []);
  }
  for (const e of workflow.edges) {
    if (incoming.has(e.target)) incoming.get(e.target)!.push(e.source);
    if (outgoing.has(e.source)) outgoing.get(e.source)!.push(e.target);
  }

  // Per-node accumulated output contexts.
  const nodeOutputs = new Map<string, BranchContext[]>();
  // Track which nodes errored so we can skip dependents safely.
  const erroredNodes = new Set<string>();

  // Build seed contexts from the run input. Platform and language
  // selections from the run modal are AUTHORITATIVE: we fan out the seed
  // into one context per (platform × language) combination so handlers
  // never have to fall back to node-level config defaults. This guarantees
  // every requested target gets generated even if the workflow author
  // didn't manually wire splitters in front of CopyAgent.
  const seedPlatforms: (Platform | undefined)[] = input.platforms && input.platforms.length
    ? input.platforms
    : [undefined];
  const seedLanguages: (Language | undefined)[] = input.languages && input.languages.length
    ? input.languages
    : [undefined];
  const runMeta = {
    runInput: {
      platforms: input.platforms ?? [],
      languages: input.languages ?? [],
      ...(input.kickoff ? { kickoff: input.kickoff } : {}),
    },
  };
  const seedContexts: BranchContext[] = [];
  for (const p of seedPlatforms) {
    for (const l of seedLanguages) {
      seedContexts.push({
        concept: input.concept,
        platform: p,
        language: l,
        variables: {
          CONCEPT: input.concept,
          ...(l ? { LANGUAGE: l } : {}),
        },
        agentCalls: [],
        meta: { ...runMeta },
      });
    }
  }

  let paused = false;
  let cancelled = false;
  let firstError: string | null = null;
  let anyHandlerFailed = false; // distinct from missing-handler / cascade-skips

  // Group nodes by topological depth so that all nodes whose dependencies
  // have already been satisfied execute concurrently with `Promise.all`.
  // This is the "parallel where the graph allows" semantics described in the
  // task: a CopyAgent + an ImagePromptAgent both hanging off the same trigger
  // run in parallel; a downstream HTMLTemplate waits for both.
  const depth = new Map<string, number>();
  for (const nodeId of order) {
    const srcs = incoming.get(nodeId) ?? [];
    const d = srcs.length === 0 ? 0 : Math.max(...srcs.map((s) => depth.get(s) ?? 0)) + 1;
    depth.set(nodeId, d);
  }
  const levels: string[][] = [];
  for (const nodeId of order) {
    const d = depth.get(nodeId) ?? 0;
    if (!levels[d]) levels[d] = [];
    levels[d].push(nodeId);
  }

  const runOneNode = async (nodeId: string): Promise<void> => {
    const node = workflow.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const handler = nodeHandlers[node.type as NodeType];
    if (!handler) {
      await pushLog(runId!, {
        type: "node.error",
        nodeId,
        nodeType: node.type,
        message: `No handler registered for node type "${node.type}"`,
      });
      erroredNodes.add(nodeId);
      return;
    }

    const sources = incoming.get(nodeId) ?? [];
    if (sources.some((s) => erroredNodes.has(s))) {
      erroredNodes.add(nodeId);
      await pushLog(runId!, {
        type: "node.error",
        nodeId,
        nodeType: node.type,
        message: "Skipped because an upstream node failed",
      });
      return;
    }

    let inputs: BranchContext[] = [];
    if (sources.length === 0) {
      inputs = seedContexts.map((c) => ({
        ...c,
        variables: { ...c.variables },
        agentCalls: [...c.agentCalls],
        meta: { ...c.meta },
      }));
    } else {
      for (const s of sources) {
        const ups = nodeOutputs.get(s) ?? [];
        inputs.push(...ups);
      }
    }
    if (inputs.length === 0) {
      await pushLog(runId!, {
        type: "node.start",
        nodeId,
        nodeType: node.type,
        message: `${node.type}: no inputs, skipping`,
      });
      nodeOutputs.set(nodeId, []);
      return;
    }

    await pushLog(runId!, {
      type: "node.start",
      nodeId,
      nodeType: node.type,
      message: `${node.type} starting (${inputs.length} branch${inputs.length === 1 ? "" : "es"})`,
    });
    const startedAt = Date.now();
    const config =
      (node.data?.config as Record<string, unknown> | undefined) ?? {};

    try {
      const out = await handler({
        runId: runId!,
        batchId,
        nodeId,
        nodeType: node.type as NodeType,
        config,
        inputs,
        log: (message, data) => {
          void pushLog(runId!, {
            type: "run.log",
            nodeId,
            nodeType: node.type,
            message,
            data,
          });
        },
      });
      nodeOutputs.set(nodeId, out);
      await pushLog(runId!, {
        type: "node.complete",
        nodeId,
        nodeType: node.type,
        message: `${node.type} produced ${out.length} branch${out.length === 1 ? "" : "es"} in ${Date.now() - startedAt}ms`,
      });
    } catch (err) {
      if (err instanceof WorkflowPause) {
        await pushLog(runId!, {
          type: "run.awaiting_approval",
          nodeId,
          nodeType: node.type,
          message: `Run paused at ${node.type}: ${err.reason}`,
        });
        paused = true;
        nodeOutputs.set(nodeId, inputs.map((i) => ({ ...i })));
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      firstError = firstError ?? msg;
      anyHandlerFailed = true;
      erroredNodes.add(nodeId);
      await pushLog(runId!, {
        type: "node.error",
        nodeId,
        nodeType: node.type,
        message: `${node.type} failed: ${msg}`,
      });
    }
  };

  for (const level of levels) {
    if (cancelled || paused) break;
    if (cancelRegistry.isCancelled(runId)) {
      cancelled = true;
      break;
    }
    if (!level || level.length === 0) continue;
    // Parallel fan-out: every node at this topological depth runs at the
    // same time. We `Promise.all` rather than `allSettled` because each
    // `runOneNode` already catches its own errors and records them into
    // `erroredNodes` / `firstError`; the outer promise never rejects.
    await Promise.all(level.map(runOneNode));
  }

  if (cancelRegistry.isCancelled(runId)) {
    cancelled = true;
    cancelRegistry.clear(runId);
  }

  // Collect final contexts: every node with no outgoing edges contributes its outputs.
  let finalContexts: BranchContext[] = [];
  for (const [nodeId, outs] of nodeOutputs) {
    if ((outgoing.get(nodeId) ?? []).length === 0) {
      finalContexts.push(...outs);
    }
  }
  // If for some reason nothing reached a leaf (e.g. every leaf errored), fall
  // back to all contexts so the run isn't completely empty.
  if (finalContexts.length === 0) {
    for (const outs of nodeOutputs.values()) finalContexts.push(...outs);
  }

  let itemsCreated = 0;
  let contentBatchId: string | undefined;
  let finalStatus: ExecuteOutcome["status"];
  if (cancelled) {
    finalStatus = "cancelled";
  } else if (paused) {
    finalStatus = "awaiting_approval";
  } else if (anyHandlerFailed) {
    // Any unhandled node-level error fails the entire run. Sibling branches
    // were still executed so partial outputs and logs are preserved, but the
    // run's terminal status must reflect that something didn't work — this
    // is what operators rely on to know a retry is needed.
    finalStatus = "failed";
  } else {
    finalStatus = "completed";
  }

  // Persist whatever deliverables we did produce, even on `failed` runs, so
  // operators can inspect the partial output. The batch is still labelled
  // by the run; ContentBatch carries no status of its own beyond `draft`.
  if (finalStatus !== "cancelled") {
    try {
      itemsCreated = await persistBatch(runId, batchId, input, finalContexts);
      if (itemsCreated > 0) contentBatchId = batchId;
    } catch (e) {
      await pushLog(runId, {
        type: "run.log",
        message: `Failed to persist content batch: ${(e as Error).message}`,
      });
    }
  }

  await prisma.workflowRun.update({
    where: { id: runId },
    data: {
      status: finalStatus,
      completedAt: new Date(),
      output: JSON.stringify({
        itemsCreated,
        contentBatchId,
        leafBranches: finalContexts.length,
        error: firstError,
      }),
    },
  });

  await pushLog(runId, {
    type:
      finalStatus === "completed"
        ? "run.complete"
        : finalStatus === "failed"
          ? "run.failed"
          : finalStatus === "cancelled"
            ? "run.cancelled"
            : "run.awaiting_approval",
    message:
      finalStatus === "completed"
        ? `Run complete — ${itemsCreated} content item${itemsCreated === 1 ? "" : "s"} produced`
        : `Run ended with status ${finalStatus}`,
    data: { itemsCreated, contentBatchId, error: firstError },
  });

  return {
    runId,
    status: finalStatus,
    contentBatchId,
    itemsCreated,
    error: firstError ?? undefined,
  };
}
