import test from 'node:test';
import assert from 'node:assert/strict';
import { coachPlan, questionRequest, parsePlan } from '../shared/coach.ts';
import { historyState } from '../src/features/coach/history.ts';

test('coach request accepts only a bounded question and capability names',()=>{
  const input={question:'What is the fibre content?',tools:['product']};
  assert.deepEqual(questionRequest(input),input);
  assert.equal(questionRequest({...input,email:'private@example.com'}),undefined);
  assert.equal(questionRequest({...input,question:'x'.repeat(601)}),undefined);
});
test('model output cannot invent tools, numbers, references or answer text',()=>{
  assert.deepEqual(parsePlan({tool:'product',style:'brief'},['product']),{tool:'product',style:'brief'});
  for (const plan of [{tool:'diary',style:'brief'},{tool:'product',style:'brief',answer:'999 g'},{tool:'sql',style:'brief'}])
    assert.equal(parsePlan(plan,['product']),undefined);
});
test('coach handles urgent allergy symptoms and individualized treatment locally',()=>{
  assert.equal(coachPlan('My throat is closing after eating').safety,'urgent');
  assert.equal(coachPlan('Should I stop my medication?').safety,'medical');
});
test('disabled chat history cannot restore messages',()=>{
  assert.deepEqual(historyState('{"version":1,"enabled":false,"conversations":[{"id":"x"}]}').conversations,[]);
});

import { coachHistoryKey } from '../src/features/coach/history.ts';
import { coachTurn, questionPayload } from '../src/features/coach/orchestration.ts';
import { answerWithEvidence, boundedAnswer } from '../src/features/coach/evidence.ts';
import { handleCoach } from '../worker/coach.ts';
import { fixtureContext, fixtureDate, benchmarkCases } from './coach-fixtures.mjs';

const request = (input, headers={}) => new Request('https://foodlens.test/api/coach',{method:'POST',
  headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(input)});
const question={question:'What does INS 102 mean?',tools:['ingredient','education']};
const mocked = (data) => Response.json({candidates:[{content:{parts:[{text:JSON.stringify(data)}]}}]});

test('Worker enforces the allowlist, request limits, same origin and upstream quota',async()=>{
  const noSend=()=>{throw new Error('Provider should not be called');};
  assert.equal((await handleCoach(request(question,{Origin:'https://other.test'}),'redacted',noSend,()=>0)).status,403);
  assert.equal((await handleCoach(request({ ...question, privateNotes:'x'.repeat(4200) }),'redacted',noSend,()=>0)).status,413);
  assert.equal((await handleCoach(request(question),undefined,noSend,()=>0)).status,503);
  const limited=await handleCoach(request(question),'redacted',noSend,()=>21);
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get('Retry-After'),'21');
  const upstream=await handleCoach(request(question),'redacted',async()=>new Response(null,{status:429}),()=>0);
  assert.equal(upstream.status,429);
  assert.equal(upstream.headers.get('Retry-After'),'60');
  assert.equal((await handleCoach(request(question),'redacted',async()=>mocked({tool:'diary',style:'brief'}),()=>0)).status,502);
  const result=await handleCoach(request(question),'redacted',async()=>mocked({tool:'ingredient',style:'details'}),()=>0);
  assert.deepEqual(await result.json(),{tool:'ingredient',style:'details'});
});

test('consent gates sending and request contains no household records, prior conversations or account identifiers',async()=>{
  const context=fixtureContext();
  assert.equal(questionPayload(question.question,false,context),undefined);
  let count=0;
  const send=async (_url, init)=>{
    count++;
    assert.equal(init.credentials,'omit');
    const payload=JSON.parse(init.body);
    assert.deepEqual(Object.keys(payload),['question','tools']);
    assert.doesNotMatch(init.body,/Household|private-id|Private|product_name|previous turn/);
    return Response.json({tool:'ingredient',style:'brief'});
  };
  await coachTurn(question.question,context,{send});
  assert.equal(count,0);
  await coachTurn(question.question,context,{send,consent:true,previous:{question:'previous turn',tool:'diary'}});
  assert.equal(count,1);
  const safety=await coachTurn('My throat is closing after eating',context,{send,consent:true});
  assert.match(safety.result.answer,/emergency number/);
  assert.equal(count,1);
});

test('adversarial model responses cannot supply evidence or trigger a second tool call',async()=>{
  let count=0;
  const turn=await coachTurn('What does INS 102 mean?',{}, {consent:true,send:async()=>{
    count++;
    return Response.json({tool:'ingredient',style:'brief',answer:'999 g',url:'https://invalid.test'});
  }});
  assert.equal(count,1);
  assert.equal(turn.ai,false);
  assert.match(turn.notice,/local answer/);
  assert.match(turn.result.answer,/tartrazine/i);
  assert.doesNotMatch(JSON.stringify(turn.result),/999 g|invalid.test/);
  assert.deepEqual(boundedAnswer({answer:'test',sources:[{title:'bad',url:'javascript:alert(1)'}]}).sources,[]);
});

test('returns local evidence on quota or network failure and propagates user cancellation',async()=>{
  const limited=await coachTurn('What is dietary fibre?',{}, {consent:true,send:async()=>new Response(null,{status:429,headers:{'Retry-After':'42'}})});
  assert.equal(limited.retryAfter,42);
  assert.match(limited.result.answer,/bowel movements/);
  const failed=await coachTurn('What is dietary fibre?',{}, {consent:true,send:async()=>{throw new Error('Offline');}});
  assert.equal(failed.ai,false);
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(coachTurn('What is dietary fibre?',{}, {signal:controller.signal}),{name:'AbortError'});
});

test('local history uses distinct guest and account keys and clamps untrusted saved messages',()=>{
  assert.notEqual(coachHistoryKey('guest'),coachHistoryKey('account-a'));
  assert.notEqual(coachHistoryKey('account-a'),coachHistoryKey('account-b'));
  const saved=historyState(JSON.stringify({version:1,enabled:true,conversations:[{id:'saved',title:'History',turns:[
    {question:'q'.repeat(700),answer:'a'.repeat(4000)},{question:'invalid',answer:1}
  ]}]}));
  assert.equal(saved.conversations[0].turns.length,1);
  assert.equal(saved.conversations[0].turns[0].question.length,600);
  assert.equal(saved.conversations[0].turns[0].answer.length,3200);
});

for (const [query,tool,expected] of benchmarkCases) {
  test(`coach evidence fixture: ${query}`,async()=>{
    const turn=await coachTurn(query,fixtureContext(),{now:fixtureDate});
    assert.equal(turn.tool,tool);
    assert.match([turn.result.answer,...(turn.result.facts ?? [])].join(' '),expected);
  });
}

test('read-only tools keep records distinct and keep missing added sugar separate from total sugar',()=>{
  const context=fixtureContext();
  assert.match(answerWithEvidence('match','Explain my Match Score',{product:context.product},fixtureDate).answer,/choose/i);
  assert.match(answerWithEvidence('diary','Protein today',{...context,profile:{...context.profile,id:'second'}},fixtureDate).answer,/no food entries/i);
  assert.match(answerWithEvidence('comparison','Compare added sugar per 100 mL',context,fixtureDate).answer,/no comparable/i);
  assert.match(answerWithEvidence('diary','Protein on 2026-12-99',context,fixtureDate).answer,/exact date/i);
  assert.match(answerWithEvidence('product','What is in this product?',context,fixtureDate).facts.join(' '),/Declared allergens/);
  assert.ok(answerWithEvidence('product','How much protein?',context,fixtureDate).evidence.some(({photo})=>photo===1));
});

test('numeric claim citations include the applied regulation and original label wording',()=>{
  const result=answerWithEvidence('claims','Is the high fibre claim supported?',fixtureContext(),fixtureDate);
  assert.ok(result.sources.some(({url})=>new URL(url).hostname.endsWith('fssai.gov.in')));
  assert.ok(result.evidence.some(({photo,evidence})=>photo===1 && evidence==='High fibre'));
  assert.match(result.facts.join(' '),/8 g ÷ 400 kcal × 100 = 2 g/);
});

test('comparison, diary and statement evidence can be followed up with a different nutrient',async()=>{
  const result=await coachTurn('And protein?',fixtureContext(),{now:fixtureDate,previous:{
    question:'How much added sugar is recorded today?',tool:'diary'
  }});
  assert.equal(result.tool,'diary');
  assert.match(result.result.facts[0],/Protein: 6 g/);
});

test('explicit references to an unattached product or another person ask for clarification before uploading',async()=>{
  const context=fixtureContext();
  const send=()=>{throw new Error('Ambiguous references must stay local');};
  const options={now:fixtureDate,consent:true,send};
  const product=await coachTurn('How much protein is in Fixture alternative biscuit?',{
    ...context, product:context.product, comparison:undefined, knownProducts:[...context.comparison]
  },options);
  assert.match(product.result.answer,/choose.*product/i);
  const profile=await coachTurn('What did Jordan record today?',{
    ...context,knownProfiles:[context.profile,{id:'jordan',name:'Jordan'}]
  },options);
  assert.match(profile.result.answer,/choose.*profile/i);
});
