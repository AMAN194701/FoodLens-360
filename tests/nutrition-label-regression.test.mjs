import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ingredientInsights } from '../shared/ingredient-intelligence.ts';
import { isAnalysis, normalizeAnalysis } from '../shared/packaged-food.ts';
import { nutrientView, servingBasis } from '../shared/result-view.ts';
import { matchProfileAllergens } from '../src/features/profiles/allergen-match.ts';
import { foodLensMatch } from '../src/features/profiles/match-score.ts';
import { analyzeImages, recoverNutritionTables } from '../worker/gemini.ts';
import { jpegBytes } from './image-fixtures.mjs';
import { batch, photo, reading, roleLines } from './label-evidence-fixtures.mjs';
import { capturedRealTable, nutritionLabelCases, realJuice } from './nutrition-label-fixtures.mjs';

const images = [{ mimeType: 'image/jpeg', bytes: jpegBytes }];
const mock = (data) => async () => Response.json({ candidates: [{
  finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(data) }] },
}] });
const primary = (input) => analyzeImages(images, 'synthetic', mock(input));
const project = ({ id, originalName: name, value, unit, basis, rda }) => ({ id, name, value, unit, basis,
  ...(rda && { rda: { heading: rda.heading, printedValue: rda.printedValue, value: rda.value } }),
});

for (const { product, input, expected } of nutritionLabelCases) {
  test(`${product}: production extraction accepts the verified fixture`, async () => {
    const result = await primary(input);
    assert.equal(result.status, 'success');
    assert.ok(isAnalysis(result, 1));
    assert.deepEqual(result.nutrients.filter(({ value }) => value !== null).map(project), expected.filter(({ value }) => value !== null).map(({ rda, ...fact }) => fact));
    assert.deepEqual(result.nutrients.filter(({ rda }) => rda).map(({ id, originalName: name, rda, value }) => [id, name, rda.heading, rda.printedValue, rda.value, value]),
      expected.filter(({ rda }) => rda).map(({ id, name, rda }) => [id, name, rda.heading, rda.printedValue, rda.value, null]));
    assert.deepEqual(result.nutrientConflicts, []);
  });
}

test('Gems: the food category caption does not hide the printed ingredients', async () => {
  // Authored from the Gems back-of-pack photograph, with display line wraps joined.
  const ingredientList = 'Sugar, Hydrogenated Oils, Cocoa Solids (8%*), Lactose-Rich Deproteinized Whey Permeate Powder, '
    + 'Milk Solids, Refined Wheat Flour (Maida), Emulsifiers (414, 442, 476), Colours (171, 102, 133, 124, 127, 122, 132, 110), '
    + 'Glazing Agent (903), Liquid Glucose, Flavours (Natural, Nature Identical and Artificial (Caramel and Vanilla) Flavouring Substances).';
  const allergenStatement = 'Allergen Information: Contains Milk, Wheat, Sulphites.';
  const section = `Ingredients: ${ingredientList}\n${allergenStatement}`;
  const captionedQuote = `Panned Confectionery. ${section}`;
  const { input } = nutritionLabelCases.find(({ product }) => product === 'Gems');
  const original = input.photos[0];
  const observations = [
    { ...reading('serving_size', '17.4', 'Serving size: 17.4 g'), unit: 'g' },
    reading('declared_allergens', 'Milk, Wheat, Sulphites', allergenStatement),
    reading('additives', '414, 442, 476', 'Emulsifiers (414, 442, 476)'),
    reading('additives', '171, 102, 133, 124, 127, 122, 132, 110', 'Colours (171, 102, 133, 124, 127, 122, 132, 110)'),
  ];
  const replay = (ingredientsEvidence) => primary(batch({ ...original, observations, ingredientsEvidence }));
  const baseline = await replay(section);
  const result = await replay(captionedQuote);
  assert.ok(isAnalysis(result, 1));
  assert.deepEqual(result.readings.find(({ field }) => field === 'ingredients'), {
    field: 'ingredients', value: ingredientList, unit: '', basis: '', evidence: captionedQuote, photo: 1,
  });
  const identities = (readings) => ingredientInsights(readings).map(({ printed, code, info }) => [printed, code, info?.name]);
  assert.deepEqual(identities(result.readings), identities(baseline.readings));
  const ingredients = ingredientInsights(result.readings);
  for (const name of ['Cocoa solids', 'Whey permeate powder', 'Milk solids', 'Refined wheat flour (maida)', 'Glucose syrup']) {
    const entry = ingredients.find(({ info, code }) => !code && info?.name === name);
    assert.deepEqual(entry?.sources, [{ photo: 1, evidence: captionedQuote }], name);
  }
  assert.deepEqual(ingredients.flatMap(({ code }) => code ?? []).sort(),
    ['102', '110', '122', '124', '127', '132', '133', '171', '414', '442', '476', '903']);
  assert.deepEqual(result.nutrients, baseline.nutrients);
  assert.deepEqual(foodLensMatch(result, []), foodLensMatch(baseline, []));
  assert.deepEqual(servingBasis(result.readings, result.conflicts), servingBasis(baseline.readings, baseline.conflicts));
  const allergens = matchProfileAllergens(['milk', 'wheat'], result.readings);
  assert.deepEqual(allergens.declared.map(({ allergy }) => allergy), ['milk', 'wheat']);
  assert.deepEqual(allergens.precautionary, []);
});

test('Réal uses a liquid Match Score and keeps printed percentages separate from serving calculations', async () => {
  const result = await primary(realJuice.input);
  const declaredServing = servingBasis(result.readings, result.conflicts);
  assert.equal(declaredServing?.amount, 150);
  assert.equal(declaredServing?.unit, 'mL');
  assert.deepEqual(nutrientView(result.nutrients, 'hundred_g', undefined), []);
  const serving = nutrientView(result.nutrients, 'serving', declaredServing);
  assert.equal(serving.find(({ id }) => id === 'sugars')?.value, 18.9);
  assert.equal(serving.find(({ id }) => id === 'sugars')?.rda, undefined);
  assert.equal(result.nutrients.find(({ id, rda }) => id === 'fat' && rda).rda.value, 0);
  assert.equal(result.nutrients.find(({ id, rda }) => id === 'vitamin_c' && rda).rda.printedValue, '33.8%#');
  assert.ok(result.nutrients.some(({ evidence }) => evidence.includes('Total Sugars* 12.6 g -')));
  const match = foodLensMatch(result, []);
  assert.equal(match.basis, 'hundred_ml');
  assert.deepEqual(match.completeness, { count: 3, total: 5, percent: 60 });
  assert.equal(match.status, 'scored');
  assert.equal(match.provisional, true);
  for (const id of ['fibre', 'saturated_fat']) {
    assert.equal(result.nutrients.some((entry) => entry.id === id), false);
    assert.equal(match.criteria.find((entry) => entry.id === id).impact, 'unavailable');
  }
});

test('nutrition recovery reads the same verified table with the same evidence requirements', async () => {
  const initial = await primary(batch(photo()));
  const recovered = await recoverNutritionTables(images, initial, 'synthetic', mock({ photos: realJuice.input.photos }));
  assert.equal(recovered.nutrients.filter(({ value }) => value !== null).length, 11);
  assert.ok(recovered.nutrients.every(({ capture }) => capture === 'nutrition_recovery'));
  assert.ok(isAnalysis(recovered, 1));
});

test('captured Réal rows bind the separate unit to the amount that precedes it in each quote', async () => {
  const input = batch(photo({ nutritionTables: [capturedRealTable] }));
  const result = await primary(input);
  assert.equal(result.status, 'success');
  assert.ok(isAnalysis(result, 1));
  const amounts = result.nutrients.filter(({ value }) => value !== null);
  assert.deepEqual(amounts.map(project), realJuice.expected.map(({ rda, ...fact }) => fact));
  assert.deepEqual(amounts.map(({ evidence }) => evidence), capturedRealTable.rows.map(({ evidence }) => `Per 100 ml\n${evidence}`));
  assert.deepEqual(result.nutrients.filter(({ rda }) => rda).map(({ value, rda }) => [value, rda.value]),
    realJuice.expected.flatMap(({ rda }) => rda ? [[null, rda.value]] : []));
  assert.deepEqual(result.nutrientConflicts, []);
  const match = foodLensMatch(result, []);
  assert.equal(match.basis, 'hundred_ml');
  assert.equal(match.status, 'scored');
  assert.equal(match.provisional, true);
  assert.deepEqual(match.completeness, { count: 3, total: 5, percent: 60 });
});

test('a unit after the amount must bind to the sole amount column with exact quoted values', async () => {
  const headings = ['% RDA', 'Per 100 ml'];
  const table = { headings, headingEvidence: headings.join(' | '), rows: [
    { label: 'Sodium', unit: 'mg', cells: ['0%', '0'], evidence: 'Sodium 0% 0 mg' },
    { label: 'Zinc', unit: 'mg', cells: ['0%', '2'], evidence: 'Zinc 0% 12 mg' },
    { label: 'Calcium', unit: 'mg', cells: ['0%', '3'], evidence: 'Calcium 0% 3 g' },
    { label: 'Iron', unit: 'mg', cells: ['2%', '4'], evidence: 'Iron 4 mg 2%' },
    { label: 'Vitamin C', unit: 'mg', cells: ['35%', ''], evidence: 'Vitamin C 35% mg' },
    { label: 'Fibre', unit: 'g', cells: ['—', '4'], evidence: 'Fibre — 4 g\n' + roleLines[0] },
    { label: 'Potassium', unit: 'mg', cells: ['—', '5'], evidence: 'Potassium — 5 mg', photo: 2 },
  ] };
  const result = await primary(batch(photo({ nutritionTables: [table, {
    headings: ['Per 100 ml', 'Per serving'], headingEvidence: 'Per 100 ml | Per serving',
    rows: [{ label: 'Protein', unit: 'g', cells: ['4', '6'], evidence: 'Protein 4 g 6' }],
  }] })));
  assert.deepEqual(result.nutrients.map(({ id, value, rda }) => [id, value, rda?.value]), [
    ['sodium', 0, undefined], ['sodium', null, 0],
  ]);
});

test('a header preamble cannot supply a missing basis, reorder columns or hide unrelated text', async () => {
  const table = realJuice.input.photos[0].nutritionTables[0];
  for (const headingEvidence of [
    table.headingEvidence.replace('Per 100 ml', 'Per serving'),
    table.headingEvidence.replace('Per 100 ml | Per Serve %\ncontribution\nto RDA', 'Per Serve % contribution to RDA | Per 100 ml'),
    table.headingEvidence.replace('Per 100 ml', 'Protein 6 g | Per 100 ml'),
    table.headingEvidence.replace('Servings per pack: 6.7', 'Serving size: 6.7 ml'),
    table.headingEvidence.replace('Serve Size:', roleLines[0] + '\nServe Size:'),
  ]) {
    const result = await primary(batch(photo({ nutritionTables: [{ ...table, headingEvidence }] })));
    assert.deepEqual(result.nutrients, [], headingEvidence);
  }
});

test('unsupported rows are rejected without removing the independently evidenced liquid row', async () => {
  const realTable = realJuice.input.photos[0].nutritionTables[0];
  const rows = [
    realTable.rows[0],
    { label: 'Protein', unit: 'g', cells: ['6.7', ''], evidence: 'Protein g 0 —' },
    { label: 'Fibre', unit: 'g', cells: ['4', ''], evidence: 'Fibre g 4 —\n* Contains 25% fruit' },
    { label: 'Carbohydrate', unit: '', cells: ['6.7 g/serving', ''], evidence: 'Carbohydrate 6.7 g/serving —' },
    { label: 'Sodium', unit: '', cells: ['8 kcal', ''], evidence: 'Sodium 8 kcal —' },
    { label: 'Iron', unit: 'mg', cells: ['0.3%', ''], evidence: 'Iron mg 0.3% —' },
    { label: 'Calcium', unit: '', cells: ['25 mg/100 g', ''], evidence: 'Calcium 25 mg/100 g —' },
    { label: 'Potassium', unit: 'mg', cells: ['4', ''], evidence: 'Potassium mg 4 —', photo: 2 },
    { label: 'Added Sugars', unit: 'g', cells: ['8.3', ''], evidence: 'Added Sugars g 8.3 —' },
    { label: 'Added Sugars*', unit: 'g', cells: ['7.3', ''], evidence: 'Added Sugars* g 7.3 —' },
  ];
  const result = await primary(batch(photo({ nutritionTables: [{ ...realTable, rows }] })));
  assert.deepEqual(result.nutrients.filter(({ value }) => value !== null).map(({ id, value }) => [id, value]), [['energy', 53]]);
  assert.deepEqual(result.nutrientConflicts[0].sources.map(({ id, value }) => [id, value]), [['added_sugars', 8.3], ['added_sugars', 7.3]]);
});

test('serving metadata and a footnoted row keep reordered amount and RDA columns distinct', async () => {
  const headings = ['Per serving', '% RDA per serving', 'Per 100 ml'];
  const table = { headings, headingEvidence: `Portion Size: 150 ml\n${headings.join(' | ')}`, rows: [
    { label: 'Vitamin C (mg)*', unit: '', cells: ['27', '33.8%#', '18'], evidence: 'Vitamin C (mg)* 27 33.8%# 18' },
  ] };
  const result = await primary(batch(photo({ nutritionTables: [table, {
    headings: ['Marketing comparison'], headingEvidence: 'Marketing comparison',
    rows: [{ label: 'Fibre', unit: 'g', cells: ['6'], evidence: 'Fibre g 6' }],
  }] })));
  assert.deepEqual(result.nutrients.map(({ id, value, basis, rda }) => [id, value, basis, rda?.printedValue]), [
    ['vitamin_c', 27, 'Per serving', '33.8%#'], ['vitamin_c', 18, 'Per 100 ml', undefined],
  ]);
  assert.ok(isAnalysis(result, 1));
});

test('a saved label with a legacy footnoted nutrient identity remains valid', () => {
  const table = { headings: ['Per 100 ml'], rows: [{ label: 'Total Sugars*', unit: 'g', cells: ['12.6'] }] };
  const saved = normalizeAnalysis(batch(photo({ nutritionTables: [table] })), 1);
  assert.equal(saved.nutrients[0].id, 'label:total_sugars');
  assert.ok(isAnalysis(saved, 1));
});
