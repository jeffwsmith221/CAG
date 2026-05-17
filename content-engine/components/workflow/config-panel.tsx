"use client";

import { useMemo } from "react";
import { useWorkflowStore } from "@/lib/workflow/store";
import { getNodeSchema } from "@/lib/workflow/node-schemas";
import { CATEGORY_COLORS, type NodeField } from "@/lib/workflow/types";

function Field({
  field,
  value,
  errors,
  onChange,
}: {
  field: NodeField;
  value: unknown;
  errors: string[];
  onChange: (v: unknown) => void;
}) {
  const baseInput =
    "w-full rounded-md border border-white/10 bg-[#0B0B0F] px-2.5 py-1.5 text-xs text-white outline-none focus:border-white/30";

  return (
    <div className="space-y-1">
      <label className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-white/70">
        {field.label}
        {field.required && <span className="text-red-400">*</span>}
      </label>
      {field.type === "text" && (
        <input
          type="text"
          className={baseInput}
          value={(value as string) ?? ""}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {field.type === "textarea" && (
        <textarea
          className={`${baseInput} min-h-[64px] font-mono`}
          value={(value as string) ?? ""}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {field.type === "number" && (
        <input
          type="number"
          className={baseInput}
          value={value === undefined || value === null ? "" : (value as number)}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        />
      )}
      {field.type === "select" && (
        <select
          className={baseInput}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="" disabled>
            Select…
          </option>
          {field.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      {field.type === "multiselect" && (
        <div className="flex flex-wrap gap-1.5 rounded-md border border-white/10 bg-[#0B0B0F] p-2">
          {field.options?.map((o) => {
            const arr = Array.isArray(value) ? (value as string[]) : [];
            const on = arr.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                onClick={() => {
                  const next = on ? arr.filter((v) => v !== o.value) : [...arr, o.value];
                  onChange(next);
                }}
                className={`rounded px-2 py-0.5 text-[11px] ${
                  on
                    ? "bg-white/20 text-white"
                    : "bg-white/5 text-white/60 hover:bg-white/10"
                }`}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      )}
      {field.type === "checkbox" && (
        <label className="flex items-center gap-2 text-xs text-white/80">
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
          />
          Enabled
        </label>
      )}
      {field.help && <div className="text-[10px] text-white/40">{field.help}</div>}
      {errors.map((err, i) => (
        <div key={i} className="text-[10px] text-red-400">
          {err}
        </div>
      ))}
    </div>
  );
}

export function ConfigPanel() {
  const selectedNodeId = useWorkflowStore((s) => s.selectedNodeId);
  const node = useWorkflowStore((s) =>
    selectedNodeId ? s.nodes.find((n) => n.id === selectedNodeId) ?? null : null,
  );
  const updateNodeConfig = useWorkflowStore((s) => s.updateNodeConfig);
  const updateNodeLabel = useWorkflowStore((s) => s.updateNodeLabel);
  const removeNode = useWorkflowStore((s) => s.removeNode);

  const schema = node ? getNodeSchema(node.type as string) : undefined;

  const errors = useMemo(() => {
    const out: Record<string, string[]> = {};
    if (!schema || !node) return out;
    for (const f of schema.fields) {
      const v = (node.data.config as Record<string, unknown>)[f.key];
      const errs: string[] = [];
      if (f.required) {
        const empty =
          v === undefined ||
          v === null ||
          v === "" ||
          (Array.isArray(v) && v.length === 0);
        if (empty) errs.push(`${f.label} is required`);
      }
      if (f.type === "number" && v !== undefined && v !== null && v !== "") {
        if (typeof v !== "number" || Number.isNaN(v)) {
          errs.push(`${f.label} must be a number`);
        }
      }
      out[f.key] = errs;
    }
    return out;
  }, [schema, node]);

  if (!node || !schema) {
    return (
      <aside className="flex h-full w-80 shrink-0 flex-col border-l border-white/10 bg-[#0B0B0F] text-white">
        <div className="border-b border-white/10 px-4 py-3">
          <div className="text-xs font-bold uppercase tracking-widest text-white/70">Inspector</div>
        </div>
        <div className="flex-1 p-6 text-xs text-white/40">
          Select a node to edit its configuration, or drag a node from the palette to start.
        </div>
      </aside>
    );
  }

  const c = CATEGORY_COLORS[schema.category];

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-white/10 bg-[#0B0B0F] text-white">
      <div className="border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest" style={{ color: c.border }}>
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: c.border }} />
          {c.label} · {schema.type}
        </div>
        <div className="mt-1 text-sm font-semibold">{schema.label}</div>
        <div className="mt-0.5 text-[11px] text-white/50">{schema.description}</div>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div className="space-y-1">
          <label className="text-[11px] font-medium uppercase tracking-wider text-white/70">Node Label</label>
          <input
            type="text"
            className="w-full rounded-md border border-white/10 bg-[#0B0B0F] px-2.5 py-1.5 text-xs text-white outline-none focus:border-white/30"
            value={node.data.label}
            onChange={(e) => updateNodeLabel(node.id, e.target.value)}
          />
        </div>
        {schema.fields.map((f) => (
          <Field
            key={f.key}
            field={f}
            value={(node.data.config as Record<string, unknown>)[f.key]}
            errors={errors[f.key] ?? []}
            onChange={(v) => updateNodeConfig(node.id, { [f.key]: v })}
          />
        ))}
      </div>
      <div className="border-t border-white/10 p-3">
        <button
          type="button"
          onClick={() => removeNode(node.id)}
          className="w-full rounded-md border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20"
        >
          Delete Node
        </button>
      </div>
    </aside>
  );
}
