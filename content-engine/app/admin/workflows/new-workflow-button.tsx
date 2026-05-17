"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function NewWorkflowButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onClick = async () => {
    setBusy(true);
    setError(null);
    try {
      const seedNode = {
        id: `n_${Math.random().toString(36).slice(2, 9)}`,
        type: "TriggerManual",
        position: { x: 80, y: 120 },
        data: {
          label: "Manual Trigger",
          config: { concept: "" },
        },
      };
      const res = await fetch("/ce/api/workflows", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Untitled Workflow",
          trigger: "manual",
          nodes: [seedNode],
          edges: [],
        }),
      });
      const body = await res.json();
      if (!res.ok || !body?.success) {
        throw new Error(body?.error?.message || `Failed (${res.status})`);
      }
      router.push(`/admin/workflows/${body.data.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        className="rounded-md bg-white px-4 py-2 text-sm font-semibold text-black hover:bg-white/90 disabled:opacity-60"
      >
        {busy ? "Creating…" : "+ New Workflow"}
      </button>
      {error && <div className="text-[10px] text-red-400">{error}</div>}
    </div>
  );
}
