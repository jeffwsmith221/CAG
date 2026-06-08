import Link from "next/link";
import { prisma } from "@/lib/db";
import { AdminShell } from "@/components/admin/shell";
import { CrossPlatformPreview } from "./cross-platform";

export const dynamic = "force-dynamic";

export default async function CrossPlatformPreviewPage() {
  const pendingApprovals = await prisma.contentItem.count({ where: { status: "ready" } });
  return (
    <AdminShell pendingApprovals={pendingApprovals}>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="mb-4 text-xs">
          <Link href="/admin/templates" className="text-white/50 hover:text-white">
            ← All templates
          </Link>
        </div>
        <header className="mb-6">
          <div className="text-[11px] font-bold uppercase tracking-widest text-white/50">
            Library
          </div>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Cross-platform preview</h1>
          <p className="mt-1 text-sm text-white/60">
            Type one piece of content and render it across every platform template at
            once, so you can check it looks right everywhere before publishing.
          </p>
        </header>
        <CrossPlatformPreview />
      </main>
    </AdminShell>
  );
}
