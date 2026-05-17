"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { RunModal } from "@/components/workflow/run-modal";

export interface DashboardActionsProps {
  workflows: { id: string; name: string }[];
}

export function DashboardActions({ workflows }: DashboardActionsProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [workflowId, setWorkflowId] = useState<string>(workflows[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);

  const hasWorkflows = workflows.length > 0;

  const submit = async (input: {
    concept: string;
    platforms: string[];
    languages: ("en" | "it")[];
  }) => {
    if (!workflowId) throw new Error("Select a workflow to run");
    const res = await fetch(`/ce/api/workflows/${workflowId}/runs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const body = await res.json();
    if (!res.ok || !body?.success) {
      throw new Error(body?.error?.message || `Failed (${res.status})`);
    }
    setOpen(false);
    // Send the user into the workflow editor so they can watch the run.
    router.push(`/admin/workflows/${workflowId}`);
  };

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <div className="flex items-center gap-2">
        {hasWorkflows && (
          <select
            value={workflowId}
            onChange={(e) => setWorkflowId(e.target.value)}
            className="rounded-md border border-white/10 bg-[#161620] px-2.5 py-2 text-xs text-white/80 outline-none focus:border-white/30"
          >
            {workflows.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          onClick={() => {
            if (!hasWorkflows) {
              setError("Create a workflow first.");
              return;
            }
            setError(null);
            setOpen(true);
          }}
          className="rounded-md bg-emerald-500 px-4 py-2 text-xs font-semibold text-black hover:bg-emerald-400"
        >
          + New Content Run
        </button>
      </div>
      {error && <div className="text-[10px] text-red-400">{error}</div>}
      <RunModal open={open} onClose={() => setOpen(false)} onSubmit={submit} />
    </div>
  );
}
