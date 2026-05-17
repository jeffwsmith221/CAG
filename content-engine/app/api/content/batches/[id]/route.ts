import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const batch = await prisma.contentBatch.findUnique({
      where: { id: params.id },
      include: {
        items: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!batch) return fail("batch_not_found", `Batch ${params.id} not found`, 404);

    return ok({
      id: batch.id,
      runId: batch.runId,
      concept: batch.concept,
      language: batch.language,
      status: batch.status,
      createdAt: batch.createdAt.toISOString(),
      items: batch.items.map((i) => ({
        id: i.id,
        platform: i.platform,
        format: i.format,
        language: i.language,
        templateId: i.templateId,
        copyText: i.copyText,
        hashtags: i.hashtags,
        imagePath: i.imagePath,
        videoPath: i.videoPath,
        status: i.status,
        publishedAt: i.publishedAt?.toISOString() ?? null,
        scheduledFor: i.scheduledFor?.toISOString() ?? null,
        metadata: safeJson(i.metadata),
        createdAt: i.createdAt.toISOString(),
      })),
    });
  } catch (e) {
    return fail("batch_get_failed", (e as Error).message, 500);
  }
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = await req.json().catch(() => ({}));
    const data: { status?: string } = {};
    if (typeof body.status === "string") data.status = body.status;
    const updated = await prisma.contentBatch.update({
      where: { id: params.id },
      data,
    });
    return ok({ id: updated.id, status: updated.status });
  } catch (e) {
    return fail("batch_update_failed", (e as Error).message, 500);
  }
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}
