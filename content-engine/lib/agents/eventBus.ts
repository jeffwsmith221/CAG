import { EventEmitter } from "events";

/**
 * Tiny in-process event bus used by the orchestrator to publish per-run
 * progress so handlers don't need to know anything about HTTP / SSE.
 *
 * Events are scoped by runId so the SSE route can subscribe to exactly the
 * run it is watching without seeing traffic from other concurrent runs.
 *
 * NOTE: This is in-memory only. Cross-process / horizontal scaling would
 * need Redis or similar — out of scope for this task.
 */

export type RunEventType =
  | "run.start"
  | "node.start"
  | "node.complete"
  | "node.error"
  | "run.log"
  | "run.complete"
  | "run.failed"
  | "run.cancelled"
  | "run.awaiting_approval";

export interface RunEvent {
  type: RunEventType;
  runId: string;
  at: string;
  nodeId?: string;
  nodeType?: string;
  message?: string;
  data?: unknown;
}

class RunEventBus {
  private emitter = new EventEmitter();

  constructor() {
    // Avoid noisy MaxListenersExceededWarning when many SSE clients connect.
    this.emitter.setMaxListeners(0);
  }

  channel(runId: string): string {
    return `run:${runId}`;
  }

  emit(event: RunEvent): void {
    this.emitter.emit(this.channel(event.runId), event);
    this.emitter.emit("run:*", event);
  }

  subscribe(runId: string, listener: (e: RunEvent) => void): () => void {
    const ch = this.channel(runId);
    this.emitter.on(ch, listener);
    return () => this.emitter.off(ch, listener);
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __runEventBus: RunEventBus | undefined;
}

export const runEventBus: RunEventBus =
  globalThis.__runEventBus ?? (globalThis.__runEventBus = new RunEventBus());

/**
 * In-memory cancellation flag store. The SSE route can also subscribe to the
 * run channel — cancellation flips this flag, and handlers check it between
 * steps. (We don't use AbortController across the entire orchestrator because
 * we want each node to finish atomically and not leave half-rendered files.)
 */
class CancelRegistry {
  private cancelled = new Set<string>();

  request(runId: string): void {
    this.cancelled.add(runId);
  }
  isCancelled(runId: string): boolean {
    return this.cancelled.has(runId);
  }
  clear(runId: string): void {
    this.cancelled.delete(runId);
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __cancelRegistry: CancelRegistry | undefined;
}

export const cancelRegistry: CancelRegistry =
  globalThis.__cancelRegistry ??
  (globalThis.__cancelRegistry = new CancelRegistry());
