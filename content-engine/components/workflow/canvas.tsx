"use client";

import { useCallback, useMemo, useRef } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  useReactFlow,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { useWorkflowStore, type WFNode } from "@/lib/workflow/store";
import { NODE_TYPES } from "./node-types";
import { CATEGORY_COLORS } from "@/lib/workflow/types";
import { getNodeSchema } from "@/lib/workflow/node-schemas";

function CanvasInner() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition } = useReactFlow();

  const nodes = useWorkflowStore((s) => s.nodes);
  const edges = useWorkflowStore((s) => s.edges);
  const onNodesChange = useWorkflowStore((s) => s.onNodesChange);
  const onEdgesChange = useWorkflowStore((s) => s.onEdgesChange);
  const onConnect = useWorkflowStore((s) => s.onConnect);
  const addNode = useWorkflowStore((s) => s.addNode);
  const selectNode = useWorkflowStore((s) => s.selectNode);
  const activeRun = useWorkflowStore((s) => s.activeRun);

  // Animate edges flowing into a running node; outline the source node's
  // completed edges in green once a downstream node has reported start.
  const renderedEdges: Edge[] = useMemo(() => {
    if (!activeRun) return edges;
    const activeSet = new Set(activeRun.activeEdgeIds);
    return edges.map((e) => {
      const sourceState = activeRun.nodeStates[e.source];
      const targetState = activeRun.nodeStates[e.target];
      const isActive = activeSet.has(e.id) || targetState === "running";
      let stroke = "#6b7280";
      if (isActive) stroke = "#FACC15";
      else if (sourceState === "complete" && targetState === "complete") stroke = "#10B981";
      else if (sourceState === "error") stroke = "#EF4444";
      return {
        ...e,
        animated: isActive,
        style: { ...(e.style ?? {}), stroke, strokeWidth: isActive ? 2.5 : 2 },
      };
    });
  }, [edges, activeRun]);

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const type = event.dataTransfer.getData("application/x-wf-node");
      if (!type) return;
      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      addNode(type, position);
    },
    [screenToFlowPosition, addNode],
  );

  return (
    <div ref={wrapperRef} className="h-full w-full" onDragOver={onDragOver} onDrop={onDrop}>
      <ReactFlow
        nodes={nodes as WFNode[]}
        edges={renderedEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={(_e, node) => selectNode(node.id)}
        onPaneClick={() => selectNode(null)}
        nodeTypes={NODE_TYPES}
        fitView
        proOptions={{ hideAttribution: true }}
        defaultEdgeOptions={{
          style: { stroke: "#6b7280", strokeWidth: 2 },
        }}
        style={{ background: "#0F0F13" }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1}
          color="#2a2a35"
        />
        <Controls
          style={{
            background: "#161620",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 8,
            color: "white",
          }}
        />
        <MiniMap
          pannable
          zoomable
          style={{
            background: "#0B0B0F",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: 8,
          }}
          maskColor="rgba(15,15,19,0.7)"
          nodeColor={(n) => {
            const schema = getNodeSchema((n.type as string) ?? "");
            return schema ? CATEGORY_COLORS[schema.category].border : "#3b3b48";
          }}
        />
      </ReactFlow>
    </div>
  );
}

export function WorkflowCanvas() {
  return (
    <ReactFlowProvider>
      <CanvasInner />
    </ReactFlowProvider>
  );
}
