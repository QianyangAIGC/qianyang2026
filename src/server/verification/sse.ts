import "server-only";

export function createVerificationStream(signal: AbortSignal, seconds: number) {
  const encoder = new TextEncoder();
  let stop: (close?: boolean) => void = () => {};
  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (signal.aborted) {
        controller.close();
        return;
      }
      let ticks = 0;
      let finished = false;
      const event = (name: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`));
      const abort = () => stop();
      stop = (close = true) => {
        if (finished) return;
        finished = true;
        clearInterval(timer);
        signal.removeEventListener("abort", abort);
        if (close) controller.close();
      };
      event("start", { test: "transport-only", seconds });
      const timer = setInterval(() => {
        ticks += 1;
        event("tick", { sequence: ticks, elapsedMs: ticks * 1000 });
        if (ticks >= seconds) { event("done", { status: "passed" }); stop(); }
      }, 1000);
      signal.addEventListener("abort", abort, { once: true });
    },
    cancel() { stop(false); },
  });
}
