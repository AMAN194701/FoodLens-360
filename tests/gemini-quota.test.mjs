import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dispatchGemini, GeminiQuotaError, model } from '../worker/gemini-dispatch.ts';
import { nextQuotaDay, parseQuotaPolicy, retrySeconds } from '../worker/gemini-quota-policy.ts';
import worker, { handleRequest } from '../worker/index.ts';
import { jpegBytes } from './image-fixtures.mjs';
import { defaultIntake } from '../shared/planner.ts';
import { buildPlannerApiPayload } from '../shared/planner-engine.ts';

const cap={minute:5,day:25,concurrent:3};
const calls={...cap,primaryReserve:{minute:1,day:2,concurrent:1}};
const policy={client:cap,ingress:cap,project:calls,models:{[model]:calls}};

test('the budget policy requires explicit caps and validates its reserves and model names',()=>{
  assert.deepEqual(parseQuotaPolicy(JSON.stringify(policy)).models.get(model),calls);
  for (const data of [{},{...policy,client:{...cap,minute:0}},{...policy,models:{}},
    {...policy,models:{'bad/model':calls}},{...policy,project:{...calls,primaryReserve:{...cap,day:26}}},
    {...policy,project:{...calls,concurrent:1.5}}]) assert.equal(parseQuotaPolicy(JSON.stringify(data)),undefined);
});

test('Pacific calendar boundaries include the 23 and 25 hour DST days',()=>{
  assert.equal(nextQuotaDay(Date.parse('2026-03-08T08:00:00Z')),Date.parse('2026-03-09T07:00:00Z'));
  assert.equal(nextQuotaDay(Date.parse('2026-11-01T07:00:00Z')),Date.parse('2026-11-02T08:00:00Z'));
  assert.equal(nextQuotaDay(Date.parse('2026-12-31T08:00:00Z')),Date.parse('2027-01-01T08:00:00Z'));
  assert.equal(retrySeconds('Thu, 17 Dec 2026 00:00:04 GMT',Date.parse('2026-12-17T00:00:00Z')),4);
  assert.equal(retrySeconds('invalid'),60);
});

test('dispatcher consumes the response before releasing and retains ambiguous network leases',async()=>{
  const events=[];
  const meter={reserve:async stage=>{
    events.push(stage);
    return {deadline:Date.now()+1000,release:async()=>events.push('release')};
  },cooldown:async seconds=>events.push(['cooldown',seconds])};
  const init={body:'{}',signal:new AbortController().signal};
  await dispatchGemini('summary','synthetic',async()=>Response.json({}),init,async response=>{
    await response.json();events.push('consumed');
  },meter);
  assert.deepEqual(events,['summary','consumed','release']);
  await assert.rejects(dispatchGemini('planner','synthetic',async()=>{throw Error('synthetic interruption');},init,()=>{},meter));
  assert.deepEqual(events,['summary','consumed','release','planner']);
  await assert.rejects(dispatchGemini('recover','synthetic',async()=>Response.json({error:{details:[{retryDelay:'2.2s'}]}},{status:429}),init,()=>{},meter),
    error=>error instanceof GeminiQuotaError && error.upstream && error.retryAfter===3);
  assert.deepEqual(events.slice(-3),['recover',['cooldown',3],'release']);
});

test('the public Worker fails closed without a ledger and does not expose operator control',async()=>{
  const body=JSON.stringify({question:'What is fibre?',tools:['education']});
  const headers={'Content-Type':'application/json'};
  for (const path of ['/api/planner','/api/packaged-food/analyze']) {
    const request=new Request(`https://phase2.test${path}`,{method:'POST',headers,body});
    const response=await worker.fetch(request,{GEMINI_API_KEY:'synthetic',GEMINI_ENABLED:'true'});
    assert.equal(response.status,503);
    assert.equal(request.bodyUsed,false);
    assert.equal(response.headers.get('Cache-Control'),'no-store');
  }
  assert.equal((await worker.fetch(new Request('https://phase2.test/control',{method:'POST',body:'{"halted":true}'}),{})).status,404);
});

test('the Scanner and Planner distinguish local limits, Gemini throttling and provider unavailability', async () => {
  const origin = 'http://localhost:8787';
  const expires = () => Date.now() + 50_000;
  const env = {
    GEMINI_API_KEY: 'synthetic', GEMINI_ENABLED: 'true', GEMINI_APP_ORIGIN: origin,
    GEMINI_QUOTA_SCOPE: 'test', GEMINI_CLIENT_HMAC_KEY: 'synthetic-quota-fixture-only-value',
  };
  for (const path of ['/api/packaged-food/analyze', '/api/planner']) {
    const request = () => {
      if (path === '/api/planner') return new Request(origin + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(buildPlannerApiPayload(defaultIntake())),
      });
      const body = new FormData();
      body.append('images', new Blob([jpegBytes], { type: 'image/jpeg' }), 'fixture.jpg');
      return new Request(origin + path, { method: 'POST', body });
    };
    for (const [blockedOperation, reason, status, upstreamStatus, code, message, retry] of [
      ['admit', undefined, 429, undefined, 'analysis_rate_limited', /FoodLens.*local.*request limit/i, '25'],
      ['reserve', undefined, 429, undefined, 'analysis_rate_limited', /FoodLens.*local.*request limit/i, '25'],
      ['admit', 'provider_cooldown', 429, undefined, 'gemini_quota', /Gemini.*temporarily limiting requests/i, '25'],
      [undefined, undefined, 429, 429, 'gemini_quota', /Gemini.*temporarily limiting requests/i, '45'],
      [undefined, undefined, 503, 503, 'gemini_unavailable', /Gemini is temporarily unavailable/i, null],
    ]) {
      let providerCalls = 0;
      let cooldowns = 0;
      const quota = { idFromName: () => 'local', get: () => ({ async fetch(url) {
        const operation = new URL(url).pathname.slice(1);
        if (operation === blockedOperation) return Response.json({ retryAfter: 25, reason }, { status: 429 });
        if (operation === 'admit' || operation === 'reserve') return Response.json({ expires: expires() });
        if (operation === 'cooldown') cooldowns++;
        return new Response(null, { status: 204 });
      } }) };
      const response = await handleRequest(request(), { ...env, GEMINI_QUOTA: quota }, async () => {
        providerCalls++;
        assert.ok(upstreamStatus);
        return new Response(null, { status: upstreamStatus, headers: upstreamStatus === 429 ? { 'Retry-After': '45' } : {} });
      });
      const body = await response.json();
      assert.equal(response.status, status);
      assert.equal(body.code, code);
      assert.match(body.error, message);
      assert.doesNotMatch(body.error, /free.tier|daily quota/i);
      assert.equal(response.headers.get('Retry-After'), retry);
      assert.equal(providerCalls, upstreamStatus ? 1 : 0);
      assert.equal(cooldowns, upstreamStatus === 429 ? 1 : 0);
    }
  }
});
