import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BodyLimitError } from '../worker/bounded-body.ts';
import { dispatchGemini, GeminiQuotaError } from '../worker/gemini-dispatch.ts';

const stages = { extract: 1048576, recover: 524288, summary: 16384, planner: 32000 };
const failureLimit = 32768;
const init = () => ({ body: '{}', signal: new AbortController().signal });
function ledger(events) {
  return {
    async reserve(stage) {
      events.push(stage);
      return { deadline: Date.now() + 10_000, release: async () => events.push('released') };
    },
    async cooldown(seconds) { events.push(['cooldown', seconds]); },
  };
}
function streaming(size, options = {}, onCancel = () => {}) {
  return new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(size)); },
    pull(controller) { controller.enqueue(Uint8Array.of(32)); },
    cancel: onCancel,
  }), options);
}

for (const [stage, limit] of Object.entries(stages)) {
  test(`${stage} checks streamed bytes of successful and error responses before parsing`, async () => {
    const calls = [];
    const meter = ledger(calls);
    let cancellations = 0;
    const consume = async () => assert.fail('oversized content must not reach parser');
    const cancelled = () => cancellations++;
    await assert.rejects(dispatchGemini(stage, 'synthetic', async () =>
      streaming(limit, { headers: { 'Content-Length': '1' } }, cancelled), init(), consume, meter), BodyLimitError);
    await assert.rejects(dispatchGemini(stage, 'synthetic', async () =>
      streaming(failureLimit, { status: 502 }, cancelled), init(), consume, meter), BodyLimitError);
    assert.deepEqual(calls, [stage, 'released', stage, 'released']);
    assert.equal(cancellations, 2);
  });
}

test('provider response accepts the exact byte ceiling', async () => {
  const text = JSON.stringify({ synthetic: true }).padEnd(stages.summary, ' ');
  const send = async () => new Response(text);
  assert.deepEqual(await dispatchGemini('summary', 'synthetic', send, init(), response => response.json()), { synthetic: true });
});

test('oversized declared response is discarded and bounded JSON still parses', async () => {
  let cancelled = false;
  const send = async () => streaming(1, { headers: { 'Content-Length': '16385' } }, () => { cancelled = true; });
  await assert.rejects(dispatchGemini('summary', 'synthetic', send, init(), async () => assert.fail('must not parse')), BodyLimitError);
  assert.equal(cancelled, true);
  assert.deepEqual(await dispatchGemini('summary', 'synthetic', async () => Response.json({ synthetic: true }), init(), response => response.json()),
    { synthetic: true });
});

test('oversized 429 keeps shared cooldown and uses a valid Retry-After header when present', async () => {
  const calls = [];
  for (const header of [undefined, '12']) {
    const send = async () => streaming(failureLimit, { status: 429, headers: header ? { 'Retry-After': header } : {} });
    await assert.rejects(dispatchGemini('recover', 'synthetic', send, init(), async () => assert.fail('must not parse'), ledger(calls)),
      error => error instanceof GeminiQuotaError && error.upstream && error.retryAfter === Number(header ?? 60));
  }
  assert.deepEqual(calls, ['recover', ['cooldown', 60], 'released', 'recover', ['cooldown', 12], 'released']);
});

test('a stalled provider body aborts promptly and leaves its lease to expire', async () => {
  const client = new AbortController();
  const calls = [];
  let cancelled = false;
  let started;
  const ready = new Promise(resolve => { started = resolve; });
  const pending = dispatchGemini('extract', 'synthetic', async () => new Response(new ReadableStream({
    pull() { started(); },
    cancel() { cancelled = true; return new Promise(() => {}); },
  })), { ...init(), signal: client.signal }, async () => assert.fail('must not parse'), ledger(calls));
  await ready;
  client.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(cancelled, true);
  assert.deepEqual(calls, ['extract']);
});
