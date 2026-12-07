import assert from 'node:assert/strict';
import { test } from 'node:test';
import { foodLensMatch } from '../src/features/profiles/match-score.ts';

const amount = (id, value, unit, basis='Per serving', operator='=') => ({
  id, originalName:id, normalizedName:null, category:'other', value, unit, basis, operator, photo:1,
  printedValue:String(value), evidence:`${id} ${value} ${unit} ${basis}`,
});
const balanced = [
  amount('protein',10,'g'), amount('fibre',5.6,'g'), amount('added_sugars',10,'g'),
  amount('sodium',115,'mg'), amount('saturated_fat',1,'g'),
];
const label = (nutrients=balanced, serving=null, unit='g') => ({
  nutrients, nutrientConflicts:[], conflicts:[], readings: serving ? [
    { field:'serving_size', value:serving, unit, basis:'', photo:1, evidence:`Serving Size: ${serving} ${unit}` },
  ] : [],
});

test('converts compatible units and bases and changes weights without using profile identifiers', () => {
  const data = label([amount('protein',50,'g','Per 100 g'),...balanced.slice(1,3),
    amount('sodium',0.575,'g','Per 100 g'),balanced[4]], '20');
  assert.equal(foodLensMatch(data,['balanced']).score,40);
  assert.equal(foodLensMatch(data,['lower_sugar']).score,25);
  assert.equal(foodLensMatch(data,['high_protein']).score,57);
  assert.equal(foodLensMatch(data,['vegetarian']).score,40);
  const result = foodLensMatch(data,['balanced']);
  assert.equal(result.completeness.percent,100);
  assert.deepEqual(result.criteria.filter(({impact})=>impact==='lowers').map(({id})=>id),['added_sugars','sodium','saturated_fat']);
});

test('handles compatible volume and energy conversions, excludes preparation and never guesses density', () => {
  const volumetric = balanced.map((entry)=>({...entry,basis:'Per 100 mL',value:entry.value/2}));
  assert.equal(foodLensMatch(label(volumetric,'200','mL'),[]).score,67);
  assert.equal(foodLensMatch(label(volumetric,'200','g'),[]).basis,'hundred_ml');
  const prepared = balanced.map((entry)=>({...entry,basis:'Per serving prepared with milk'}));
  assert.equal(foodLensMatch(label(prepared),[]).status,'insufficient');
  const energy = foodLensMatch(label([...balanced,amount('energy',418.4,'kJ')]),['weight_management']);
  assert.equal(energy.criteria.find(({id})=>id==='energy').amountRange[0],100);
  assert.equal(energy.score,88);
});

test('missing, approximate and conflicting readings earn no points', () => {
  const partial = label(balanced.filter(({id})=>id!=='added_sugars'));
  assert.equal(foodLensMatch(partial,[]).score,80);
  assert.equal(foodLensMatch(partial,[]).completeness.percent,80);
  assert.equal(foodLensMatch(partial,['lower_sugar']).score,50);
  assert.equal(foodLensMatch(label([],null),[]).status,'insufficient');
  assert.equal(foodLensMatch(label([balanced[0],balanced[3]]),[]).status,'insufficient');
  const disputed = label([...balanced,amount('sodium',0.2,'g'),amount('fibre',5.6,'g','Per serving','≈')]);
  const result = foodLensMatch(disputed,[]);
  assert.equal(result.completeness.count,4);
  assert.equal(result.criteria.find(({id})=>id==='sodium').reason,'Conflicting readings');
});

test('uses the conservative end of a bounded result and withholds wide ranges', () => {
  const narrow = label([...balanced.slice(0,3),amount('sodium',230,'mg','Per serving','<'),balanced[4]]);
  const result = foodLensMatch(narrow,[]);
  assert.deepEqual(result.range,[73,80]);
  assert.equal(result.score,73);
  const wide = label(balanced.map((entry)=>({...entry,operator:entry.id==='sodium'?'>': '<'})));
  assert.equal(foodLensMatch(wide,[]).status,'insufficient');
  const explicitZero = label([...balanced.slice(0,2), amount('added_sugars',0,'g'),...balanced.slice(3)]);
  assert.equal(foodLensMatch(explicitZero,[]).score,100);
  const contradictory = foodLensMatch(label([...balanced,amount('sodium',115,'mg','Per serving','<')]),[]);
  assert.equal(contradictory.criteria.find(({id})=>id==='sodium').reason,'Conflicting readings');
});

test('allergens and warnings leave the numeric score unchanged', () => {
  const data = label();
  const warnings = [{ field:'declared_allergens',value:'Milk',unit:'',basis:'',photo:1,evidence:'Contains milk' },
    { field:'warnings',value:'Do not use if seal is broken',unit:'',basis:'',photo:1,evidence:'Do not use if seal is broken' }];
  assert.deepEqual(foodLensMatch({...data,readings:[...data.readings,...warnings]},[]),foodLensMatch(data,[]));
});

test('adds compatible goal weights only once and never substitutes total sugars', () => {
  const repeated = foodLensMatch(label(), ['high_protein','fitness','high_protein']);
  assert.equal(repeated.criteria.find(({ id })=>id==='protein').weight,4);
  const totalOnly = label([...balanced.filter(({ id })=>id!=='added_sugars'),amount('sugars',5,'g')]);
  const result = foodLensMatch(totalOnly,['lower_sugar']);
  assert.equal(result.status,'scored');
  assert.deepEqual(result.unassessedGoals,['lower_sugar']);
});

test('a missing lower-sugar factor leaves a conservative provisional score when enough other evidence exists', () => {
  const missing = label(balanced.filter(({id})=>id!=='added_sugars').concat(amount('sugars',28,'g')));
  const match = foodLensMatch(missing,['lower_sugar']);
  assert.equal(match.status,'scored');
  assert.equal(match.score,50);
  assert.equal(match.completeness.percent,50);
  assert.equal(match.provisional,true);
  assert.deepEqual(match.unassessedGoals,['lower_sugar']);
  assert.equal(match.criteria.find(({id})=>id==='added_sugars').impact,'unavailable');
  const zero = foodLensMatch(label([...missing.nutrients, amount('added_sugars',0,'g')]),['lower_sugar']);
  assert.equal(zero.score,100);
  assert.deepEqual(zero.unassessedGoals,[]);
});

test('ring geometry represents the exact score and keeps an unavailable result neutral', async () => {
  const { scoreRing } = await import('../src/features/profiles/score-ring.ts');
  assert.deepEqual([0,13,25,50,75,100].map(score=>scoreRing(score)), [
    {offset:100,tone:'red'},{offset:87,tone:'red'},{offset:75,tone:'red'},
    {offset:50,tone:'amber'},{offset:25,tone:'green'},{offset:0,tone:'green'},
  ]);
  assert.deepEqual(scoreRing(null),{offset:100,tone:'neutral'});
});
