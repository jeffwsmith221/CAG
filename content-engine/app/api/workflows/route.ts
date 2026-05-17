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

export async function GET() {
  try {
    const rows = await prisma.workflow.findMany({
      orderBy: { updatedAt: "desc" },
    });
    return ok(rows.map(serialize));
  } catch (e) {
    return fail("workflow_list_failed", (e as Error).message, 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : "Untitled Workflow";
    const description = typeof body.description === "string" ? body.description : null;
    const trigger = typeof body.trigger === "string" ? body.trigger : "manual";
    const schedule = typeof body.schedule === "string" ? body.schedule : null;
    const isActive = typeof body.isActive === "boolean" ? body.isActive : true;
    const nodes = Array.isArray(body.nodes) ? body.nodes : [];
    const edges = Array.isArray(body.edges) ? body.edges : [];

    const wf = await prisma.workflow.create({
      data: {
        name,
        description: description ?? undefined,
        trigger,
        schedule: schedule ?? undefined,
        isActive,
        nodes: JSON.stringify(nodes),
        edges: JSON.stringify(edges),
      },
    });
    return ok(serialize(wf), { status: 201 });
  } catch (e) {
    return fail("workflow_create_failed", (e as Error).message, 500);
  }
}
