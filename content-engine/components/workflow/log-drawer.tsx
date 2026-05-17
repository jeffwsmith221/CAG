"use client";

import { useEffect, useRef, useState } from "react";
import { useWorkflowStore, type RunLogLine } from "@/lib/workflow/store";

interface LogDrawerProps {
  onCancel: () => Promise<void>;
}

function levelOf(type: string): "info" | "ok" | "warn" | "err" {
  if (type === "node.error" || type === "run.failed") return "err";
  if (type === "node.complete" || type === "run.complete") return "ok";
  if (type === "run.awaiting_approval" || type === "run.cancelled") return "warn";
  return "info";
}

const LEVEL_COLOR: Record<string, string> = {
  info: "#9CA3AF",
  ok: "#10B981",
  warn: "#FACC15",
  err: "#EF4444",
};

export function LogDrawer({ onCancel }: LogDrawerProps) {
  const activeRun = useWorkflowStore((s) => s.activeRun);
  const clearRun = useWorkflowStore((s) => s.clearRun);
  const [open, setOpen] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activeRun?.logs.length]);

  if (!activeRun) return null;

  const statusLabel: Record<typeof activeRun.status, { label: string; color: string }> =
    {
      running: { label: "Running", color: "#FACC15" },
      completed: { label: "Completed", color: "#10B981" },
      failed: { label: "Failed", color: "#EF4444" },
      cancelled: { label: "Cancelled", color: "#9CA3AF" },
      awaiting_approval: { label: "Awaiting approval", color: "#A78BFA" },
    };
  const status = statusLabel[activeRun.status];
  const isTerminal = activeRun.status !== "running";

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await onCancel();
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="shrink-0 border-t border-white/10 bg-[#0B0B0F] text-white">
      <div className="flex items-center justify-between gap-2 px-4 py-2 text-xs">
        <div className="flex items-center gap-3">
          <span
            className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
            style={{ background: `${status.color}22`, color: status.color }}
          >
            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: status.color }} />
            {status.label}
          </span>
          <span className="font-mono text-[10px] text-white/40">run:{activeRun.runId.slice(0, 8)}</span>
          <span className="text-[11px] text-white/60">{activeRun.logs.length} events</span>
        </div>
        <div className="flex items-center gap-1.5">
          {!isTerminal && (
            <button
              onClick={handleCancel}
              disabled={cancelling}
              className="rounded border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-500/20 disabled:opacity-50"
            >
              {cancelling ? "Cancelling…" : "Cancel run"}
            </button>
          )}
          {isTerminal && (
            <button
              onClick={() => clearRun()}
              className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-white/70 hover:bg-white/5"
            >
              Close
            </button>
          )}
          <button
            onClick={() => setOpen((o) => !o)}
            className="rounded border border-white/10 px-2.5 py-1 text-[11px] text-white/70 hover:bg-white/5"
          >
            {open ? "Hide ▾" : "Show ▴"}
          </button>
        </div>
      </div>
      {open && (
        <div
          ref={scrollRef}
          className="max-h-56 overflow-y-auto border-t border-white/5 bg-black/40 px-4 py-2 font-mono text-[11px] leading-relaxed"
        >
          {activeRun.logs.length === 0 ? (
            <div className="text-white/40">Waiting for events…</div>
          ) : (
            activeRun.logs.map((line: RunLogLine, i) => {
              const level = levelOf(line.type);
              const color = LEVEL_COLOR[level];
              const ts = line.at.slice(11, 19);
              return (
                <div key={i} className="flex gap-2">
                  <span className="text-white/30">{ts}</span>
                  <span className="w-32 truncate" style={{ color }}>
                    {line.type}
                  </span>
                  {line.nodeType && (
                    <span className="text-white/50">[{line.nodeType}]</span>
                  )}
                  <span className="text-white/80">{line.message}</span>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
