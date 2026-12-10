import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeAnalysis} from '../shared/packaged-food.ts';
import {calculatePortion} from '../src/features/nutrition/portion.ts';
import {aggregate, datesInRange, targetInsight, nutrientContribution} from '../src/features/nutrition/analytics.ts';
import {emptyDiary, upsertEntry, removeEntry, parseDiary, profileEntries} from '../src/features/nutrition/store.ts';

const reading=(field,value,unit='',evidence=value)=>({field,value,unit,basis:'',evidence});
function product(id='one',rows=[['Protein','20','g','Per 100 g'],['Fibre','<2','g','Per 100 g'],['Sodium','0','mg','Per 100 g'],
 ['Coenzyme Q10','25','mg','Per 100 g']], observations=[reading('product_name','Test food'),reading('package_weight','120','g','Net weight 120 g'),
 reading('serving_size','30','g','Serving size 2 pieces (30 g)')]) {
 const result=normalizeAnalysis({relationship:'same_product',photos:[{photo:1,quality:'readable',match:'same_product',identityEvidence:'',observations,
 nutrientStatements:rows.map(([name,amount,unit,basis])=>({name,amount,unit,basis,evidence:`${name} ${amount} ${unit} ${basis}`}))}]},1);
 return {id,result,photoCount:1};
}
const find=(values,id)=>values.find(x=>x.id===id);
test('calculates exactly from grams, a declared serving, package fractions and piece weights',()=>{
 const pack=product();
 for (const portion of [{unit:'g',quantity:30},{unit:'serving',quantity:1},{unit:'package',quantity:0.25},{unit:'piece',quantity:2}]) {
   const amounts=calculatePortion(pack,portion).nutrients;
   assert.equal(find(amounts,'protein').amount,6);
   assert.equal(find(amounts,'fibre').operator,'<');
   assert.equal(find(amounts,'sodium').amount,0);
   assert.equal(amounts.find(x=>x.name==='Coenzyme Q10').sources[0].photo,1);
 }
 assert.equal(calculatePortion(pack,{unit:'mL',quantity:30}).nutrients.length,0);
});
test('uses directly declared servings without serving mass and never includes prepared amounts by default',()=>{
 const pack=product('two',[['Protein','7','g','Per serving'],['Protein','20','g','Per 100 g as prepared']], [reading('product_name','Test food')]);
 assert.equal(find(calculatePortion(pack,{unit:'serving',quantity:2}).nutrients,'protein').amount,14);
 assert.equal(calculatePortion(pack,{unit:'g',quantity:100}).nutrients.length,0);
 assert.equal(calculatePortion(pack,{unit:'piece',quantity:1}).nutrients.length,0);
});
const entry=(id,profile='self',day='2026-12-08')=>({id,profile,day,time:'23:58',zone:'Asia/Kolkata',meal:'dinner',notes:'',portion:{unit:'g',quantity:30},origin:'scan'});
test('isolates profiles and preserves original snapshots across edits, storage and deletion',()=>{
 const a=product();
 const changed=product('one',[['Protein','90','g','Per 100 g']]);
 let state=upsertEntry(emptyDiary(),entry('first'),a);
 state=upsertEntry(state,entry('second','other'),changed);
 state=upsertEntry(state,{...entry('first'),portion:{unit:'g',quantity:60}});
 state=parseDiary(JSON.stringify(state));
 const history=profileEntries(state,'self');
 assert.equal(history.length,1);
 assert.equal(find(aggregate(state,history).nutrients,'protein').minimum,12);
 assert.equal(find(aggregate(state,profileEntries(state,'other')).nutrients,'protein').minimum,27);
 assert.equal(removeEntry(state,'first').entries.length,1);
});
test('counts missing readings and bounds, computes exact contribution only where supported',()=>{
 let state=upsertEntry(emptyDiary(),entry('first'),product());
 state=upsertEntry(state,entry('second'),product('second',[['Protein','10','g','Per 100 g']]));
 const daily=aggregate(state,state.entries);
 const fibre=find(daily.nutrients,'fibre');
 assert.equal(fibre.covered,1);
 assert.equal(fibre.total,2);
 assert.equal(fibre.maximum,0.6);
 assert.equal(fibre.openMax,true);
 const protein=find(daily.nutrients,'protein');
 assert.equal(protein.minimum,9);
 assert.equal(nutrientContribution(protein)[0].percent,100*6/9);
 assert.equal(nutrientContribution(fibre)[0].percent,undefined);
 assert.equal(nutrientContribution(find(daily.nutrients,'sodium'))[0].percent,undefined);
});
test('keeps empty calendar days missing and classifies recorded limits separately from goals',()=>{
 assert.deepEqual(datesInRange('2026-12-31','2027-01-02'),['2026-12-31','2027-01-01','2027-01-02']);
 assert.deepEqual(datesInRange('2026-02-30','2026-03-01'),[]);
 const target={id:'fibre',unit:'g',kind:'max',high:4};
 assert.equal(targetInsight({minimum:5,maximum:5,covered:1,total:2},target),'limit exceeded in the log');
 assert.equal(targetInsight({minimum:1,maximum:3,covered:1,total:2},target),'incomplete record');
 assert.equal(targetInsight({minimum:6,maximum:6,covered:1,total:1},{...target,kind:'min',low:5}),'target reached in the log');
});

test('snapshots do not change if the calling product is mutated after logging',()=>{
 const pack=product();
 const state=upsertEntry(emptyDiary(),entry('original'),pack);
 pack.result.nutrients.find(x=>x.id==='protein').value=100;
 assert.equal(find(aggregate(state,state.entries).nutrients,'protein').minimum,6);
});

test('historical days cross daylight-saving boundaries without creating zero days',async()=>{
 const {trends}=await import('../src/features/nutrition/analytics.ts');
 let state=upsertEntry(emptyDiary(),{...entry('a','self','2026-03-08'),zone:'America/Los_Angeles'},product());
 state=upsertEntry(state,{...entry('b','self','2026-03-10'),zone:'Asia/Kolkata'},product());
 const days=trends(state,state.entries,datesInRange('2026-03-08','2026-03-10'));
 assert.deepEqual(days.map(({count})=>count),[1,0,1]);
 assert.deepEqual(days[1].nutrients,[]);
});

test('nutrition is a separately consented dataset for the existing cloud sync',async()=>{
 const {chooseSync}=await import('../src/features/cloud/policy.ts');
 const {groups,normalizeDataset}=await import('../src/features/cloud/datasets.ts');
 const diary=upsertEntry(emptyDiary(),entry('first'),{...product(),thumbnail:'data:image/jpeg;base64,/9j/private'});
 assert.ok(Object.hasOwn(groups,'nutrition'));
 assert.equal(chooseSync(false,'diary','',undefined,0),'consent');
 assert.equal(normalizeDataset('nutrition',diary).entries.length,1);
 assert.equal(JSON.stringify(normalizeDataset('nutrition',diary)).includes('data:image'),false);
});
