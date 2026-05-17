import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";
import {
  executeWorkflow,
  hashRunInput,
  type RunInput,
  type WorkflowGraphEdge,
  type WorkflowGraphNode,
} from "@/lib/agents/orchestrator";
import type { Language, Platform } from "@/lib/agents/brandVoice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_PLATFORMS: Platform[] = [
  "instagram",
  "tiktok",
  "facebook",
  "x",
  "weibo",
  "email",
  "video",
];
const VALID_LANGUAGES: Language[] = ["en", "it"];

function parseJsonArray(raw: string): unknown[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

interface StartRunBody {
  concept?: unknown;
  platforms?: unknown;
  languages?: unknown;
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  let body: StartRunBody = {};
  try {
    body = (await req.json()) as StartRunBody;
  } catch {
    /* fall through — concept missing will be caught below */
  }

  const concept = typeof body.concept === "string" ? body.concept.trim() : "";
  if (!concept) {
    return fail("missing_concept", "concept is required", 400);
  }
  const platforms = Array.isArray(body.platforms)
    ? (body.platforms.filter(
        (p): p is Platform =>
          typeof p === "string" && VALID_PLATFORMS.includes(p as Platform),
      ) as Platform[])
    : undefined;
  const languages = Array.isArray(body.languages)
    ? (body.languages.filter(
        (l): l is Language =>
          typeof l === "string" && VALID_LANGUAGES.includes(l as Language),
      ) as Language[])
    : undefined;

  const wf = await prisma.workflow.findUnique({ where: { id: params.id } });
  if (!wf) return fail("workflow_not_found", `Workflow ${params.id} not found`, 404);

  const runInput: RunInput = { concept, platforms, languages };
  const inputHash = hashRunInput(params.id, runInput);

  // Idempotency contract:
  //   - running / completed / awaiting_approval → hand back the existing run
  //     (the work is in flight or already produced output; re-running would
  //     duplicate it).
  //   - failed / cancelled → allow a retry. We clear the previous row's
  //     inputHash so the unique(workflowId, inputHash) index is free for the
  //     new run. The old row is kept for audit/log history.
  const existing = await prisma.workflowRun.findFirst({
    where: { workflowId: params.id, inputHash },
    orderBy: { startedAt: "desc" },
  });
  if (existing) {
    if (
      existing.status === "running" ||
      existing.status === "completed" ||
      existing.status === "awaiting_approval"
    ) {
      return ok({
        runId: existing.id,
        status: existing.status,
        deduplicated: true,
      });
    }
    // failed / cancelled → free up the unique slot so the retry can claim it.
    await prisma.workflowRun.update({
      where: { id: existing.id },
      data: { inputHash: null },
    });
  }

  const nodes = parseJsonArray(wf.nodes) as WorkflowGraphNode[];
  const edges = parseJsonArray(wf.edges) as WorkflowGraphEdge[];

  let run;
  try {
    run = await prisma.workflowRun.create({
      data: {
        workflowId: wf.id,
        status: "running",
        input: JSON.stringify(runInput),
        inputHash,
      },
    });
  } catch (e) {
    // Race-safe fallback: another request claimed the same (workflowId,
    // inputHash) between our SELECT and our INSERT. Return whatever row now
    // owns that hash rather than 500ing.
    const code = (e as { code?: string })?.code;
    if (code === "P2002") {
      const winner = await prisma.workflowRun.findFirst({
        where: { workflowId: params.id, inputHash },
        orderBy: { startedAt: "desc" },
      });
      if (winner) {
        return ok({
          runId: winner.id,
          status: winner.status,
          deduplicated: true,
        });
      }
    }
    throw e;
  }

  // Kick off async — we deliberately do NOT await so the HTTP response
  // returns immediately. The SSE endpoint is how the client watches progress.
  void executeWorkflow(
    { id: wf.id, name: wf.name, nodes, edges },
    runInput,
    { runId: run.id },
  ).catch(async (err) => {
    // Last-ditch safety net: handlers shouldn't ever throw past the
    // orchestrator, but if something explodes synchronously while building
    // the graph, mark the run failed so it doesn't linger as "running".
    await prisma.workflowRun
      .update({
        where: { id: run.id },
        data: {
          status: "failed",
          completedAt: new Date(),
          output: JSON.stringify({ error: (err as Error).message }),
        },
      })
      .catch(() => {});
  });

  return ok({ runId: run.id, status: "running", deduplicated: false }, { status: 201 });
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const runs = await prisma.workflowRun.findMany({
    where: { workflowId: params.id },
    orderBy: { startedAt: "desc" },
    take: 20,
  });
  return ok(
    runs.map((r) => ({
      id: r.id,
      status: r.status,
      startedAt: r.startedAt.toISOString(),
      completedAt: r.completedAt?.toISOString() ?? null,
    })),
  );
}
