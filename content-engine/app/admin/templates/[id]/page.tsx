import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { TEMPLATE_REGISTRY } from "@/lib/render/puppeteer";
import { AdminShell } from "@/components/admin/shell";
import { TemplateEditor } from "./template-editor";

export const dynamic = "force-dynamic";

export default async function TemplateDetailPage({ params }: { params: { id: string } }) {
  const id = decodeURIComponent(params.id).replace(/__/g, "/");
  if (!TEMPLATE_REGISTRY[id]) return notFound();
  const pendingApprovals = await prisma.contentItem.count({ where: { status: "ready" } });
  return (
    <AdminShell pendingApprovals={pendingApprovals}>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="mb-4 text-xs">
          <Link href="/admin/templates" className="text-white/50 hover:text-white">
            ← All templates
          </Link>
        </div>
        <TemplateEditor templateId={id} />
      </main>
    </AdminShell>
  );
}
