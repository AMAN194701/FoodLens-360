import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ingredientInsights } from '../shared/ingredient-intelligence.ts';
import { foodLensMatch } from '../src/features/profiles/match-score.ts';

const density = [['protein',12,'g'],['fibre',6,'g'],['added_sugars',6,'g'],['sodium',250,'mg'],['saturated_fat',2,'g']];
function label(size, perServing) {
  return { nutrientConflicts: [], conflicts: [], readings: [{ field:'serving_size', value:String(size), unit:'g', evidence:'Serving size' }],
    nutrients: density.map(([id,value,unit]) => ({ id, value:perServing ? value*size/100 : value, unit, basis:perServing ? 'Per serving' : 'Per 100 g', operator:'=', photo:1, evidence:id })) };
}

test('equivalent labels produce the same match when only the package serving size changes', () => {
  const standard = foodLensMatch(label(25,false),['lower_sugar']);
  assert.equal(standard.basis,'hundred_g');
  assert.equal(foodLensMatch(label(50,true),['lower_sugar']).score,standard.score);
  assert.equal(foodLensMatch(label(25,true),['lower_sugar']).score,standard.score);
});

test('a compatible correction applies on the selected score basis and the original evidence stays available', () => {
  const result = label(50,false);
  const baseline = foodLensMatch(result,['lower_sugar']);
  const corrected = foodLensMatch(result,['lower_sugar'],[{ id:'added_sugars', basis:'serving', value:0 }]);
  assert.ok(corrected.score > baseline.score);
  assert.equal(corrected.provisional,true);
  assert.equal(corrected.criteria.find(({id})=>id==='added_sugars').sources[0].evidence,'added_sugars');
});

test('regression codes are identified and grouped or repeated codes retain evidence', () => {
  const codes = '414 / 442 / 476 / 171 / 102 / 133 / 124 / 127 / 122 / 132 / 110 / 903';
  const entries = ingredientInsights([
    {field:'additives', value:`Additives (${codes})`, photo:1, evidence:codes},
    {field:'ingredients', value:'Glazing Agent (903), carnauba wax', photo:2, evidence:'Glazing Agent (903), carnauba wax'},
  ]);
  assert.equal(entries.length,12);
  assert.ok(entries.every(({info})=>info?.status==='Identified in reference'));
  assert.equal(entries.find(({info})=>info?.name==='Carnauba wax').sources.length,2);
});

test('selected micronutrient goals use magnesium and potassium without rewarding unrelated vitamins', () => {
  const data = label(25,false);
  for (const [id,value,unit] of [['magnesium',90,'mg'],['potassium',500,'mg'],['vitamin_c',90,'mg']]) {
    data.nutrients.push({id,value,unit,basis:'Per 100 g',operator:'=',evidence:id,photo:1});
  }
  const balanced = foodLensMatch(data,['balanced']);
  const focused = foodLensMatch(data,['micronutrients']);
  assert.deepEqual(focused.criteria.filter(({id})=>!balanced.criteria.some(x=>x.id===id)).map(({id})=>id),['magnesium','potassium']);
  assert.notEqual(focused.score,balanced.score);
});

test('the app distinguishes fully hydrogenated and partially hydrogenated oils', () => {
  const entries = ingredientInsights([{field:'ingredients',value:'Fully hydrogenated rapeseed oil, partially hydrogenated soybean oil',photo:1,evidence:'As printed'}]);
  assert.deepEqual(entries.map(({info})=>info.name),['Fully hydrogenated oil','Partially hydrogenated oil']);
  assert.equal(entries[0].info.highlight,undefined);
  assert.match(entries[1].info.highlight,/trans fat declaration/);
});

test('theme resolution respects a manual choice and follows the system otherwise', async () => {
  const { resolveTheme } = await import('../src/components/appearance.ts');
  assert.equal(resolveTheme('system',true),'dark');
  assert.equal(resolveTheme('system',false),'light');
  assert.equal(resolveTheme('light',true),'light');
  assert.equal(resolveTheme('dark',false),'dark');
});
