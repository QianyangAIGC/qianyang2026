import "server-only";
import type { AdvisorCase } from "@/features/assistant/contracts";
import type { AIGateway } from "../contracts";
import { AppError } from "@/server/errors";
import { adminOk } from "../admin/http";

export async function chatResponse(request: Request, task: Awaited<ReturnType<AIGateway["beginChat"]>>, cases?: AdvisorCase[]) {
  const { requestId, sessionId } = task.meta;
  if (!task.streaming) {
    const reply = await task.generate(request.signal, () => undefined);
    return adminOk(cases ? { requestId, sessionId, text: reply.text, citations: reply.citations, cases } : reply);
  }
  const stop = new AbortController();
  const signal = AbortSignal.any([request.signal, stop.signal]);
  const encoder = new TextEncoder();
  let ended = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (event: string, data: unknown) => {
        if (!signal.aborted && !ended) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      const interval = setInterval(() => { if (!signal.aborted && !ended) controller.enqueue(encoder.encode(": keepalive\n\n")); }, 12_000);
      interval.unref();
      emit("meta", cases ? { requestId, sessionId } : task.meta);
      void task.generate(signal, (text) => emit("delta", { text }))
        .then(({ inputTokens, outputTokens, citations }) => {
          if (citations) emit("citations", citations);
          if (cases) emit("cases", cases);
          if (!cases) emit("usage", { inputTokens, outputTokens });
          emit("done", { requestId: task.meta.requestId });
        }).catch((error: unknown) => {
          emit("error", error instanceof AppError ? { code: error.code, message: error.message }
            : { code: "AI_REQUEST_FAILED", message: "生成未完成，请重试。" });
        }).finally(() => {
          clearInterval(interval);
          if (!ended) { ended = true; controller.close(); }
        });
    },
    cancel() { ended = true; stop.abort(); },
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "private, no-store, no-transform",
    "X-Accel-Buffering": "no", "X-Content-Type-Options": "nosniff",
  } });
}
