"use client";

import type { NodeProps, NodeTypes } from "@xyflow/react";
import { BaseNode } from "./base-node";
import { NODE_SCHEMAS } from "@/lib/workflow/node-schemas";

export const NODE_TYPES: NodeTypes = Object.fromEntries(
  NODE_SCHEMAS.map((s) => [
    s.type,
    (props: NodeProps) => <BaseNode {...props} type={s.type} />,
  ]),
) as NodeTypes;
