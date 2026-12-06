import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAnalysis, normalizeAnalysis } from '../shared/packaged-food.ts';

const item = (field, value, evidence = value) => ({ field, value, unit: '', basis: '', evidence });
const label = (photo, headings, rows, observations = []) => ({
  photo, quality: 'readable', match: 'same_product', identityEvidence: '', observations,
  nutritionTables: [{ headings, rows: rows.map(([label, unit, cells, category = 'other']) => ({ label, unit, cells, category })) }],
});
const scan = (...photos) => normalizeAnalysis({ relationship: 'same_product', photos }, photos.length);

test('a biscuit panel keeps only readable nutrients, including explicit zero and bounded values', () => {
  const result = scan(label(1, ['Per 100 g'], [
    ['Energy (kcal)', '', ['462']], ['Protein (g)', '', ['6.7']],
    ['Trans Fat (g)', '', ['0']], ['Sodium (mg)', '', ['< 5']], ['Fibre (g)', '', ['']],
  ]));
  assert.deepEqual(result.nutrients.map((row) => [row.id, row.value, row.operator]), [
    ['energy', 462, '='], ['protein', 6.7, '='], ['trans_fat', 0, '='], ['sodium', 5, '<'],
  ]);
  assert.equal(result.nutrients[0].originalName, 'Energy (kcal)');
  assert.equal(isAnalysis(result), true);
});

test('vitamins and arbitrary compounds retain printed units, categories, bases and RDA', () => {
  const result = scan(label(1, ['Per 100 mL', 'Per serving (200 mL)', '% RDA per serving'], [
    ['Vitamin D₃', 'IU', ['100', '200', '25'], 'vitamins'],
    ['Iron', 'mg', ['2.5', '5', '50'], 'minerals'],
    ['Beta glucans', 'g', ['0.5', '1', ''], 'other'],
    ['Live cultures', 'CFU', ['1e7', '', ''], 'other'],
    ['Biotin', 'µg', ['', '', '6'], 'vitamins'],
  ]));
  const vitamin = result.nutrients.filter(({ id }) => id === 'vitamin_d3');
  assert.deepEqual(vitamin.map(({ value, unit, basis, rda }) => [value, unit, basis, rda?.value]), [
    [100, 'IU', 'Per 100 mL', undefined], [200, 'IU', 'Per serving (200 mL)', 25],
  ]);
  assert.match(vitamin[1].evidence, /% RDA per serving\nVitamin D₃\n25/);
  assert.equal(result.nutrients.find(({ id }) => id === 'label:beta_glucans').category, 'other');
  assert.equal(result.nutrients.find(({ id }) => id === 'label:live_cultures').value, 10000000);
  const biotin = result.nutrients.find(({ id }) => id === 'biotin');
  assert.equal(biotin.value, null);
  assert.equal(biotin.rda.value, 6);
});

test('matching front and back preserve nutrition, ingredients and safety statements from their own photo', () => {
  const identity = [item('product_name', 'Example Fortified Drink'), item('brand', 'Example')];
  const front = label(1, [], [], identity);
  const back = label(2, ['Per 100 g powder'], [['Magnesium', 'mg', ['120'], 'minerals']], [
    ...identity, item('warnings', 'Do not use if seal is broken'),
    item('preparation_instructions', 'Mix with 200 mL water'),
  ]);
  back.ingredientsEvidence = 'Ingredients: milk solids, cocoa.';
  const result = scan(front, back);
  assert.equal(result.status, 'success');
  assert.equal(result.nutrients[0].photo, 2);
  assert.deepEqual(result.readings.filter(({ photo }) => photo === 2).map(({ field }) => field),
    ['product_name', 'brand', 'warnings', 'preparation_instructions', 'ingredients']);
  assert.equal(result.readings.some(({ field }) => field === 'declared_allergens'), false);
});

test('unreadable or missing amounts stay absent and missing allergy declarations remain unassessed', () => {
  const noTable = scan(label(1, ['Per 100 g'], [['Protein (g)', '', ['—']]], [
    item('product_name', 'Example Bites'), item('precautionary_allergens', 'May contain milk'),
  ]));
  assert.deepEqual(noTable.nutrients, []);
  assert.equal(noTable.readings.some(({ field }) => field === 'declared_allergens'), false);
  const declared = scan(label(1, [], [], [item('declared_allergens', 'milk', 'Contains milk')]));
  assert.equal(declared.readings.some(({ field }) => field === 'declared_allergens'), true);
  assert.equal(scan(label(1, [], [])).status, 'unreadable');
});

test('a serving RDA is not attached to an amount with a different preparation basis', () => {
  const result = scan(label(1, ['Per serving (200 mL) with milk', '% RDA per serving'], [
    ['Iron [mg]', '', ['7', '25'], 'minerals'],
  ]));
  assert.deepEqual(result.nutrients.map(({ value, rda }) => [value, rda?.value]), [[7, undefined], [null, 25]]);
  assert.equal(isAnalysis(result), true);
});

test('captures units printed in an amount heading without inventing a serving basis', () => {
  const result = scan(label(1, ['Amount (mg)'], [['Choline', '', ['20']]]));
  const [amount] = result.nutrients;
  assert.deepEqual([amount.value, amount.unit, amount.basis], [20, 'mg', 'Amount (mg)']);
  assert.equal(isAnalysis(result), true);
});
