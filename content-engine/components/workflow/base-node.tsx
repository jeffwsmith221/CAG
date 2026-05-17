"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { CATEGORY_COLORS } from "@/lib/workflow/types";
import { getNodeSchema } from "@/lib/workflow/node-schemas";
import type { WorkflowNodeData } from "@/lib/workflow/types";

type BaseNodeProps = NodeProps & { type: string };

function BaseNodeInner({ data, selected, type }: BaseNodeProps) {
  const wfData = data as unknown as WorkflowNodeData;
  const schema = getNodeSchema(type);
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

  return (
    <div
      className="rounded-lg border-2 bg-[#161620] text-white shadow-lg transition-shadow"
      style={{
        borderColor: colors.border,
        boxShadow: selected ? `0 0 0 2px ${colors.border}` : "0 2px 8px rgba(0,0,0,0.4)",
        minWidth: 200,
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
            background: colors.border,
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
            background: colors.border,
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
