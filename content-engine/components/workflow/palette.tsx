"use client";

import { NODE_SCHEMAS } from "@/lib/workflow/node-schemas";
import { CATEGORY_COLORS, type NodeCategory } from "@/lib/workflow/types";

const CATEGORY_ORDER: NodeCategory[] = ["trigger", "agent", "generation", "logic", "output"];

export function Palette() {
  const grouped = CATEGORY_ORDER.map((cat) => ({
    category: cat,
    items: NODE_SCHEMAS.filter((s) => s.category === cat),
  }));

  const onDragStart = (event: React.DragEvent, type: string) => {
    event.dataTransfer.setData("application/x-wf-node", type);
    event.dataTransfer.effectAllowed = "move";
  };

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-white/10 bg-[#0B0B0F] text-white">
      <div className="border-b border-white/10 px-4 py-3">
        <div className="text-xs font-bold uppercase tracking-widest text-white/70">Node Palette</div>
        <div className="mt-1 text-[11px] text-white/40">Drag onto the canvas</div>
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {grouped.map(({ category, items }) => {
          const c = CATEGORY_COLORS[category];
          return (
            <div key={category}>
              <div
                className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider"
                style={{ color: c.border }}
              >
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: c.border }} />
                {c.label}
              </div>
              <div className="space-y-1.5">
                {items.map((item) => (
                  <div
                    key={item.type}
                    draggable
                    onDragStart={(e) => onDragStart(e, item.type)}
                    className="cursor-grab rounded-md border-l-4 bg-[#161620] px-2.5 py-1.5 text-xs hover:bg-[#1d1d29] active:cursor-grabbing"
                    style={{ borderLeftColor: c.border }}
                    title={item.description}
                  >
                    <div className="font-medium">{item.label}</div>
                    <div className="mt-0.5 text-[10px] opacity-50 line-clamp-1">{item.description}</div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
