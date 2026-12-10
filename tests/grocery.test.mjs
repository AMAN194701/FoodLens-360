import {test} from 'node:test';
import assert from 'node:assert/strict';
import {solveBasket} from '../src/features/basket/solver.ts';
import {basketCost, basketNutrition, replacementQuantity, buildProblem, proposalChanges} from '../src/features/basket/model.ts';
import {emptyBasket, parseBasket, changeBasket} from '../src/features/basket/store.ts';
import {normalizeAnalysis} from '../shared/packaged-food.ts';

const opt=(id,cost,quality=0,extra={})=>({id,cost,quality,substitution:id!=='original',brandChange:false,...extra});
const req=(id,category,options)=>({id,category,options});
const solve=(requirements,mode='balanced',budget=1600,caps={},maxNodes)=>solveBasket({requirements,mode,budget,caps},{maxNodes});
test('solves the shared budget and a category cap across all requirements',()=>{
  const requirements=[req('a','cereal',[opt('original',400),opt('a2',800,0.7)]),req('b','cereal',[opt('original',400),opt('b2',700,0.9)]),req('c','juice',[opt('original',300)])];
  const result=solve(requirements,'nutrition',1600,{cereal:1200});
  assert.equal(result.status,'exact');
  assert.deepEqual(result.selected.map(x=>x.id),['original','b2','original']);
  assert.equal(result.cost,1400);
  assert.equal(solve(requirements,'nutrition',1000).status,'infeasible');
  assert.match(solve(requirements,'nutrition',1600,{cereal:700}).reason,/category.*cereal/i);
});
test('bounded search preserves feasibility, deterministic outcomes and mode differences',()=>{
  const rows=[req('a','cereal',[opt('original',600),opt('cheap',300,0.1),opt('nourish',950,0.8)])];
  assert.equal(solve(rows,'nutrition').selected[0].id,'nourish');
  assert.equal(solve(rows,'savings').selected[0].id,'cheap');
  const bounded=solve(rows,'nutrition',1600,{},0);
  assert.equal(bounded.status,'bounded');
  assert.equal(bounded.cost,300);
  assert.deepEqual(solve(rows),solve(rows));
});

function product(id,name,pack='300',basis='Per 100 g',sugar='8',price=60,warning='') {
  const read=(field,value,unit='',evidence=value)=>({field,value,unit,basis:'',evidence});
  const obs=[read('product_name',name),read('brand','Test foods'),read('package_weight',pack,'g',`Net weight ${pack} g`),
    read('declared_allergens','Milk','','Contains milk'),read('precautionary_allergens','Soy','','May contain soy')];
  if(warning) obs.push(read('warnings',warning));
  const nutrients=[['Added sugars',sugar,'g'],['Protein','8','g'],['Fibre','5','g'],['Saturated fat','2','g'],['Sodium','200','mg'],['Zinc','4','mg']];
  const result=normalizeAnalysis({relationship:'same_product',photos:[{photo:1,quality:'readable',match:'same_product',identityEvidence:'',
    observations:obs,ingredientsEvidence:'Ingredients: Wheat flour, Sugar.',
    nutrientStatements:nutrients.filter(x=>x[1]!==undefined).map(([name,amount,unit])=>({name,amount,unit,basis,evidence:`${name} ${amount} ${unit} ${basis}`}))}]},1);
  return {id,photoCount:1,result,...(price===null?{}:{purchase:{amount:price,currency:'INR'}})};
}
const row=(p,quantity=1)=>({id:p.id,product:p,quantity,minimum:quantity,maximum:99,locked:false,substitute:true,resize:true,preferBrand:false,members:[]});
test('prices use minor units, exclude MRP from purchase cost, and account for unknowns and zero',()=>{
  const priced=row(product('a','First biscuit','300',undefined,'8',0),2);
  const unknown=row(product('b','Second biscuit','300',undefined,'8',null));
  assert.deepEqual(basketCost([priced,unknown],'INR'),{subtotal:0,complete:false,missing:1,packages:3,categories:{'en:biscuits':0}});
});
test('totals compatible dynamic nutrients, keeps bounded readings and counts missing entries',()=>{
  const a=row(product('a','First biscuit','300',undefined,'<8'),2);
  const b=row(product('b','Second biscuit','300','Per 100 mL','2'));
  const amounts=basketNutrition([a,b]);
  const sugar=amounts.find(x=>x.id==='added_sugars');
  assert.equal(sugar.maximum,48);
  assert.equal(sugar.openMax,true);
  assert.equal(sugar.covered,1);
  assert.equal(amounts.find(x=>x.id==='zinc').minimum,0.024);
  assert.equal(replacementQuantity(a,product('small','Small biscuit','100')),6);
  assert.equal(replacementQuantity({...a,resize:false},product('small','Small biscuit','100')),undefined);
});
test('allows safe household assignments independently and blocks unsafe locked requirements',()=>{
  const p=product('a','First biscuit');
  const state={...emptyBasket(),items:[row(p)],budget:10000,shopping:'household',members:['milk','other']};
  const profiles=[{id:'milk',name:'Milk allergy',goals:[],allergies:['milk'],custom:''},{id:'other',name:'Other',goals:[],allergies:[],custom:''}];
  assert.equal(buildProblem({...state,items:[{...row(p),locked:true}]},profiles,[]).requirements[0].options.length,0);
  assert.equal(buildProblem({...state,items:[{...row(p),members:['other']}]},profiles,[]).requirements[0].options.length,1);
  const warning=product('warning','Warning biscuit','300',undefined,'4',55,'Contains a manufacturer warning');
  assert.equal(buildProblem({...state,items:[{...row(warning),members:['other']}]},profiles,[]).requirements[0].options.length,0);
});
test('persists snapshots, saves a proposal and restores edited lines locally',()=>{
  const p=product('a','First biscuit');
  let state=changeBasket(emptyBasket(),{type:'add',product:p});
  assert.equal(state.items.length,1);
  const original=state;
  state=changeBasket(state,{type:'apply',items:[{...state.items[0],quantity:3}]});
  state=parseBasket(JSON.stringify(state));
  assert.equal(state.items[0].quantity,3);
  assert.equal(state.items[0].product.result.status,'success');
  state=changeBasket(state,{type:'restore'});
  assert.deepEqual(state.items,original.items);
  state=changeBasket(state,{type:'remove',id:state.items[0].id});
  assert.equal(state.items.length,0);
  assert.equal(state.library.length,1);
});
test('eligible alternatives preserve direction and package requirements and explain real changes',()=>{
  const source=product('source','First biscuit','300',undefined,'8',60);
  const alternative=product('alt','Second biscuit','150',undefined,'0',22);
  const state={...emptyBasket(),budget:10000,mode:'nutrition',items:[row(source)]};
  const problem=buildProblem(state,[],[alternative]);
  const solution=solveBasket(problem);
  assert.equal(solution.status,'exact');
  assert.equal(solution.selected[0].id,alternative.id);
  assert.equal(solution.selected[0].quantity,2);
  assert.equal(solution.cost,4400);
  const sugars=proposalChanges(state.items,[{...row(alternative),quantity:2}]).find(x=>x.id==='added_sugars');
  assert.equal(sugars.difference,-24);
  assert.equal(sugars.percent,-100);
});

test('saves named baskets with their period, caps and product evidence',()=>{
  const p=product('a','First biscuit');
  let state=changeBasket(emptyBasket(),{type:'add',product:p});
  state=changeBasket(state,{type:'settings',patch:{budget:9900,period:'week',caps:{'en:biscuits':6500}}});
  state=changeBasket(state,{type:'save-plan',title:'Week 1'});
  state=changeBasket(state,{type:'clear'});
  state=parseBasket(JSON.stringify(state));
  state=changeBasket(state,{type:'load-plan',title:'Week 1'});
  assert.equal(state.budget,9900);
  assert.equal(state.period,'week');
  assert.equal(state.caps['en:biscuits'],6500);
  assert.equal(state.items[0].product.result.status,'success');
});

test('product and price eligibility survives provider failure and repeated catalogue lookups reuse a cached response',async()=>{
  const {lookupCatalogue}=await import('../src/features/alternatives/catalogue-client.ts');
  const signal=new AbortController().signal;
  await assert.rejects(lookupCatalogue('en:test-timeout','',signal,async()=>{throw new Error('Offline');}),/Offline/);
  let calls=0;
  const send=async()=>{calls++;return Response.json({candidates:[]});};
  assert.deepEqual((await lookupCatalogue('en:test-cache','',signal,send)).candidates,[]);
  await lookupCatalogue('en:test-cache','',signal,send);
  assert.equal(calls,1);
  const state={...emptyBasket(),mode:'savings',items:[row(product('a','First biscuit'))],budget:7000};
  assert.equal(solveBasket(buildProblem(state,[],[])).status,'exact');
  assert.equal((await lookupCatalogue('en:test-quota','',signal,async()=>new Response(null,{status:429,headers:{'Retry-After':'5'}}))).retryAfter,5);
});

test('zero-duration optimization returns a feasible bounded basket and never treats missing cost as zero',()=>{
  const rows=[req('sample','cereal',[opt('original',100),opt('better',100,0.3)])];
  assert.equal(solveBasket({requirements:rows,mode:'balanced',budget:100,caps:{}},{timeMs:0}).status,'bounded');
  const unknown=row(product('a','First biscuit','300',undefined,'8',null));
  const state={...emptyBasket(),items:[unknown],budget:0};
  assert.equal(solveBasket(buildProblem(state,[],[])).status,'infeasible');
});

test('rejects an unpriced substitute from budget solutions and retains it as nutrition-only evidence',async()=>{
  const {lineOptions}=await import('../src/features/basket/model.ts');
  const original=row(product('a','First biscuit'));
  const unknown=product('b','Second biscuit','300',undefined,'0',null);
  const state={...emptyBasket(),items:[original],budget:5000};
  const choices=lineOptions(state,original,[],[unknown]);
  assert.equal(choices.unpriced[0].id,unknown.id);
  assert.equal(solveBasket(buildProblem(state,[],[unknown])).status,'infeasible');
  const rejected={...unknown,purchase:{currency:'INR',amount:40}};
  assert.equal(lineOptions(state,{...original,locked:true},[],[rejected]).eligible.length,1);
});

test('reports locked items as the binding budget constraint',()=>{
  const fixed={...req('locked','cereal',[opt('original',1200)]),locked:true};
  assert.match(solve([fixed],'balanced',1100).reason,/Locked products alone/);
});

test('AUD-15 savings candidates still need a nutritional improvement',()=>{
  const source=product('source','First biscuit','300',undefined,'8',60);
  const equivalent=product('alt','Second biscuit','300',undefined,'8',22);
  const state={...emptyBasket(),budget:10000,mode:'savings',items:[row(source)]};
  const problem=buildProblem(state,[],[equivalent]);
  assert.deepEqual(problem.requirements[0].options.map(({product})=>product.id),['source']);
});
