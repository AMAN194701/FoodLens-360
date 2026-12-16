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
import { coachTurn } from '../src/features/coach/orchestration.ts';
import { answerWithEvidence, boundedAnswer } from '../src/features/coach/evidence.ts';
import { handleRequest } from '../worker/index.ts';
import { fixtureContext, fixtureDate, benchmarkCases } from './coach-fixtures.mjs';

test('the retired Worker endpoint rejects typed questions before admission or provider dispatch',async()=>{
  const noSend=()=>assert.fail('Retired endpoint attempted to dispatch');
  const noQuota={idFromName:()=>assert.fail('Retired endpoint requested a quota lease')};
  for (const method of ['GET','POST']) {
    const options={method, headers:{'Content-Type':'application/json'}};
    if (method==='POST') options.body=JSON.stringify({question:'Synthetic private text',tools:['education']});
    const input=new Request('https://foodlens.test/api/coach',options);
    const result=await handleRequest(input,{GEMINI_API_KEY:'synthetic',GEMINI_ENABLED:'true',GEMINI_QUOTA:noQuota},noSend);
    assert.equal(result.status,404);
    assert.doesNotMatch(await result.text(),/Synthetic private text/);
  }
});

test('legacy question handling keeps evidence and urgent guidance on-device',async()=>{
  const context=fixtureContext();
  const turn=await coachTurn('What does INS 102 mean?',context,{previous:{question:'previous turn',tool:'ingredient'}});
  assert.equal(turn.ai,false);
  assert.match(turn.result.answer,/tartrazine/i);
  const safety=await coachTurn('My throat is closing after eating',context);
  assert.match(safety.result.answer,/emergency number/);
  assert.equal(safety.ai,false);
});

test('local question evidence keeps answers and references bounded',async()=>{
  const turn=await coachTurn('What does INS 102 mean?',{});
  assert.equal(turn.ai,false);
  assert.match(turn.result.answer,/tartrazine/i);
  assert.doesNotMatch(JSON.stringify(turn.result),/999 g|invalid.test/);
  assert.deepEqual(boundedAnswer({answer:'test',sources:[{title:'bad',url:'javascript:alert(1)'}]}).sources,[]);
});

test('legacy question handling returns local evidence and propagates cancellation',async()=>{
  const turn=await coachTurn('What is dietary fibre?',{});
  assert.equal(turn.ai,false);
  assert.match(turn.result.answer,/bowel movements/);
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
  assert.match(answerWithEvidence('comparison','Compare added sugar per 100 mL',context,fixtureDate).answer,/no comparable/i);
  assert.match(answerWithEvidence('product','What is in this product?',context,fixtureDate).facts.join(' '),/Declared allergens/);
  assert.ok(answerWithEvidence('product','How much protein?',context,fixtureDate).evidence.some(({photo})=>photo===1));
});

test('numeric claim citations include the applied regulation and original label wording',()=>{
  const result=answerWithEvidence('claims','Is the high fibre claim supported?',fixtureContext(),fixtureDate);
  assert.ok(result.sources.some(({url})=>new URL(url).hostname.endsWith('fssai.gov.in')));
  assert.ok(result.evidence.some(({photo,evidence})=>photo===1 && evidence==='High fibre'));
  assert.match(result.facts.join(' '),/8 g ÷ 400 kcal × 100 = 2 g/);
});

test('comparison and statement evidence can be followed up with a different nutrient',async()=>{
  const result=await coachTurn('And protein?',fixtureContext(),{now:fixtureDate,previous:{
    question:'Compare added sugar in my products',tool:'comparison'
  }});
  assert.equal(result.tool,'comparison');
  assert.match(result.result.facts.join(' '),/Protein: 30 g/);
});

test('explicit references to an unattached product or another person ask for clarification before uploading',async()=>{
  const context=fixtureContext();
  const send=()=>{throw new Error('Ambiguous references must stay local');};
  const options={now:fixtureDate,consent:true,send};
  const product=await coachTurn('How much protein is in Fixture alternative biscuit?',{
    ...context, product:context.product, comparison:undefined, knownProducts:[...context.comparison]
  },options);
  assert.match(product.result.answer,/choose.*product/i);
  const profile=await coachTurn('What is suitable for Jordan?',{
    ...context,knownProfiles:[context.profile,{id:'jordan',name:'Jordan'}]
  },options);
  assert.match(profile.result.answer,/choose.*profile/i);
});
