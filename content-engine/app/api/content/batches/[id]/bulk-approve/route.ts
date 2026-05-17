import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const batch = await prisma.contentBatch.findUnique({
      where: { id: params.id },
      select: { id: true },
    });
    if (!batch) return fail("batch_not_found", `Batch ${params.id} not found`, 404);

    const result = await prisma.contentItem.updateMany({
      where: { batchId: params.id, status: { in: ["ready", "generating"] } },
      data: { status: "approved" },
    });
    await prisma.contentBatch.update({
      where: { id: params.id },
      data: { status: "approved" },
    });
    return ok({ updated: result.count });
  } catch (e) {
    return fail("bulk_approve_failed", (e as Error).message, 500);
  }
}
