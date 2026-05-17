import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";

export const dynamic = "force-dynamic";

function serialize(wf: {
  id: string;
  name: string;
  description: string | null;
  trigger: string;
  schedule: string | null;
  isActive: boolean;
  nodes: string;
  edges: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  let nodes: unknown = [];
  let edges: unknown = [];
  try {
    nodes = JSON.parse(wf.nodes);
  } catch {}
  try {
    edges = JSON.parse(wf.edges);
  } catch {}
  return {
    id: wf.id,
    name: wf.name,
    description: wf.description,
    trigger: wf.trigger,
    schedule: wf.schedule,
    isActive: wf.isActive,
    nodes,
    edges,
    createdAt: wf.createdAt.toISOString(),
    updatedAt: wf.updatedAt.toISOString(),
  };
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const wf = await prisma.workflow.findUnique({ where: { id: params.id } });
    if (!wf) return fail("workflow_not_found", `Workflow ${params.id} not found`, 404);
    return ok(serialize(wf));
  } catch (e) {
    return fail("workflow_get_failed", (e as Error).message, 500);
  }
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = await req.json().catch(() => ({}));
    const data: Record<string, unknown> = {};
    if (typeof body.name === "string") data.name = body.name;
    if (typeof body.description === "string" || body.description === null) data.description = body.description;
    if (typeof body.trigger === "string") data.trigger = body.trigger;
    if (typeof body.schedule === "string" || body.schedule === null) data.schedule = body.schedule;
    if (typeof body.isActive === "boolean") data.isActive = body.isActive;
    if (Array.isArray(body.nodes)) data.nodes = JSON.stringify(body.nodes);
    if (Array.isArray(body.edges)) data.edges = JSON.stringify(body.edges);

    const wf = await prisma.workflow.update({ where: { id: params.id }, data });
    return ok(serialize(wf));
  } catch (e) {
    return fail("workflow_update_failed", (e as Error).message, 500);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await prisma.workflowRun.deleteMany({ where: { workflowId: params.id } });
    await prisma.workflow.delete({ where: { id: params.id } });
    return ok({ id: params.id });
  } catch (e) {
    return fail("workflow_delete_failed", (e as Error).message, 500);
  }
}
