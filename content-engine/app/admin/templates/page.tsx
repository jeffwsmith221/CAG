import { prisma } from "@/lib/db";
import { AdminShell } from "@/components/admin/shell";
import { TemplateGrid } from "./template-grid";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  const pendingApprovals = await prisma.contentItem.count({ where: { status: "ready" } });
  return (
    <AdminShell pendingApprovals={pendingApprovals}>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6">
          <div className="text-[11px] font-bold uppercase tracking-widest text-white/50">
            Library
          </div>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Templates</h1>
          <p className="mt-1 text-sm text-white/60">
            Visual templates rendered by Puppeteer. Edit HTML and preview changes live.
          </p>
        </header>
        <TemplateGrid />
      </main>
    </AdminShell>
  );
}
