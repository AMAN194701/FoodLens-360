// Synthetic labels and consumption records used only for performance measurement.
import assert from 'node:assert/strict';
import {normalizeAnalysis} from '../shared/packaged-food.ts';
import {aggregate,datesInRange,trends} from '../src/features/nutrition/analytics.ts';
import {parseDiary} from '../src/features/nutrition/store.ts';
const days=datesInRange('2026-10-01','2026-12-09');
const kinds=['Energy','Protein','Carbohydrates','Fibre','Total sugars','Added sugars','Sodium','Vitamin C',
  'Magnesium','Calcium','Iron','Potassium','Fat','Saturated fat','Trans fat','Zinc','Cholesterol','Other compound'];
const snapshots=Object.fromEntries(Array.from({length:50},(_,i)=>[`snap-${i}`,{id:`item-${i}`,photoCount:1,
  result:normalizeAnalysis({relationship:'same_product',photos:[{photo:1,match:'same_product',quality:'readable',identityEvidence:'',observations:[],
    nutrientStatements:kinds.map((name,index)=>{
      const unit=index===0?'kcal':index>5&&index<12?'mg':'g';
      const amount=String(index+i+1);
      return {name,amount,unit,basis:'Per 100 g',evidence:`${name} ${amount} ${unit} Per 100 g`};
    })}]},1)}]));
const table=[];
for(const size of [100,1000,5000]) {
  const entries=Array.from({length:size},(_,i)=>({id:`entry-${i}`,snapshot:`snap-${i%50}`,profile:'benchmark',
    day:days[i%days.length],time:'12:00',zone:'Asia/Kolkata',meal:'lunch',notes:'',origin:'scan',portion:{quantity:20+i%13,unit:'g'},
    createdAt:'2026-12-10T00:00:00.000Z',updatedAt:'2026-12-10T00:00:00.000Z'}));
  const timings=[];
  let nutrients=0;
  const json=JSON.stringify({version:1,entries,snapshots,targets:{}});
  for(let sample=0;sample<9;sample++){
    const begin=performance.now();
    const diary=parseDiary(json);
    const parsed=performance.now();
    const total=aggregate(diary,diary.entries);
    const aggregated=performance.now();
    const daily=trends(diary,diary.entries,days);
    const end=performance.now();
    assert.equal(daily.reduce((sum,day)=>sum+day.count,0),size);
    assert.equal(total.nutrients.find(x=>x.id==='protein').covered,size);
    nutrients=total.nutrients.length;
    timings.push([parsed-begin,aggregated-parsed,end-aggregated]);
  }
  const median=(i)=>Number(timings.map((time)=>time[i]).sort((a,b)=>a-b)[4].toFixed(2));
  table.push({entries:size,snapshots:50,nutrients,jsonBytes:Buffer.byteLength(json),parseMs:median(0),aggregateMs:median(1),trendMs:median(2)});
}
console.table(table);
