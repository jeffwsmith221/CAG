"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { CATEGORY_COLORS } from "@/lib/workflow/types";
import { getNodeSchema } from "@/lib/workflow/node-schemas";
import type { WorkflowNodeData } from "@/lib/workflow/types";
import { useWorkflowStore, type NodeRunState } from "@/lib/workflow/store";

type BaseNodeProps = NodeProps & { type: string };

const STATE_BADGE: Record<NodeRunState, { label: string; color: string; ring?: string }> = {
  idle: { label: "", color: "" },
  running: { label: "● running", color: "#FACC15", ring: "rgba(250,204,21,0.6)" },
  complete: { label: "✓ done", color: "#10B981" },
  error: { label: "✗ error", color: "#EF4444" },
  skipped: { label: "↷ skipped", color: "#9CA3AF" },
};

function BaseNodeInner({ id, data, selected, type }: BaseNodeProps) {
  const wfData = data as unknown as WorkflowNodeData;
  const schema = getNodeSchema(type);
  const runState = useWorkflowStore(
    (s) => (s.activeRun?.nodeStates[id] as NodeRunState | undefined) ?? "idle",
  );

  if (!schema) {
    return (
      <div className="rounded-md border border-red-500 bg-[#1a1a22] p-3 text-xs text-red-300">
        Unknown node: {type}
      </div>
    );
  }
  const colors = CATEGORY_COLORS[schema.category];
  const inputs = Array.from({ length: schema.inputs }, (_, i) => i);
  const outputs = Array.from({ length: schema.outputs }, (_, i) => i);

  const badge = STATE_BADGE[runState];
  const pulsing = runState === "running";

  let borderColor = colors.border;
  let boxShadow = selected
    ? `0 0 0 2px ${colors.border}`
    : "0 2px 8px rgba(0,0,0,0.4)";
  if (runState === "running") {
    borderColor = "#FACC15";
    boxShadow = "0 0 0 3px rgba(250,204,21,0.45), 0 0 24px rgba(250,204,21,0.25)";
  } else if (runState === "complete") {
    borderColor = "#10B981";
    boxShadow = "0 0 0 2px rgba(16,185,129,0.6)";
  } else if (runState === "error") {
    borderColor = "#EF4444";
    boxShadow = "0 0 0 2px rgba(239,68,68,0.7)";
  } else if (runState === "skipped") {
    boxShadow = "0 2px 8px rgba(0,0,0,0.4)";
  }

  return (
    <div
      className={`rounded-lg border-2 bg-[#161620] text-white shadow-lg transition-all ${pulsing ? "wf-node-pulse" : ""}`}
      style={{
        borderColor,
        boxShadow,
        minWidth: 200,
        opacity: runState === "skipped" ? 0.55 : 1,
      }}
    >
      <div
        className="rounded-t-md px-3 py-2"
        style={{ background: colors.bg, borderBottom: `1px solid ${colors.border}` }}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-[10px] font-bold uppercase tracking-wider"
            style={{ color: colors.border }}
          >
            {colors.label}
          </span>
          <span className="text-[10px] opacity-50">{type}</span>
        </div>
        <div className="mt-0.5 text-sm font-semibold">{wfData.label}</div>
        {badge.label && (
          <div
            className="mt-1 inline-block rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider"
            style={{ background: `${badge.color}22`, color: badge.color }}
          >
            {badge.label}
          </div>
        )}
      </div>
      <div className="px-3 py-2 text-[11px] opacity-70">{schema.description}</div>

      {inputs.map((i) => (
        <Handle
          key={`in-${i}`}
          id={`in-${i}`}
          type="target"
          position={Position.Left}
          style={{
            top: 30 + i * 18,
            background: borderColor,
            width: 10,
            height: 10,
            border: "2px solid #0F0F13",
          }}
        />
      ))}
      {outputs.map((i) => (
        <Handle
          key={`out-${i}`}
          id={`out-${i}`}
          type="source"
          position={Position.Right}
          style={{
            top: 30 + i * 18,
            background: borderColor,
            width: 10,
            height: 10,
            border: "2px solid #0F0F13",
          }}
        />
      ))}
    </div>
  );
}

export const BaseNode = memo(BaseNodeInner);
