import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dispatchGemini, GeminiQuotaError, model } from '../worker/gemini-dispatch.ts';
import { nextQuotaDay, parseQuotaPolicy, retrySeconds } from '../worker/gemini-quota-policy.ts';
import worker from '../worker/index.ts';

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
  await dispatchGemini('coach','synthetic',async()=>Response.json({}),init,async response=>{
    await response.json();events.push('consumed');
  },meter);
  assert.deepEqual(events,['coach','consumed','release']);
  await assert.rejects(dispatchGemini('planner','synthetic',async()=>{throw Error('synthetic interruption');},init,()=>{},meter));
  assert.deepEqual(events,['coach','consumed','release','planner']);
  await assert.rejects(dispatchGemini('recover','synthetic',async()=>Response.json({error:{details:[{retryDelay:'2.2s'}]}},{status:429}),init,()=>{},meter),
    error=>error instanceof GeminiQuotaError && error.upstream && error.retryAfter===3);
  assert.deepEqual(events.slice(-3),['recover',['cooldown',3],'release']);
});

test('the public Worker fails closed without a ledger and does not expose operator control',async()=>{
  const body=JSON.stringify({question:'What is fibre?',tools:['education']});
  const headers={'Content-Type':'application/json'};
  for (const path of ['/api/coach','/api/planner','/api/packaged-food/analyze']) {
    const request=new Request(`https://phase2.test${path}`,{method:'POST',headers,body});
    const response=await worker.fetch(request,{GEMINI_API_KEY:'synthetic',GEMINI_ENABLED:'true'});
    assert.equal(response.status,503);
    assert.equal(request.bodyUsed,false);
    assert.equal(response.headers.get('Cache-Control'),'no-store');
  }
  assert.equal((await worker.fetch(new Request('https://phase2.test/control',{method:'POST',body:'{"halted":true}'}),{})).status,404);
});
