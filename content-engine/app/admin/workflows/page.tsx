import Link from "next/link";
import { prisma } from "@/lib/db";
import { NewWorkflowButton } from "./new-workflow-button";

export const dynamic = "force-dynamic";

export default async function WorkflowsListPage() {
  const workflows = await prisma.workflow.findMany({
    orderBy: { updatedAt: "desc" },
  });

  return (
    <main className="min-h-screen bg-[#0F0F13] text-white">
      <div className="mx-auto max-w-6xl px-6 py-10">
        <header className="mb-8 flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-widest text-white/50">
              Cagliari Content Engine
            </div>
            <h1 className="mt-1 text-3xl font-bold">Workflows</h1>
            <p className="mt-1 text-sm text-white/60">
              Design content automation flows on a visual canvas.
            </p>
          </div>
          <NewWorkflowButton />
        </header>

        {workflows.length === 0 ? (
          <div className="rounded-lg border border-white/10 bg-[#161620] p-10 text-center">
            <div className="text-sm text-white/60">No workflows yet.</div>
            <div className="mt-1 text-xs text-white/40">
              Click <strong>New Workflow</strong> to create your first one.
            </div>
          </div>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {workflows.map((wf) => {
              let nodeCount = 0;
              try {
                const parsed = JSON.parse(wf.nodes);
                if (Array.isArray(parsed)) nodeCount = parsed.length;
              } catch {}
              return (
                <li key={wf.id}>
                  <Link
                    href={`/admin/workflows/${wf.id}`}
                    className="group block rounded-lg border border-white/10 bg-[#161620] p-4 transition hover:border-white/30 hover:bg-[#1d1d29]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-base font-semibold">{wf.name}</h3>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider ${
                          wf.isActive
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-white/10 text-white/50"
                        }`}
                      >
                        {wf.isActive ? "Active" : "Paused"}
                      </span>
                    </div>
                    {wf.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-white/50">{wf.description}</p>
                    )}
                    <div className="mt-3 flex items-center gap-3 text-[10px] uppercase tracking-wider text-white/40">
                      <span>{wf.trigger}</span>
                      <span>·</span>
                      <span>{nodeCount} nodes</span>
                      <span>·</span>
                      <span>{wf.updatedAt.toISOString().slice(0, 10)}</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
