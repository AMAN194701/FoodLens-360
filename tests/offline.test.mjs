import {test} from 'node:test';
import assert from 'node:assert/strict';
import {languageFrom, translate, formats} from '../src/features/i18n/locale.ts';
import {draftState, validateDraftPhotos} from '../src/features/offline/drafts.ts';
import {localizedQuestion} from '../src/features/i18n/coach.ts';
import {readFileSync} from 'node:fs';

test('language fallback preserves unknown strings and named evidence',()=>{
  assert.equal(languageFrom('xx'),'en');
  assert.equal(translate('hi','Food Scanner'),'खाद्य स्कैनर');
  const source='Protein ≥0.005 g | INS 102';
  assert.equal(translate('gu',source),source);
});
test('formatting follows the selected locale with no change to stored values',()=>{
  assert.equal(formats('hi').currency(123456.78,'INR'),new Intl.NumberFormat('hi-IN',{style:'currency',currency:'INR'}).format(123456.78));
  assert.equal(formats('gu').date(new Date(2026,11,10)),new Intl.DateTimeFormat('gu-IN',{dateStyle:'medium'}).format(new Date(2026,11,10)));
});
test('localized coach patterns keep source IDs and dates intact',()=>{
  assert.match(localizedQuestion('INS 102 શું છે?'),/INS 102/);
  assert.match(localizedQuestion('INS ૧૦૨ શું છે?'),/INS 102/);
  assert.match(localizedQuestion('इस उत्पाद में प्रोटीन कितना है?'),/protein.*product/i);
  assert.match(localizedQuestion('2026-12-10 அன்று'),/2026-12-10/);
});
test('draft transitions never imply analysis after a captured photo or failed request',()=>{
  assert.equal(draftState(undefined,true),'pending');
  assert.equal(draftState({attempts:1,retryAt:2000,approvedAt:999},true,1000),'waiting');
  assert.equal(draftState({attempts:1,retryAt:2000,approvedAt:999},true,3000),'pending');
  assert.equal(draftState(undefined,false),'offline');
  assert.equal(validateDraftPhotos([]),false);
  assert.equal(validateDraftPhotos([new File(['test'],'file.jpg',{type:'image/jpeg'})]),true);
  assert.equal(validateDraftPhotos([new File(['test'],'script.svg',{type:'image/svg+xml'})]),false);
});
test('manifest has standalone start URL and separate maskable icon',()=>{
  const manifest=JSON.parse(readFileSync(new URL('../public/manifest.webmanifest',import.meta.url)));
  assert.equal(manifest.start_url,'/');
  assert.equal(manifest.scope,'/');
  assert.equal(manifest.display,'standalone');
  assert.ok(manifest.icons.some(({purpose,sizes})=>purpose==='maskable' && sizes==='512x512'));
});

import vm from 'node:vm';
import {foodLensMatch} from '../src/features/profiles/match-score.ts';
import {coachTurn} from '../src/features/coach/orchestration.ts';
import {coachDisplay} from '../src/features/i18n/coach-display.ts';
import {fixtureContext,fixtureDate} from './coach-fixtures.mjs';

test('changing display language does not change verified inputs, calculation or evidence',async()=>{
  const context=fixtureContext();
  const before=structuredClone(context.product.result);
  const score=foodLensMatch(context.product.result,context.profile.goals);
  const question='इस उत्पाद में प्रोटीन कितना है?';
  const turn=await coachTurn(question,context,{now:fixtureDate,localQuestion:localizedQuestion(question)});
  assert.equal(turn.tool,'product');
  assert.match(coachDisplay('hi',turn.result.facts.find(f=>/^Protein:/.test(f))),/प्रोटीन: 20 g/);
  assert.match(coachDisplay('gu',turn.result.facts.find(f=>/^Protein:/.test(f))),/પ્રોટીન: 20 g/);
  assert.deepEqual(context.product.result,before);
  assert.equal(score.score,foodLensMatch(context.product.result,context.profile.goals).score);
  assert.match(turn.result.evidence.find(e=>/protein/i.test(e.evidence)).evidence,/per 100 g/);
});

test('service worker only responds to configured public routes and never intercepts private network traffic',()=>{
  const appOrigin='https://foodlens.test';
  const events={};
  const source=readFileSync('scripts/service-worker.js','utf8').replace("'__CACHE__'","'test-cache'").replace("'__ASSETS__'","['/index.html']");
  vm.runInNewContext(source,{
    URL,Response,AbortSignal,fetch:()=>Promise.resolve(new Response('body')),
    self:{location:{origin:appOrigin},addEventListener:(name,callback)=>events[name]=callback},
  });
  const intercept=(path,{method='GET',headers={},mode='navigate'}={})=>{
    let intercepted=false;
    events.fetch({request:{url:new URL(path,appOrigin).href,method,headers:new Headers(headers),mode},respondWith:()=>{intercepted=true;}});
    return intercepted;
  };
  assert.equal(intercept('/history'),true);
  assert.equal(intercept('/nutrition'),false);
  assert.equal(intercept('/history?token=example'),false);
  assert.equal(intercept('/auth/callback'),false);
  assert.equal(intercept('/api/coach',{method:'POST'}),false);
  assert.equal(intercept('/api/packaged-food/analyze',{method:'POST'}),false);
  assert.equal(intercept('/api/catalogue'),false);
  assert.equal(intercept('https://supabase.test/auth/v1/token'),false);
  assert.equal(intercept('/history',{headers:{Authorization:'Bearer example'}}),false);
});

test('installed worker version reacts to explicit activation only',()=>{
  const events={};
  let activations=0;
  const source=readFileSync('scripts/service-worker.js','utf8');
  vm.runInNewContext(source,{
    self:{addEventListener:(name,callback)=>events[name]=callback,skipWaiting:()=>{activations++;return Promise.resolve();}},
  });
  for(const [data,type] of [['reload','window'],['FOODLENS_ACTIVATE','worker'],['FOODLENS_ACTIVATE','window']]){
    events.message({data,source:{type},waitUntil:()=>{}});
  }
  assert.equal(activations,1);
});
