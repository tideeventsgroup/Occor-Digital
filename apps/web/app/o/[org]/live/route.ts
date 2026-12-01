import type { NextRequest } from "next/server";
import { dataMode } from "@/lib/env";
import { repo, viewerFor } from "@/lib/session";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Live updates (server-sent events). Sends "change" whenever anything in the organisation changes;
 * the page then re-renders on the server, so the viewer still only sees what their role allows.
 * Supabase sign-in tokens are short-lived, so the stream closes after 50 s and the browser reconnects.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  let orgId: string;
  try { orgId = (await viewerFor(org)).org.id; } catch { return new Response("Not found", { status: 404 }); }
  const r = await repo();
  const every = dataMode === "postgres" ? 4000 : 1500;
  const life = dataMode === "postgres" ? 50_000 : 240_000;
  const enc = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const send = (s: string) => { try { ctrl.enqueue(enc.encode(s)); } catch { /* closed */ } };
      const close = () => { if (timer) clearInterval(timer); try { ctrl.close(); } catch { /* closed */ } };
      let last = await r.changeCursor(orgId).catch(() => "0");
      send(`retry: 2000\nevent: ready\ndata: ${last}\n\n`);
      const started = Date.now();
      timer = setInterval(async () => {
        if (req.signal.aborted || Date.now() - started > life) return close();
        await r.runWelfareEscalation(orgId).catch(() => 0);
        const now = await r.changeCursor(orgId).catch(() => last);
        if (now !== last) { last = now; send(`event: change\ndata: ${now}\n\n`); }
        else send(`: ping\n\n`);
      }, every);
      req.signal.addEventListener("abort", close);
    },
    cancel() { if (timer) clearInterval(timer); },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" } });
}
