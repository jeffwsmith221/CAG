"use client";

import { create } from "zustand";
import type { Edge, Node, Connection, EdgeChange, NodeChange } from "@xyflow/react";
import { addEdge, applyEdgeChanges, applyNodeChanges } from "@xyflow/react";
import { createNodeData } from "./node-schemas";
import type { WorkflowNodeData } from "./types";

export type WFNode = Node<WorkflowNodeData>;
export type WFEdge = Edge;

export type NodeRunState = "idle" | "running" | "complete" | "error" | "skipped";

export interface RunLogLine {
  at: string;
  type: string;
  nodeId?: string;
  nodeType?: string;
  message?: string;
}

export interface ActiveRun {
  runId: string;
  status: "running" | "completed" | "failed" | "cancelled" | "awaiting_approval";
  nodeStates: Record<string, NodeRunState>;
  activeEdgeIds: string[];
  logs: RunLogLine[];
}

interface WorkflowState {
  id: string | null;
  name: string;
  description: string;
  trigger: string;
  isActive: boolean;
  nodes: WFNode[];
  edges: WFEdge[];
  selectedNodeId: string | null;
  dirty: boolean;

  setWorkflow: (w: {
    id: string;
    name: string;
    description?: string | null;
    trigger?: string;
    isActive?: boolean;
    nodes: WFNode[];
    edges: WFEdge[];
  }) => void;
  setName: (name: string) => void;
  setDescription: (description: string) => void;
  setTrigger: (trigger: string) => void;
  setIsActive: (isActive: boolean) => void;

  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (connection: Connection) => void;

  addNode: (type: string, position: { x: number; y: number }) => void;
  updateNodeConfig: (id: string, config: Record<string, unknown>) => void;
  updateNodeLabel: (id: string, label: string) => void;
  removeNode: (id: string) => void;
  selectNode: (id: string | null) => void;

  markClean: () => void;
  reset: () => void;

  activeRun: ActiveRun | null;
  startRun: (runId: string) => void;
  applyRunEvent: (event: {
    type: string;
    nodeId?: string;
    nodeType?: string;
    message?: string;
    at?: string;
  }) => void;
  clearRun: () => void;
}

function uid(prefix = "n") {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export const useWorkflowStore = create<WorkflowState>((set, get) => ({
  id: null,
  name: "Untitled Workflow",
  description: "",
  trigger: "manual",
  isActive: true,
  nodes: [],
  edges: [],
  selectedNodeId: null,
  dirty: false,

  setWorkflow: (w) =>
    set({
      id: w.id,
      name: w.name,
      description: w.description ?? "",
      trigger: w.trigger ?? "manual",
      isActive: w.isActive ?? true,
      nodes: w.nodes,
      edges: w.edges,
      selectedNodeId: null,
      dirty: false,
    }),

  setName: (name) => set({ name, dirty: true }),
  setDescription: (description) => set({ description, dirty: true }),
  setTrigger: (trigger) => set({ trigger, dirty: true }),
  setIsActive: (isActive) => set({ isActive, dirty: true }),

  onNodesChange: (changes) =>
    set((s) => ({
      nodes: applyNodeChanges(changes, s.nodes) as WFNode[],
      dirty: true,
    })),
  onEdgesChange: (changes) =>
    set((s) => ({ edges: applyEdgeChanges(changes, s.edges), dirty: true })),
  onConnect: (connection) =>
    set((s) => ({ edges: addEdge({ ...connection, animated: false }, s.edges), dirty: true })),

  addNode: (type, position) => {
    const data = createNodeData(type);
    const node: WFNode = {
      id: uid(),
      type,
      position,
      data,
    };
    set((s) => ({ nodes: [...s.nodes, node], selectedNodeId: node.id, dirty: true }));
  },

  updateNodeConfig: (id, config) =>
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === id ? { ...n, data: { ...n.data, config: { ...n.data.config, ...config } } } : n,
      ),
      dirty: true,
    })),

  updateNodeLabel: (id, label) =>
    set((s) => ({
      nodes: s.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, label } } : n)),
      dirty: true,
    })),

  removeNode: (id) =>
    set((s) => ({
      nodes: s.nodes.filter((n) => n.id !== id),
      edges: s.edges.filter((e) => e.source !== id && e.target !== id),
      selectedNodeId: s.selectedNodeId === id ? null : s.selectedNodeId,
      dirty: true,
    })),

  selectNode: (id) => set({ selectedNodeId: id }),
  markClean: () => set({ dirty: false }),
  reset: () =>
    set({
      id: null,
      name: "Untitled Workflow",
      description: "",
      trigger: "manual",
      isActive: true,
      nodes: [],
      edges: [],
      selectedNodeId: null,
      dirty: false,
      activeRun: null,
    }),

  activeRun: null,

  startRun: (runId) =>
    set({
      activeRun: {
        runId,
        status: "running",
        nodeStates: {},
        activeEdgeIds: [],
        logs: [],
      },
    }),

  applyRunEvent: (event) =>
    set((s) => {
      if (!s.activeRun) return {};
      const a = s.activeRun;
      const nodeStates = { ...a.nodeStates };
      let activeEdgeIds = a.activeEdgeIds;
      let status = a.status;
      const logs = a.logs.length > 500 ? a.logs.slice(-500) : a.logs.slice();
      logs.push({
        at: event.at ?? new Date().toISOString(),
        type: event.type,
        nodeId: event.nodeId,
        nodeType: event.nodeType,
        message: event.message,
      });

      if (event.nodeId) {
        if (event.type === "node.start") {
          nodeStates[event.nodeId] = "running";
          // Light up incoming edges so the user sees data flow.
          activeEdgeIds = s.edges
            .filter((e) => e.target === event.nodeId)
            .map((e) => e.id);
        } else if (event.type === "node.complete") {
          nodeStates[event.nodeId] = "complete";
        } else if (event.type === "node.error") {
          nodeStates[event.nodeId] =
            nodeStates[event.nodeId] === undefined ? "skipped" : "error";
        }
      }

      if (event.type === "run.complete") status = "completed";
      else if (event.type === "run.failed") status = "failed";
      else if (event.type === "run.cancelled") status = "cancelled";
      else if (event.type === "run.awaiting_approval") status = "awaiting_approval";

      const terminal =
        status === "completed" ||
        status === "failed" ||
        status === "cancelled" ||
        status === "awaiting_approval";

      return {
        activeRun: {
          ...a,
          nodeStates,
          activeEdgeIds: terminal ? [] : activeEdgeIds,
          status,
          logs,
        },
      };
    }),

  clearRun: () => set({ activeRun: null }),
}));

export function makeSeedTriggerManual(): WFNode {
  const data = createNodeData("TriggerManual");
  return {
    id: uid(),
    type: "TriggerManual",
    position: { x: 80, y: 120 },
    data,
  };
}
