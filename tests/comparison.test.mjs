import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeAnalysis } from '../shared/packaged-food.ts';
import { comparisonRows, comparisonBases, compareMatches, comparisonPrice } from '../src/features/comparison/compare.ts';
import { updateComparison, parseComparison } from '../src/features/comparison/store.ts';

const obs = (field,value,unit='',evidence=value) => ({field,value,unit,evidence,basis:''});
const basic = [['Protein','g','10'],['Dietary fibre','g','6'],['Added sugars','g','0'],['Sodium','mg','110'],['Saturated fat','g','1']];
function scan(id, { name = `Example biscuit ${id}`, basis='Per 100 g', rows=basic, observations=[] } = {}) {
  const result = normalizeAnalysis({relationship:'same_product', photos:[{photo:1,quality:'readable',match:'same_product',identityEvidence:'',
    observations:[obs('product_name',name), ...observations],
    nutritionTables:[{headings:[basis],rows:rows.map(([label,unit,value])=>({label,unit,cells:[value]}))}],
  }]},1);
  assert.equal(result.status,'success');
  return {id, result, photoCount:1};
}

test('keeps two to four independently validated snapshots; removes, replaces and reuses an existing scan', () => {
  let scans = [];
  for (const id of ['a','b','c','d']) scans = updateComparison(scans,{type:'save', product:scan(id)});
  assert.equal(scans.length,4);
  assert.equal(updateComparison(scans,{type:'save',product:scan('extra')}),scans);
  assert.equal(updateComparison(scans,{type:'save',product:scans[0]}),scans);
  scans = updateComparison(scans,{type:'save',product:scan('new'),replace:'b'});
  assert.deepEqual(scans.map(({id})=>id),['a','new','c','d']);
  scans = updateComparison(scans,{type:'remove',id:'c'});
  scans = updateComparison(scans,{type:'remove',id:'d'});
  assert.deepEqual(parseComparison(JSON.stringify({version:1,products:scans})),scans);
  assert.deepEqual(parseComparison('{"version":1,"products":[{"id":"x","result":{"status":"success"}}]}'),[]);
});

test('builds dynamic rows, converts compatible units, and preserves zero, bounds and missing evidence', () => {
  const first=scan('a',{rows:[...basic,['Zinc','mg','0'],['Lutein','mcg','<100'],['Energy','kJ','418.4']]});
  const second=scan('b',{rows:[['Protein','mg','12000'],['Zinc','mcg','500'],['Energy','kcal','100']]});
  const rows=comparisonRows([first,second],'hundred_g');
  const row=(id)=>rows.find((entry)=>entry.id===id);
  assert.deepEqual(row('protein').cells.map((cell)=>cell.amount),[10,12]);
  assert.equal(row('zinc').cells[0].amount,0);
  assert.equal(row('label:lutein').cells[0].operator,'<');
  assert.equal(row('label:lutein').cells[1],undefined);
  assert.deepEqual(row('energy').cells.map((cell)=>cell.amount),[100,100]);
  assert.match(row('protein').cells[1].sources[0].evidence,/12000/);
});

test('keeps mass and volume apart and requires equivalent known serving quantities', () => {
  const serving = obs('serving_size','50','g','Serving size 50 g');
  const a=scan('a',{basis:'Per Serving',observations:[serving]});
  const b=scan('b',{observations:[serving]});
  assert.ok(comparisonBases([a,b]).includes('serving'));
  assert.equal(comparisonRows([a,b],'hundred_g').find(({id})=>id==='protein').cells[0].amount,20);
  const c=scan('c',{basis:'Per 100 mL'});
  assert.ok(!comparisonBases([a,c]).includes('serving'));
  assert.equal(comparisonRows([a,c],'hundred_g').find(({id})=>id==='protein').cells[1],undefined);
});

test('reuses the Match Score, gates ranking on comparable complete evidence and blocks on allergies or warnings', () => {
  const a=scan('a',{rows:basic.map((row)=>row[0]==='Protein'?['Protein','g','3']:row)});
  const b=scan('b',{rows:basic.map((row)=>row[0]==='Added sugars'?['Added sugars','g','8']:row)});
  const compare=(products,goals,allergies=[])=>compareMatches(products,'hundred_g',{goals,allergies});
  assert.equal(compare([a,b],['high_protein']).preferred.id,'b');
  assert.equal(compare([a,b],['lower_sugar']).preferred.id,'a');
  const drink=scan('b',{name:'Example juice'});
  assert.equal(compare([a,drink],['lower_sugar']).preferred,undefined);
  const limited = scan('b',{rows:basic.slice(0,3)});
  assert.equal(compare([a,limited],['lower_sugar']).preferred,undefined);
  const milk=obs('declared_allergens','Milk','','Contains milk');
  const warned=scan('b',{observations:[milk,obs('warnings','Do not use if seal is broken')]});
  assert.equal(compare([a,warned],['high_protein'],['milk']).preferred,undefined);
  assert.equal(compare([a,warned],['high_protein'],['milk']).products[1].allergy.declared.length,1);
});

test('normalizes package price from reliable quantities and separates manual price from MRP', () => {
  const product=scan('a',{observations:[obs('mrp','120','₹','MRP ₹120'),obs('package_weight','0.5','kg','Net quantity 0.5 kg')]});
  assert.equal(comparisonPrice(product).printed.per100,24);
  const price=comparisonPrice({...product, purchase:{amount:90,currency:'INR'}});
  assert.equal(price.purchase.per100,18);
  assert.equal(price.printed.amount,120);
  assert.equal(comparisonPrice({...scan('b'),purchase:{amount:33,currency:'INR'}}).purchase.per100,undefined);
});

test('keeps prepared values and label percentages in source evidence but out of arithmetic', () => {
  const a=scan('a');
  const b=scan('b',{basis:'Per 100 g prepared with milk',observations:[obs('preparation_instructions','Mix with milk')]});
  const rows=comparisonRows([a,b],'hundred_g');
  assert.equal(rows.find(({id})=>id==='protein').cells[1],undefined);
  assert.match(b.result.nutrients[0].evidence,/prepared with milk/);
  assert.match(compareMatches([a,b],'hundred_g',{goals:['balanced'],allergies:[]}).reason,/preparation/i);
});

test('shares equivalent additive codes without equating different ingredients in a broad category', async () => {
  const { compareIngredients } = await import('../src/features/comparison/compare.ts');
  const a=scan('a',{observations:[obs('ingredients','Honey, INS 903','','Ingredients: Honey, INS 903')]});
  const b=scan('b',{observations:[obs('ingredients','Sugar, E903','','Ingredients: Sugar, E903')]});
  const lists = compareIngredients([a,b]);
  assert.ok(lists.every((list)=>list.some(({info,shared})=>info?.name==='Carnauba wax' && shared)));
  assert.ok(lists.every((list)=>list.some(({info,shared})=>info?.name==='Added sugar ingredient' && !shared)));
});
