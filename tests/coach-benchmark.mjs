import {performance} from 'node:perf_hooks';
import {coachTurn} from '../src/features/coach/orchestration.ts';
import {fixtureContext, fixtureDate, benchmarkCases} from './coach-fixtures.mjs';

const context=fixtureContext();
const times=[];
let selections=0, expectedEvidence=0, expectedSources=0, checkedSources=0;
for (let run=0;run<30;run++) {
  for (const [query,tool,expected] of benchmarkCases) {
    const start=performance.now();
    const turn=await coachTurn(query,context,{now:fixtureDate});
    const elapsed=performance.now()-start;
    if (run>0) times.push(elapsed);
    if (run!==0) continue;
    selections+=Number(turn.tool===tool);
    expectedEvidence+=Number(expected.test([turn.result.answer,...(turn.result.facts??[])].join(' ')));
    const domains=tool==='claims'?['fssai.gov.in']:tool==='ingredient'?['doi.org','efsa.europa.eu','fao.org','fda.gov','europa.eu','who.int']
      :tool==='education'?['fda.gov']:[];
    if(domains.length){
      checkedSources++;
      expectedSources+=Number(turn.result.sources?.length>0 && turn.result.sources.every(({url})=>
        domains.some((domain)=>new URL(url).hostname===domain || new URL(url).hostname.endsWith('.'+domain))));
    }
  }
}
times.sort((a,b)=>a-b);
console.log(JSON.stringify({fixtureCount:benchmarkCases.length,correctToolOrSafety:selections,expectedEvidence,
  correctSourceCases:expectedSources,checkedSourceCases:checkedSources,measurements:times.length,
  medianMs:+times[Math.floor(times.length*.5)].toFixed(3),p95Ms:+times[Math.floor(times.length*.95)].toFixed(3)},null,2));
