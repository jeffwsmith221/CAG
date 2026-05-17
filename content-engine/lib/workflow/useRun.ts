"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkflowStore } from "./store";

/**
 * Hook that owns the lifecycle of a single workflow run from the canvas's
 * perspective: starting a run, subscribing to its SSE event stream, applying
 * events to the workflow store, and supporting cancellation.
 */
export function useRun(workflowId: string) {
  const startRun = useWorkflowStore((s) => s.startRun);
  const applyRunEvent = useWorkflowStore((s) => s.applyRunEvent);
  const activeRun = useWorkflowStore((s) => s.activeRun);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const esRef = useRef<EventSource | null>(null);

  // Tear down any open SSE connection when the workflow changes or the
  // component unmounts. Without this, navigating between workflows would
  // leak EventSource handles.
  useEffect(() => {
    return () => {
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
    };
  }, [workflowId]);

  const subscribe = useCallback(
    (runId: string) => {
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
      const es = new EventSource(`/ce/api/workflows/runs/${runId}/events`);
      esRef.current = es;
      const TERMINAL = new Set([
        "run.complete",
        "run.failed",
        "run.cancelled",
        "run.awaiting_approval",
      ]);
      const handler = (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          applyRunEvent(data);
          if (TERMINAL.has(data.type)) {
            es.close();
            esRef.current = null;
          }
        } catch {
          // Malformed event — skip silently rather than crash the stream.
        }
      };
      // The server sends `event: <type>` for each line; EventSource exposes
      // those as named events, but we want to handle them uniformly. The
      // browser default `message` event only fires when no `event:` field is
      // set, so we attach to every known event type explicitly.
      const TYPES = [
        "run.start",
        "node.start",
        "node.complete",
        "node.error",
        "run.log",
        "run.complete",
        "run.failed",
        "run.cancelled",
        "run.awaiting_approval",
      ];
      for (const t of TYPES) es.addEventListener(t, handler as EventListener);
      es.onerror = () => {
        // The server closes the stream after a terminal event — that surfaces
        // here as an error. Only treat it as a real error if the run hasn't
        // finished from the store's perspective.
        const a = useWorkflowStore.getState().activeRun;
        if (a && a.status === "running") {
          setError("Lost connection to run stream");
        }
        es.close();
        esRef.current = null;
      };
    },
    [applyRunEvent],
  );

  const run = useCallback(
    async (input: {
      concept: string;
      platforms: string[];
      languages: ("en" | "it")[];
    }) => {
      setError(null);
      setStarting(true);
      try {
        const res = await fetch(`/ce/api/workflows/${workflowId}/runs`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
        });
        const body = await res.json();
        if (!res.ok || !body?.success) {
          throw new Error(body?.error?.message || `Request failed (${res.status})`);
        }
        const runId = body.data.runId as string;
        startRun(runId);
        subscribe(runId);
        return runId;
      } catch (e) {
        setError((e as Error).message);
        throw e;
      } finally {
        setStarting(false);
      }
    },
    [workflowId, startRun, subscribe],
  );

  const cancel = useCallback(async () => {
    if (!activeRun) return;
    await fetch(`/ce/api/workflows/runs/${activeRun.runId}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "cancel" }),
    }).catch(() => {});
  }, [activeRun]);

  return { run, cancel, starting, error };
}
