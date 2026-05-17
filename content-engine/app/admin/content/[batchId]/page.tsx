import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { AdminShell } from "@/components/admin/shell";
import { BatchDetail } from "./batch-detail";

export const dynamic = "force-dynamic";

export default async function BatchDetailPage({ params }: { params: { batchId: string } }) {
  const [batch, pendingApprovals] = await Promise.all([
    prisma.contentBatch.findUnique({
      where: { id: params.batchId },
      include: { items: { orderBy: { createdAt: "asc" } } },
    }),
    prisma.contentItem.count({ where: { status: "ready" } }),
  ]);

  if (!batch) return notFound();

  const serialized = {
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
      createdAt: i.createdAt.toISOString(),
    })),
  };

  return (
    <AdminShell pendingApprovals={pendingApprovals}>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="mb-4 text-xs">
          <Link href="/admin/content" className="text-white/50 hover:text-white">
            ← All batches
          </Link>
        </div>
        <BatchDetail batch={serialized} />
      </main>
    </AdminShell>
  );
}
