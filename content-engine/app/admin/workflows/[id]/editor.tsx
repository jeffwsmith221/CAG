"use client";

import { useEffect } from "react";
import { useWorkflow } from "@/lib/workflow/hooks";
import { useWorkflowStore } from "@/lib/workflow/store";
import { Palette } from "@/components/workflow/palette";
import { ConfigPanel } from "@/components/workflow/config-panel";
import { TopBar } from "@/components/workflow/top-bar";
import { WorkflowCanvas } from "@/components/workflow/canvas";

export function WorkflowEditor({ id }: { id: string }) {
  const { loading, error, saving, save, remove, duplicate } = useWorkflow(id);
  const reset = useWorkflowStore((s) => s.reset);
  const workflowId = useWorkflowStore((s) => s.id);

  useEffect(() => {
    return () => {
      reset();
    };
  }, [reset]);

  if (loading && workflowId !== id) {
    return (
      <main className="flex h-screen items-center justify-center bg-[#0F0F13] text-white">
        <div className="text-sm text-white/60">Loading workflow…</div>
      </main>
    );
  }
  if (error && workflowId !== id) {
    return (
      <main className="flex h-screen items-center justify-center bg-[#0F0F13] text-white">
        <div className="max-w-md text-center text-sm text-red-300">
          <div className="mb-2 text-base font-semibold">Failed to load workflow</div>
          <div className="text-xs">{error}</div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex h-screen w-screen flex-col overflow-hidden bg-[#0F0F13] text-white">
      <TopBar
        id={id}
        saving={saving}
        error={error}
        onSave={save}
        onDuplicate={duplicate}
        onDelete={remove}
      />
      <div className="flex flex-1 overflow-hidden">
        <Palette />
        <div className="flex-1 overflow-hidden">
          <WorkflowCanvas />
        </div>
        <ConfigPanel />
      </div>
    </main>
  );
}
