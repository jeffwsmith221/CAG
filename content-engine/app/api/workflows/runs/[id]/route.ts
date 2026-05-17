import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";
import { cancelRegistry } from "@/lib/agents/eventBus";
import { pushLog } from "@/lib/agents/orchestrator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const run = await prisma.workflowRun.findUnique({
    where: { id: params.id },
    include: { contentBatch: { include: { items: true } } },
  });
  if (!run) return fail("run_not_found", `Run ${params.id} not found`, 404);
  let logs: unknown = [];
  try {
    logs = JSON.parse(run.logs ?? "[]");
  } catch {}
  let input: unknown = null;
  try {
    input = JSON.parse(run.input ?? "null");
  } catch {}
  let output: unknown = null;
  try {
    output = run.output ? JSON.parse(run.output) : null;
  } catch {}
  return ok({
    id: run.id,
    workflowId: run.workflowId,
    status: run.status,
    startedAt: run.startedAt.toISOString(),
    completedAt: run.completedAt?.toISOString() ?? null,
    input,
    output,
    logs,
    contentBatch: run.contentBatch
      ? {
          id: run.contentBatch.id,
          concept: run.contentBatch.concept,
          language: run.contentBatch.language,
          status: run.contentBatch.status,
          items: run.contentBatch.items.map((i) => ({
            id: i.id,
            platform: i.platform,
            format: i.format,
            language: i.language,
            templateId: i.templateId,
            imagePath: i.imagePath,
            videoPath: i.videoPath,
            status: i.status,
          })),
        }
      : null,
  });
}

/**
 * POST /api/workflows/runs/:id  with body `{ action: "cancel" }`
 *
 * Flips the in-memory cancellation flag and emits a `run.cancelled` event
 * once the orchestrator notices between nodes. (We don't synchronously
 * kill the run because handlers should finish atomically.)
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json().catch(() => ({}) as { action?: string });
  if (body?.action !== "cancel") {
    return fail("invalid_action", "Only { action: 'cancel' } is supported", 400);
  }
  const run = await prisma.workflowRun.findUnique({ where: { id: params.id } });
  if (!run) return fail("run_not_found", `Run ${params.id} not found`, 404);
  if (run.status !== "running") {
    return ok({ id: run.id, status: run.status, alreadyTerminal: true });
  }
  cancelRegistry.request(params.id);
  // Persist cancel intent immediately so the audit trail survives even if
  // the process dies before the orchestrator notices and emits the terminal
  // `run.cancelled` event. Goes through the serialized log queue so it
  // can't be clobbered by a concurrent node-level log write.
  await pushLog(params.id, {
    type: "run.log",
    message: "Cancellation requested by user",
  });
  return ok({ id: run.id, status: "cancelling" });
}
