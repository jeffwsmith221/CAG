/**
 * Manual composer support.
 *
 * ContentItems require a ContentBatch (→ WorkflowRun → Workflow). Items
 * created by hand from the calendar composer (or committed from a publishing
 * plan) don't come from a real workflow run, so we lazily provision a single
 * "Manual / Composer" workflow + run + batch and hang manual items off it.
 */

import { prisma } from "@/lib/db";

const MANUAL_WORKFLOW_NAME = "Manual / Composer";

let cachedBatchId: string | null = null;

/** Ensure the singleton manual batch exists; return its id. */
export async function ensureManualBatch(): Promise<string> {
  if (cachedBatchId) {
    const existing = await prisma.contentBatch.findUnique({ where: { id: cachedBatchId } });
    if (existing) return cachedBatchId;
    cachedBatchId = null;
  }

  let workflow = await prisma.workflow.findFirst({
    where: { name: MANUAL_WORKFLOW_NAME },
  });
  if (!workflow) {
    workflow = await prisma.workflow.create({
      data: {
        name: MANUAL_WORKFLOW_NAME,
        description: "Holds manually composed and plan-committed content items.",
        nodes: "[]",
        edges: "[]",
        trigger: "manual",
        isActive: false,
      },
    });
  }

  let run = await prisma.workflowRun.findFirst({
    where: { workflowId: workflow.id, inputHash: "manual-composer" },
    include: { contentBatch: true },
  });
  if (!run) {
    run = await prisma.workflowRun.create({
      data: {
        workflowId: workflow.id,
        status: "completed",
        input: "{}",
        inputHash: "manual-composer",
        completedAt: new Date(),
      },
      include: { contentBatch: true },
    });
  }

  let batch = run.contentBatch;
  if (!batch) {
    batch = await prisma.contentBatch.create({
      data: {
        runId: run.id,
        concept: "Manual / Composer",
        language: "both",
        status: "approved",
      },
    });
  }

  cachedBatchId = batch.id;
  return batch.id;
}
