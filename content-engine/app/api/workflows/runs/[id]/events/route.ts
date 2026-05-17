import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { runEventBus, type RunEvent } from "@/lib/agents/eventBus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Server-sent events stream for a single workflow run.
 *
 * On connect we replay any already-persisted log entries so a client that
 * subscribes late still sees the full timeline, then we attach to the in-
 * memory bus for live updates. The stream closes once a terminal event
 * (`run.complete` / `run.failed` / `run.cancelled` / `run.awaiting_approval`)
 * is emitted, or when the underlying request is aborted.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const runId = params.id;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // Controller may already be closed if the client disconnected mid-flight.
          closed = true;
        }
      };

      const sendEvent = (event: RunEvent) => {
        const line =
          `event: ${event.type}\n` +
          `data: ${JSON.stringify(event)}\n\n`;
        safeEnqueue(line);
      };

      // Initial comment so proxies / browsers flush the headers immediately.
      safeEnqueue(":ok\n\n");

      // 1. Replay any already-persisted log lines.
      const row = await prisma.workflowRun.findUnique({
        where: { id: runId },
        select: { logs: true, status: true },
      });
      if (!row) {
        safeEnqueue(
          `event: run.failed\ndata: ${JSON.stringify({
            type: "run.failed",
            runId,
            at: new Date().toISOString(),
            message: "Run not found",
          })}\n\n`,
        );
        try {
          controller.close();
        } catch {}
        return;
      }
      try {
        const arr = JSON.parse(row.logs ?? "[]");
        if (Array.isArray(arr)) {
          for (const entry of arr) {
            sendEvent({ runId, ...entry } as RunEvent);
          }
        }
      } catch {}

      // 2. If the run is already terminal, close the stream after the replay.
      const TERMINAL = ["completed", "failed", "cancelled", "awaiting_approval"];
      if (TERMINAL.includes(row.status)) {
        try {
          controller.close();
        } catch {}
        return;
      }

      // 3. Subscribe to live events.
      const unsubscribe = runEventBus.subscribe(runId, (event) => {
        sendEvent(event);
        if (
          event.type === "run.complete" ||
          event.type === "run.failed" ||
          event.type === "run.cancelled" ||
          event.type === "run.awaiting_approval"
        ) {
          unsubscribe();
          closed = true;
          try {
            controller.close();
          } catch {}
        }
      });

      // 4. Heartbeat every 15s to keep proxies from killing the connection.
      const heartbeat = setInterval(() => {
        safeEnqueue(`: heartbeat ${Date.now()}\n\n`);
      }, 15_000);

      // 5. Clean up on client disconnect.
      req.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        unsubscribe();
        closed = true;
        try {
          controller.close();
        } catch {}
      });

      // When the stream closes naturally we still want to stop the heartbeat.
      const origClose = controller.close.bind(controller);
      controller.close = () => {
        clearInterval(heartbeat);
        origClose();
      };
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
