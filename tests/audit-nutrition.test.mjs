import {test} from 'node:test';
import assert from 'node:assert/strict';
import {datesInRange,trends,targetInsight} from '../src/features/nutrition/analytics.ts';
import {coachTurn} from '../src/features/coach/orchestration.ts';
import {answerWithEvidence} from '../src/features/coach/evidence.ts';
import {fixtureContext,fixtureDate} from './coach-fixtures.mjs';

test('AUD-05 an explicit missing nutrient never falls back to other nutrients',()=>{
  const context=fixtureContext();
  const answer=answerWithEvidence('product','How much caffeine is in the selected product?',context);
  assert.match(answer.answer,/caffeine.*unavailable/i);
  assert.doesNotMatch(JSON.stringify(answer),/protein|fibre|sodium|calcium/i);
  const zero=answerWithEvidence('product','How much sodium is in this product?',context);
  assert.match(zero.facts.join(),/Sodium: 0 mg/);
  assert.doesNotMatch(zero.facts.join(),/Fibre:/);
  assert.match(answerWithEvidence('product','How much does it have?',context).answer,/which nutrient/i);
});

test('AUD-05 label aliases and missing nutrients work in all three Coach languages',async()=>{
  const context=fixtureContext();
  for (const question of ['How much cobalamin is in the product?','इस उत्पाद में विटामिन बी१२ कितना है?', 'આ ઉત્પાદનમાં વિટામિન બી ૧૨ કેટલું છે?']) {
    const {result}=await coachTurn(question,context,{now:fixtureDate});
    assert.match(result.answer,/vitamin b12.*unavailable/i,question);
    assert.doesNotMatch(JSON.stringify(result),/fibre|calcium/i,question);
  }
  for (const question of ['How much dietary fiber is in the product?','इस उत्पाद में रेशा कितना है?', 'આ ઉત્પાદનમાં ફાઇબર કેટલું છે?']) {
    const {result}=await coachTurn(question,context,{now:fixtureDate});
    assert.match(result.facts.join(),/Fibre: 8 g/,question);
  }
});

test('AUD-05 follow-ups replace the prior nutrient while keeping the local context',async()=>{
  const context=fixtureContext();
  const previous={tool:'product',question:'How much protein is in the product?'};
  for (const question of ['And caffeine?', 'और कैफीन?', 'અને કૅફીન?']) {
    const turn=await coachTurn(question,context,{previous,now:fixtureDate,consent:true,send:async()=>Response.json({tool:'education',style:'brief'})});
    assert.equal(turn.tool,'product');
    assert.match(turn.result.answer,/caffeine.*unavailable/i);
    assert.doesNotMatch(turn.result.facts?.join()??'',/Protein:/i);
  }
});

test('AUD-06 rejects oversize ranges and preserves inclusive leap and calendar dates',()=>{
  assert.deepEqual(datesInRange('2023-01-01','2025-01-01'),[]);
  assert.equal(datesInRange('2024-01-01','2024-12-31').length,366);
  assert.deepEqual(datesInRange('2024-02-28','2024-03-01'),['2024-02-28','2024-02-29','2024-03-01']);
  const {diary}=fixtureContext();
  const entries=[{...diary.entries[0],day:'2024-03-10',time:'23:59',zone:'America/Los_Angeles'}];
  const series=trends(diary,entries,datesInRange('2024-03-09','2024-03-11'));
  assert.deepEqual(series.map(({count})=>count),[0,1,0]);
  assert.deepEqual(series[2].nutrients,[]);
});

test('AUD-07 an exclusive upper bound equal to the minimum is below the target',()=>{
  const target={kind:'min',low:5,id:'fibre',unit:'g'};
  const row={minimum:0,maximum:5,covered:1,total:1};
  assert.equal(targetInsight({...row,openMax:true},target),'recorded amount below target');
  assert.equal(targetInsight({...row,openMax:false},target),'recorded range overlaps a threshold');
  assert.equal(targetInsight({...row,openMax:true,total:2},target),'incomplete record');
});
