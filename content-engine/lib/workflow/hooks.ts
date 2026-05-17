"use client";

import { useCallback, useEffect, useState } from "react";
import { useWorkflowStore, type WFEdge, type WFNode } from "./store";
import type { WorkflowRecord } from "./types";

interface UseWorkflowResult {
  loading: boolean;
  saving: boolean;
  error: string | null;
  save: () => Promise<void>;
  remove: () => Promise<boolean>;
  duplicate: () => Promise<string | null>;
}

async function fetchJSON<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const res = await fetch(input, init);
  const body = await res.json();
  if (!res.ok || !body?.success) {
    const message = body?.error?.message || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return body.data as T;
}

export function useWorkflow(id: string): UseWorkflowResult {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setWorkflow = useWorkflowStore((s) => s.setWorkflow);
  const markClean = useWorkflowStore((s) => s.markClean);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchJSON<WorkflowRecord>(`/ce/api/workflows/${id}`)
      .then((wf) => {
        if (cancelled) return;
        setWorkflow({
          id: wf.id,
          name: wf.name,
          description: wf.description,
          trigger: wf.trigger,
          isActive: wf.isActive,
          nodes: (wf.nodes as WFNode[]) ?? [],
          edges: (wf.edges as WFEdge[]) ?? [],
        });
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, setWorkflow]);

  const save = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      const s = useWorkflowStore.getState();
      await fetchJSON<WorkflowRecord>(`/ce/api/workflows/${id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: s.name,
          description: s.description,
          trigger: s.trigger,
          isActive: s.isActive,
          nodes: s.nodes,
          edges: s.edges,
        }),
      });
      markClean();
    } catch (e) {
      setError((e as Error).message);
      throw e;
    } finally {
      setSaving(false);
    }
  }, [id, markClean]);

  const remove = useCallback(async () => {
    setError(null);
    try {
      await fetchJSON<{ id: string }>(`/ce/api/workflows/${id}`, { method: "DELETE" });
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }, [id]);

  const duplicate = useCallback(async () => {
    setError(null);
    try {
      const s = useWorkflowStore.getState();
      const created = await fetchJSON<WorkflowRecord>(`/ce/api/workflows`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: `${s.name} (Copy)`,
          description: s.description,
          trigger: s.trigger,
          isActive: s.isActive,
          nodes: s.nodes,
          edges: s.edges,
        }),
      });
      return created.id;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, []);

  return { loading, saving, error, save, remove, duplicate };
}
