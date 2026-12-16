import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeManualLabel, isAnalysis } from '../shared/packaged-food.ts';
import { saltToSodiumMg } from '../shared/nutrition-basis.ts';
import { ingredientInsights } from '../shared/ingredient-intelligence.ts';
import { calculatePortion } from '../src/features/nutrition/portion.ts';
import { matchProfileAllergens } from '../src/features/profiles/allergen-match.ts';
import { manualAllergyMessage, manualWarnings } from '../src/features/scanner/manual-label.ts';
import { labelMatch } from '../src/features/profiles/manual-score.ts';
import { parseHistory, persistManualHistory, updateManualHistory } from '../src/features/cloud/history.ts';
import { parseComparison } from '../src/features/comparison/store.ts';

const label = (patch = {}) => ({
  name: '', category: '', basis: 'hundred_g', ingredients: '', statementRead: null,
  contains: [], mayContain: [], nutrients: [], ...patch,
});
const row = (name, amount, unit, unsure = false) => ({ name, amount, unit, unsure });

test('manual result preserves originals, explicit zero, inequality, and a nutrient with no reference', () => {
  const input = label({ nutrients: [
    row('Added sugars', '0', 'g'), row('Fibre', '<0,1', 'g'), row('New nutrient', '१,२', 'mg'),
    row('Vitamin B12', '', 'mcg', true), row('Sodium', '30', 'mg', true),
  ] });
  const result = analyzeManualLabel(input);
  assert.equal(result.source, 'manual');
  assert.deepEqual(result.manual, input);
  assert.deepEqual(result.nutrients.map(({ id, value, operator, basis, photo }) => [id, value, operator, basis, photo]), [
    ['added_sugars', 0, '=', 'Per 100 g', undefined],
    ['fibre', 0.1, '<', 'Per 100 g', undefined],
    ['label:new_nutrient', 1.2, '=', 'Per 100 g', undefined],
  ]);
  assert.equal(result.readings.some(({ field }) => field === 'product_name' || field === 'marketing_claims'), false);
  assert.equal(isAnalysis(JSON.parse(JSON.stringify(result))), true);
  assert.equal(isAnalysis({ ...result, photoSources: [] }), false);
  assert.equal(isAnalysis({ ...result, nutrients: [{ ...result.nutrients[0], photo: 1 }] }), false);
  assert.equal(isAnalysis({ ...result, nutrients: [{ ...result.nutrients[0], value: 100 }] }), false);
});

test('serving size must be explicit and positive, and invalid numeric inputs are rejected', () => {
  const nutrients = [row('Energy', '30', 'kcal')];
  for (const serving of [undefined, { amount: '0', unit: 'g' }, { amount: '5', unit: 'tsp' }]) {
    assert.equal(analyzeManualLabel(label({ basis: 'serving', nutrients, serving })), undefined);
  }
  const serving = analyzeManualLabel(label({ basis: 'serving', nutrients, serving: { amount: '૨૫,૫', unit: 'mL' } }));
  assert.equal(serving.readings[0].value, '25.5');
  assert.equal(serving.manual.serving.amount, '૨૫,૫');
  const half = analyzeManualLabel(label({ basis: 'serving', nutrients, serving: { amount: ',5', unit: 'g' } }));
  assert.equal(half.readings[0].value, '0.5');
  for (const amount of ['-1', '1,2.3', 'NaN', '<0']) {
    assert.equal(analyzeManualLabel(label({ nutrients: [row('Protein', amount, 'g')] })), undefined);
  }
  assert.equal(analyzeManualLabel(label({ basis: '', nutrients })), undefined);
});

test('salt gives a sodium bound, with the original salt retained, and explicit sodium avoids double counting', () => {
  assert.equal(saltToSodiumMg(1), 400);
  assert.equal(analyzeManualLabel(label({ nutrients: [row('Salt', '0.07', 'g')] })).nutrients[1].value, 28);
  const salt = row('Salt', '<1,5', 'g');
  const fromSalt = analyzeManualLabel(label({ nutrients: [salt] }));
  assert.deepEqual(fromSalt.nutrients.map(({ id, value, unit, operator }) => [id, value, unit, operator]),
    [['label:salt', 1.5, 'g', '<'], ['sodium', 600, 'mg', '<']]);
  assert.match(fromSalt.nutrients[1].evidence, /Salt: <1,5 g/);
  const both = analyzeManualLabel(label({ nutrients: [salt, row('Sodium', '550', 'mg')] }));
  assert.deepEqual(both.nutrients.filter(({ id }) => id === 'sodium').map(({ value }) => value), [550]);
  assert.deepEqual(both.manual.nutrients[0], salt);
});

test('existing portion conversion converts kJ once and prefers entered kcal when both units appear', () => {
  const fromKj = analyzeManualLabel(label({ nutrients: [row('Energy', '418,4', 'kJ')] }));
  const kcal = result => calculatePortion({ id: 'manual', photoCount: 0, result }, { unit: 'g', quantity: 100 }).nutrients[0];
  assert.equal(kcal(fromKj).amount, 100);
  assert.equal(kcal(fromKj).unit, 'kcal');
  const both = analyzeManualLabel(label({ nutrients: [row('Energy', '418,4', 'kJ'), row('Energy', '101', 'kcal')] }));
  assert.equal(both.manual.nutrients.length, 2);
  assert.equal(both.nutrients.length, 1);
  assert.equal(kcal(both).amount, 101);
});

test('typed ingredients and checked allergens reuse local matching with separate channels', () => {
  const result = analyzeManualLabel(label({ ingredients: 'Wheat flour, INS 322',
    contains: ['Milk'], mayContain: ['Soy'], statementRead: true }));
  assert.ok(ingredientInsights(result.readings).some(({ code }) => code === '322'));
  const match = matchProfileAllergens(['milk', 'soy', 'wheat'], result.readings);
  assert.deepEqual(match.declared.map(({ allergy }) => allergy), ['milk']);
  assert.deepEqual(match.precautionary.map(({ allergy }) => allergy), ['soy']);
  assert.deepEqual(match.ingredients.map(({ allergy }) => allergy), ['wheat']);
  assert.equal(match.declared[0].sources[0].photo, undefined);
});

test('inconsistent amounts warn without rewriting any nutrient amounts', () => {
  const nutrients = [row('Total sugars', '40', 'g'), row('Carbohydrates', '35', 'g'),
    row('Total fat', '40', 'g'), row('Protein', '35', 'g')];
  const result = analyzeManualLabel(label({ nutrients }));
  assert.deepEqual(result.manual.nutrients, nutrients);
  assert.deepEqual(manualWarnings(result), [
    'Total sugars are higher than carbohydrates. Check the label.',
    'Some amounts add up to more than 100 g per 100 g. Check the label.',
  ]);
  assert.equal(manualWarnings(analyzeManualLabel(label({ basis: 'hundred_ml', nutrients }))).length, 1);
});

test('manual allergy wording distinguishes unanswered, empty, and nonmatching entered statements', () => {
  const verify = (patch, allergies = ['milk']) => {
    const result = analyzeManualLabel(label({ ingredients: 'Rice', ...patch }));
    return manualAllergyMessage(result, matchProfileAllergens(allergies, result.readings));
  };
  assert.equal(verify({}), 'Not verified. Check the pack.');
  assert.equal(verify({ statementRead: true }), 'Not verified. Check the pack.');
  assert.equal(verify({ statementRead: false, contains: ['Milk'] }), 'Not verified. Check the pack.');
  assert.equal(verify({ statementRead: true, mayContain: ['Soy'] }), 'No match with what you entered. Always check the pack.');
  assert.equal(verify({ statementRead: true, contains: ['Milk'] }), undefined);
});

test('manual score is provisional and a missing criterion cannot improve it', () => {
  const nutrients = [row('Protein', '20', 'g'), row('Fibre', '5', 'g'), row('Sodium', '100', 'mg'),
    row('Saturated fat', '1', 'g'), row('Added sugars', '4', 'g')];
  const complete = analyzeManualLabel(label({ nutrients }));
  const scored = labelMatch(complete, ['balanced']);
  assert.equal(scored.status, 'scored');
  assert.equal(scored.provisional, true);
  const missing = analyzeManualLabel(label({ nutrients: nutrients.slice(0, -1) }));
  assert.equal(labelMatch(missing, ['balanced']).status, 'insufficient');
  assert.equal(labelMatch(complete, ['micronutrients']).score, null);
});

test('manual history retries without duplicates, preserving time, provenance, and earlier scans', () => {
  const scannedAt = '2026-12-16T10:00:00.000Z';
  const legacy = { id: 'legacy', photoCount: 1, result: {status:'success',issues:[],readings:[],conflicts:[],nutrients:[],nutrientConflicts:[]} };
  let stored = JSON.stringify({version:1,entries:[{id:legacy.id,product:legacy,scannedAt}]});
  let blocked = true;
  const storage = { getItem: () => stored, setItem: (_key, value) => {
    if (blocked) throw new Error('Storage quota');
    stored = value;
  } };
  const result = analyzeManualLabel(label({ ingredients: 'Rice' }));
  const product = { id: 'manual-test', photoCount: 0, result };
  assert.equal(persistManualHistory(storage, 'history', product, scannedAt), false);
  assert.equal(parseHistory(stored).length, 1);
  blocked = false;
  assert.ok(persistManualHistory(storage, 'history', product, scannedAt));
  assert.ok(persistManualHistory(storage, 'history', product, '2026-12-16T11:00:00.000Z'));
  const entries = parseHistory(stored);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].scannedAt, scannedAt);
  assert.equal(entries[0].product.result.source, 'manual');
  assert.equal(entries[0].claims, undefined);
  assert.deepEqual(entries[1].product, legacy);
  const comparison = products => parseComparison(JSON.stringify({version:1,products}));
  assert.equal(comparison([product, legacy]).length, 2);
  assert.equal(comparison([{...product,photoCount:1}]).length, 0);
  assert.equal(comparison([{...legacy,photoCount:0}]).length, 0);
});

test('editing manual history replaces only the existing entry and keeps it available for retry', () => {
  const scannedAt = '2026-12-16T10:00:00.000Z';
  const photo = { id: 'photo', photoCount: 1, result: {status:'success',issues:[],readings:[],conflicts:[],nutrients:[],nutrientConflicts:[]} };
  const product = { id: 'manual', photoCount: 0, purchase: { amount: 50, currency: 'INR' },
    result: analyzeManualLabel(label({ nutrients:[row('Energy', '30', 'kcal')] })) };
  let stored = JSON.stringify({version:1,entries:[photo,product].map((item) => ({id:item.id,product:item,scannedAt}))});
  const before = stored;
  let blocked = true;
  const storage = { getItem: () => stored, setItem: (_key, value) => {
    if (blocked) throw new Error('Storage quota');
    stored = value;
  } };
  const edit = analyzeManualLabel(label({ nutrients:[row('Energy', '45', 'kcal'), row('Protein', '1', 'g')] }));
  assert.equal(updateManualHistory(storage, 'history', product.id, edit), undefined);
  assert.equal(stored, before);
  blocked = false;
  assert.equal(updateManualHistory(storage, 'history', photo.id, edit), undefined);
  assert.equal(updateManualHistory(storage, 'history', 'deleted', edit), undefined);
  assert.equal(stored, before);
  const updated = updateManualHistory(storage, 'history', product.id, edit);
  assert.deepEqual(updated.map(({ id, scannedAt: at }) => [id, at]), [[photo.id, scannedAt], [product.id, scannedAt]]);
  assert.deepEqual(updated[0].product, photo);
  assert.deepEqual(updated[1].product, { ...product, result: edit });
  assert.deepEqual(parseHistory(stored), updated);
});
