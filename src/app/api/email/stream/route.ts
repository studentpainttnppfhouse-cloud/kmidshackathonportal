import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/session";
import { canEmail } from "@/lib/policy";
import { loadChanges } from "@/lib/email/queries";
import { hasChanges, parseSince } from "@/lib/email/view";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TICK_MS = 3_000;
const HEARTBEAT_MS = 15_000;
const LIFETIME_MS = 5 * 60 * 1000;

/**
 * Server-Sent Events: tells the open Email page when something changed.
 * It carries metadata only. The page then refreshes itself. The stream ends
 * after about five minutes and the browser reconnects.
 */
export async function GET(request: NextRequest) {
  const viewer = await getViewer();
  if (!canEmail(viewer, "view")) return new NextResponse(null, { status: 404 });

  const encoder = new TextEncoder();
  let cursor = parseSince(request.nextUrl.searchParams.get("since"));
  const started = Date.now();
  let lastWrite = started;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
          lastWrite = Date.now();
        } catch {
          closed = true;
        }
      };
      const close = () => {
        if (closed && !timer) return;
        closed = true;
        if (timer) clearTimeout(timer);
        timer = null;
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      };
      request.signal.addEventListener("abort", close, { once: true });

      write("retry: 3000\n: connected\n\n");

      const tick = async () => {
        timer = null;
        if (closed) return;
        if (Date.now() - started > LIFETIME_MS) {
          write("event: bye\ndata: {}\n\n");
          close();
          return;
        }
        try {
          const changes = await loadChanges(cursor);
          cursor = new Date(changes.now);
          if (hasChanges(changes)) write(`event: change\ndata: ${JSON.stringify(changes)}\n\n`);
          else if (Date.now() - lastWrite >= HEARTBEAT_MS) write(": heartbeat\n\n");
        } catch {
          if (Date.now() - lastWrite >= HEARTBEAT_MS) write(": heartbeat\n\n");
        }
        if (!closed) timer = setTimeout(tick, TICK_MS);
      };
      timer = setTimeout(tick, TICK_MS);
    },
    cancel() {
      closed = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "private, no-store, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
