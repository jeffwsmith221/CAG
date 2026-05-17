"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useWorkflowStore } from "@/lib/workflow/store";
import { useRun } from "@/lib/workflow/useRun";
import { RunModal } from "./run-modal";

interface TopBarProps {
  id: string;
  saving: boolean;
  error: string | null;
  onSave: () => Promise<void>;
  onDuplicate: () => Promise<string | null>;
  onDelete: () => Promise<boolean>;
}

export function TopBar({ id, saving, error, onSave, onDuplicate, onDelete }: TopBarProps) {
  const router = useRouter();
  const name = useWorkflowStore((s) => s.name);
  const setName = useWorkflowStore((s) => s.setName);
  const dirty = useWorkflowStore((s) => s.dirty);
  const activeRun = useWorkflowStore((s) => s.activeRun);
  const nodeCount = useWorkflowStore((s) => s.nodes.length);
  const { run, starting } = useRun(id);

  const [busy, setBusy] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [runOpen, setRunOpen] = useState(false);

  const handleSave = async () => {
    setBusy("save");
    setStatusMsg(null);
    try {
      await onSave();
      setStatusMsg("Saved");
      setTimeout(() => setStatusMsg(null), 1500);
    } catch {
      /* error displayed below */
    } finally {
      setBusy(null);
    }
  };

  const handleDuplicate = async () => {
    setBusy("dup");
    const newId = await onDuplicate();
    setBusy(null);
    if (newId) router.push(`/admin/workflows/${newId}`);
  };

  const handleDelete = async () => {
    if (!confirm(`Delete workflow "${name}"? This cannot be undone.`)) return;
    setBusy("del");
    const okDel = await onDelete();
    setBusy(null);
    if (okDel) router.push("/admin/workflows");
  };

  const handleRun = async () => {
    if (dirty) {
      // Save before running so the orchestrator executes the on-screen graph.
      setBusy("save");
      try {
        await onSave();
      } catch {
        setBusy(null);
        return;
      }
      setBusy(null);
    }
    setRunOpen(true);
  };

  const runDisabled =
    nodeCount === 0 || starting || (activeRun !== null && activeRun.status === "running");

  return (
    <>
      <header className="flex shrink-0 items-center gap-3 border-b border-white/10 bg-[#0B0B0F] px-4 py-2.5 text-white">
        <button
          onClick={() => router.push("/admin/workflows")}
          className="rounded-md border border-white/10 px-2.5 py-1 text-xs text-white/70 hover:bg-white/5"
        >
          ← Back
        </button>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Workflow name"
          className="w-72 rounded-md border border-white/10 bg-[#161620] px-3 py-1.5 text-sm font-semibold outline-none focus:border-white/30"
        />
        {dirty && <span className="text-[10px] uppercase tracking-wider text-amber-400">Unsaved</span>}
        {statusMsg && <span className="text-[10px] uppercase tracking-wider text-emerald-400">{statusMsg}</span>}
        {error && <span className="text-[10px] text-red-400">{error}</span>}

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            disabled={runDisabled}
            onClick={handleRun}
            title={
              nodeCount === 0
                ? "Add nodes before running"
                : activeRun?.status === "running"
                  ? "A run is already in progress"
                  : "Run this workflow"
            }
            className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-emerald-500/40 disabled:text-white/60"
          >
            {starting ? "Starting…" : "▶ Run"}
          </button>
          <button
            onClick={handleDuplicate}
            disabled={busy !== null}
            className="rounded-md border border-white/10 px-3 py-1.5 text-xs font-medium text-white/80 hover:bg-white/5 disabled:opacity-50"
          >
            {busy === "dup" ? "Duplicating…" : "Duplicate"}
          </button>
          <button
            onClick={handleDelete}
            disabled={busy !== null}
            className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20 disabled:opacity-50"
          >
            {busy === "del" ? "Deleting…" : "Delete"}
          </button>
          <button
            onClick={handleSave}
            disabled={saving || busy !== null}
            className="rounded-md bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-white/90 disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </header>
      <RunModal
        open={runOpen}
        onClose={() => setRunOpen(false)}
        onSubmit={async (input) => {
          await run(input);
          setRunOpen(false);
        }}
      />
    </>
  );
}
