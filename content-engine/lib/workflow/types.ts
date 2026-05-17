export type NodeCategory =
  | "trigger"
  | "agent"
  | "generation"
  | "logic"
  | "output";

export type NodeFieldType =
  | "text"
  | "textarea"
  | "number"
  | "select"
  | "multiselect"
  | "checkbox";

export interface NodeFieldOption {
  value: string;
  label: string;
}

export interface NodeField {
  key: string;
  label: string;
  type: NodeFieldType;
  required?: boolean;
  options?: NodeFieldOption[];
  placeholder?: string;
  help?: string;
}

export interface NodeSchema {
  type: string;
  category: NodeCategory;
  label: string;
  description: string;
  inputs: number;
  outputs: number;
  fields: NodeField[];
  defaults: Record<string, unknown>;
}

export interface WorkflowNodeData extends Record<string, unknown> {
  label: string;
  config: Record<string, unknown>;
}

export interface WorkflowSummary {
  id: string;
  name: string;
  description: string | null;
  trigger: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowRecord extends WorkflowSummary {
  nodes: unknown[];
  edges: unknown[];
  schedule: string | null;
}

export const CATEGORY_COLORS: Record<NodeCategory, { border: string; bg: string; label: string }> = {
  trigger: { border: "#10B981", bg: "rgba(16,185,129,0.08)", label: "Trigger" },
  agent: { border: "#3B82F6", bg: "rgba(59,130,246,0.08)", label: "Agent" },
  generation: { border: "#8B5CF6", bg: "rgba(139,92,246,0.08)", label: "Generation" },
  logic: { border: "#EAB308", bg: "rgba(234,179,8,0.08)", label: "Logic" },
  output: { border: "#EF4444", bg: "rgba(239,68,68,0.08)", label: "Output" },
};
