import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeAnalysis } from '../shared/packaged-food.ts';
import { comparisonRows, comparisonBases, compareMatches, comparisonPrice, buildQuickComparison, summaryNutrientIds } from '../src/features/comparison/compare.ts';
import { updateComparison, parseComparison } from '../src/features/comparison/store.ts';
import { foodLensMatch } from '../src/features/profiles/match-score.ts';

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

test('quick summary names the better choice with calculated reasons, a trade-off and profile suitability', () => {
  const a=scan('a',{rows:basic.map((row)=>row[0]==='Protein'?['Protein','g','3']:row)});
  const b=scan('b',{rows:basic.map((row)=>row[0]==='Added sugars'?['Added sugars','g','8']:row)});
  const proteinGoal = buildQuickComparison([a,b],'hundred_g',{goals:['high_protein'],allergies:[]});
  assert.equal(proteinGoal.preferredName,'Example biscuit b');
  assert.ok(proteinGoal.reasons.length >= 1 && proteinGoal.reasons.length <= 4);
  assert.match(proteinGoal.reasons.map(({text})=>text).join(' '),/Protein/);
  assert.match(proteinGoal.who,/High-protein/);
  assert.match(proteinGoal.tradeOff?.text ?? '',/less added sugar/i);
  const sugarGoal = buildQuickComparison([a,b],'hundred_g',{goals:['lower_sugar'],allergies:[]});
  assert.equal(sugarGoal.preferredName,'Example biscuit a');
  assert.match(sugarGoal.who,/Lower-sugar/);
  assert.ok(sugarGoal.reasons.length <= 4);
});

test('quick summary prioritises an active allergy conflict over any nutrition recommendation', () => {
  const a=scan('a');
  const milk=obs('declared_allergens','Milk','','Contains milk');
  const b=scan('b',{observations:[milk]});
  const quick = buildQuickComparison([a,b],'hundred_g',{goals:['balanced'],allergies:['milk']});
  assert.equal(quick.allergyWarning,true);
  assert.equal(quick.preferredName,undefined);
  assert.equal(quick.incomplete,true);
  assert.match(quick.caution ?? '',/allerg/i);
});

test('quick summary invents no reasons from missing values and stays balanced on a tie', () => {
  const a=scan('a');
  const limited = scan('b',{rows:basic.filter(([label])=>label!=='Added sugars')});
  const missing = buildQuickComparison([a,limited],'hundred_g',{goals:['lower_sugar'],allergies:[]});
  assert.equal(missing.preferredName,undefined);
  assert.ok(!missing.reasons.some(({text})=>/less added sugar/i.test(text)));
  assert.equal(missing.reasons[0]?.kind,'caution');
  const tied = buildQuickComparison([scan('a'),scan('b')],'hundred_g',{goals:['balanced'],allergies:[]});
  assert.equal(tied.preferredName,undefined);
  assert.equal(tied.reasons[0]?.kind,'caution');
});

test('quick summary frames a sugar-heavy leader as only relatively better', () => {
  const rich = (sugar,protein)=>basic.map((row)=>row[0]==='Protein'?['Protein','g',protein]:row[0]==='Added sugars'?['Added sugars','g',sugar]:row);
  const a=scan('a',{name:'Sweeter biscuit A',rows:rich('30','10')});
  const b=scan('b',{name:'Sweeter biscuit B',rows:rich('45','3')});
  const quick = buildQuickComparison([a,b],'hundred_g',{goals:['balanced'],allergies:[]});
  assert.equal(quick.preferredName,'Sweeter biscuit A');
  assert.match(quick.caution ?? '',/relatively better/);
});

test('summary nutrients cover the prioritised key list without treating carbs or fat as advantages', () => {
  assert.deepEqual(summaryNutrientIds,['energy','protein','carbohydrates','sugars','added_sugars','fat','saturated_fat','fibre','sodium']);
});

const labelledRows = [['Energy','kcal','462'],['Protein','g','6.7'],['Carbohydrates','g','71'],['Sugars','g','26.9'],['Added sugars','g','0'],['Fat','g','12']];

test('label-prefixed basis headings recover stored nutrients into comparison rows, including legacy saved records', () => {
  for (const heading of ['Amount per 100 g','Nutritional Information Per 100 g','Quantity per 100 g','Values per 100 g','Nutrition Facts Per 100g']) {
    const prefixed = scan('p',{basis:heading,rows:labelledRows});
    assert.equal(prefixed.result.nutrients.length, labelledRows.length, heading);
    const products = [prefixed, scan('c',{rows:labelledRows})];
    const rows = comparisonRows(products,'hundred_g');
    assert.equal(rows.find(({id})=>id==='energy')?.cells[0]?.amount, 462, heading);
    assert.equal(rows.find(({id})=>id==='protein')?.cells[0]?.amount, 6.7, heading);
    assert.equal(rows.find(({id})=>id==='added_sugars')?.cells[0]?.amount, 0, heading);
    const restored = parseComparison(JSON.stringify({version:1,products}));
    assert.equal(restored.length, 2, heading);
    assert.equal(comparisonRows(restored,'hundred_g').find(({id})=>id==='energy')?.cells[0]?.amount, 462, heading);
  }
});

test('prefixed serving and portion headings compare on equal declared servings', () => {
  const servingSize = obs('serving_size','30','g','Serving size 30 g');
  const a = scan('a',{basis:'Amount per serving',observations:[servingSize]});
  const b = scan('b',{basis:'Nutritional Information per portion',observations:[servingSize]});
  assert.ok(comparisonBases([a,b]).includes('serving'));
  const rows = comparisonRows([a,b],'serving');
  assert.equal(rows.find(({id})=>id==='protein')?.cells[0]?.amount, 10);
  assert.equal(rows.find(({id})=>id==='protein')?.cells[1]?.amount, 10);
});

test('percentage-only headings never become quantities and prefixed prepared bases stay excluded', () => {
  const a = scan('a');
  const rdaOnly = scan('b',{basis:'% RDA per serving',rows:[['Energy','%','20'],['Protein','%','10']]});
  assert.equal(comparisonRows([a,rdaOnly],'hundred_g').find(({id})=>id==='protein')?.cells[1], undefined);
  const prepared = scan('c',{basis:'Amount per 100 g prepared with milk',observations:[obs('preparation_instructions','Mix with milk')]});
  assert.equal(comparisonRows([a,prepared],'hundred_g').find(({id})=>id==='protein')?.cells[1], undefined);
});

test('prefixed bases stay consistent across three and four products', () => {
  const headings = ['Amount per 100 g','Per 100g','Nutritional Information Per 100 g','Quantity per 100 GMS'];
  const products = headings.map((heading,index) => scan(`p${index}`,{basis:heading,rows:labelledRows.map((row) =>
    row[0]==='Energy' ? ['Energy','kcal',String(400 + index * 10)] : row)}));
  for (const count of [3,4]) {
    const subset = products.slice(0,count);
    assert.ok(comparisonBases(subset).includes('hundred_g'));
    assert.deepEqual(comparisonRows(subset,'hundred_g').find(({id})=>id==='energy')?.cells.map((cell)=>cell?.amount),
      subset.map((_,index)=>400 + index * 10));
  }
});

test('quick summary and Match Score consume nutrients recovered from prefixed basis headings', () => {
  const a = scan('a',{basis:'Amount per 100 g',rows:basic.map((row)=>row[0]==='Protein'?['Protein','g','3']:row)});
  const b = scan('b',{basis:'Quantity per 100 g',rows:basic.map((row)=>row[0]==='Added sugars'?['Added sugars','g','8']:row)});
  assert.equal(foodLensMatch(a.result,['high_protein']).status,'scored');
  const quick = buildQuickComparison([a,b],'hundred_g',{goals:['high_protein'],allergies:[]});
  assert.equal(quick.preferredName,'Example biscuit b');
  assert.match(quick.reasons.map(({text})=>text).join(' '),/Protein/);
  const sugarQuick = buildQuickComparison([a,b],'hundred_g',{goals:['lower_sugar'],allergies:[]});
  assert.equal(sugarQuick.preferredName,'Example biscuit a');
  assert.match(sugarQuick.reasons.map(({text})=>text).join(' '),/Added sugars: 0 g vs 8 g/);
});
