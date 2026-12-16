export class BodyLimitError extends Error {
  constructor() { super('Body exceeds the configured byte limit'); }
}

export function checkBodyLength(headers: Headers, limit: number) {
  if (Number(headers.get('Content-Length')) > limit) throw new BodyLimitError();
}

// Keep the original chunk. Cancel the source without waiting for an unresponsive producer.
export function boundedBody(source: ReadableStream<Uint8Array>, limit: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const reader = source.getReader();
  let received = 0;
  let closed = false;
  let reading = false;
  let abort: () => void;
  function finish(cancel: boolean, reason?: unknown) {
    closed = true;
    signal.removeEventListener('abort', abort);
    if (cancel) void reader.cancel(reason).catch(() => undefined);
    if (!reading) reader.releaseLock();
  }
  return new ReadableStream<Uint8Array>({
    start(controller) {
      abort = () => {
        if (closed) return;
        controller.error(signal.reason);
        finish(true, signal.reason);
      };
      signal.addEventListener('abort', abort, { once: true });
    },
    async pull(controller) {
      reading = true;
      try {
        const { value, done } = await reader.read();
        if (closed) return;
        if (done) {
          controller.close();
          finish(false);
        } else {
          received += value.byteLength;
          if (received > limit) throw new BodyLimitError();
          controller.enqueue(value);
        }
      } catch (error) {
        if (!closed) {
          controller.error(error);
          finish(true, error);
        }
      } finally {
        reading = false;
        if (closed) reader.releaseLock();
      }
    },
    cancel(reason) {
      if (!closed) finish(true, reason);
    },
  });
}

export async function boundedText(response: Response, limit: number, signal: AbortSignal) {
  signal.throwIfAborted();
  checkBodyLength(response.headers, limit);
  if (!response.body) return '';
  return new Response(boundedBody(response.body, limit, signal)).text();
}
