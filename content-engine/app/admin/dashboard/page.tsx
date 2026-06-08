import Link from "next/link";
import { prisma } from "@/lib/db";
import { AdminShell } from "@/components/admin/shell";
import { assetUrl } from "@/lib/asset-url";
import { DashboardActions } from "./dashboard-actions";

export const dynamic = "force-dynamic";

function startOfWeek(now = new Date()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return d;
}

export default async function DashboardPage() {
  const weekStart = startOfWeek();
  const [activeWorkflows, itemsThisWeek, pendingApprovals, recentBatches, runnableWorkflows] =
    await Promise.all([
      prisma.workflow.count({ where: { isActive: true } }),
      prisma.contentItem.count({ where: { createdAt: { gte: weekStart } } }),
      prisma.contentItem.count({ where: { status: "ready" } }),
      prisma.contentBatch.findMany({
        orderBy: { createdAt: "desc" },
        take: 6,
        include: {
          items: {
            select: { id: true, imagePath: true, videoPath: true, platform: true, status: true },
            take: 6,
          },
        },
      }),
      prisma.workflow.findMany({
        where: { isActive: true },
        orderBy: { updatedAt: "desc" },
        select: { id: true, name: true },
      }),
    ]);

  return (
    <AdminShell pendingApprovals={pendingApprovals}>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6 flex flex-col gap-3 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-widest text-white/50">
              Overview
            </div>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Dashboard</h1>
          </div>
          <DashboardActions workflows={runnableWorkflows} />
        </header>

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard label="Active workflows" value={activeWorkflows} href="/admin/workflows" />
          <StatCard label="Content this week" value={itemsThisWeek} href="/admin/content" />
          <StatCard
            label="Pending approval"
            value={pendingApprovals}
            href="/admin/content?itemStatus=ready"
            accent={pendingApprovals > 0}
          />
        </section>

        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-white/70">
              Recent batches
            </h2>
            <Link href="/admin/content" className="text-xs text-white/50 hover:text-white">
              View all →
            </Link>
          </div>
          {recentBatches.length === 0 ? (
            <div className="rounded-lg border border-white/10 bg-[#161620] p-8 text-center text-sm text-white/60">
              No batches yet. Start a content run to generate your first batch.
            </div>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {recentBatches.map((b) => (
                <li key={b.id}>
                  <Link
                    href={`/admin/content/${b.id}`}
                    className="group block rounded-lg border border-white/10 bg-[#161620] p-3 transition hover:border-white/30"
                  >
                    <div className="grid grid-cols-3 gap-1 overflow-hidden rounded-md bg-black/40">
                      {Array.from({ length: 6 }).map((_, i) => {
                        const it = b.items[i];
                        if (!it)
                          return <div key={i} className="aspect-square bg-white/[0.02]" />;
                        if (it.imagePath) {
                          return (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              key={i}
                              src={assetUrl(it.imagePath)}
                              alt=""
                              className="aspect-square w-full object-cover"
                            />
                          );
                        }
                        if (it.videoPath) {
                          return (
                            <div
                              key={i}
                              className="flex aspect-square items-center justify-center bg-black/60 text-[9px] uppercase text-white/40"
                            >
                              ▶ Video
                            </div>
                          );
                        }
                        return (
                          <div
                            key={i}
                            className="flex aspect-square items-center justify-center bg-white/[0.03] text-[9px] uppercase text-white/30"
                          >
                            {it.platform}
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{b.concept}</div>
                        <div className="mt-0.5 text-[10px] uppercase tracking-wider text-white/40">
                          {b.items.length} item{b.items.length === 1 ? "" : "s"} ·{" "}
                          {b.createdAt.toISOString().slice(0, 10)}
                        </div>
                      </div>
                      <StatusPill status={b.status} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </AdminShell>
  );
}

function StatCard({
  label,
  value,
  href,
  accent = false,
}: {
  label: string;
  value: number;
  href: string;
  accent?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`rounded-lg border bg-[#161620] p-4 transition hover:bg-[#1d1d29] ${
        accent && value > 0
          ? "border-emerald-500/40"
          : "border-white/10 hover:border-white/30"
      }`}
    >
      <div className="text-[11px] font-bold uppercase tracking-widest text-white/50">
        {label}
      </div>
      <div
        className={`mt-1 text-3xl font-bold ${
          accent && value > 0 ? "text-emerald-300" : "text-white"
        }`}
      >
        {value}
      </div>
    </Link>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    draft: "bg-white/10 text-white/60",
    review: "bg-amber-500/20 text-amber-300",
    approved: "bg-emerald-500/20 text-emerald-300",
    published: "bg-sky-500/20 text-sky-300",
  };
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
        map[status] || "bg-white/10 text-white/60"
      }`}
    >
      {status}
    </span>
  );
}
