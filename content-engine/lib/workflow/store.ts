"use client";

import { create } from "zustand";
import type { Edge, Node, Connection, EdgeChange, NodeChange } from "@xyflow/react";
import { addEdge, applyEdgeChanges, applyNodeChanges } from "@xyflow/react";
import { createNodeData } from "./node-schemas";
import type { WorkflowNodeData } from "./types";

export type WFNode = Node<WorkflowNodeData>;
export type WFEdge = Edge;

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
    }),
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
