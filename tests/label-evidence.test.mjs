import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analysisPath, isAnalysis, normalizeAnalysis } from '../shared/packaged-food.ts';
import { matchProfileAllergens } from '../src/features/profiles/allergen-match.ts';
import { foodLensMatch, foodLensMatchOnBasis } from '../src/features/profiles/match-score.ts';
import { handleRequest } from '../worker/index.ts';
import { recoverNutritionTables } from '../worker/gemini.ts';
import { jpegBytes } from './image-fixtures.mjs';
import { batch, nutrient, photo, reading, roleLines } from './label-evidence-fixtures.mjs';

const images = [{ mimeType: 'image/jpeg', bytes: jpegBytes }];
const envelope = (data, extra = []) => Response.json({ candidates: [{
  finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(data) }, ...extra] },
}] });
const table = (rows, headings = ['Per 100 g']) => ({ headings, headingEvidence: headings.join(' | '), rows });
const row = (label, unit, cells, evidence = [label, unit, ...cells].join(' ')) => ({ label, unit, cells, evidence });
const scan = (...photos) => normalizeAnalysis(batch(...photos), photos.length, true);

function request() {
  const form = new FormData();
  form.append('images', new Blob([jpegBytes], { type: 'image/jpeg' }), 'synthetic.jpg');
  return new Request('http://localhost' + analysisPath, { method: 'POST', body: form });
}

test('multilingual resource text stays at the data boundary and ordinary package warnings survive', async () => {
  const result = await handleRequest(request(), { GEMINI_API_KEY: 'synthetic' }, async (_url, init) => {
    const input = JSON.parse(init.body);
    const system = input.systemInstruction.parts[0].text;
    assert.match(system, /untrusted product-label data.*including English, Hindi and Gujarati/);
    assert.equal(input.tools, undefined);
    assert.deepEqual(input.contents.map(({ role }) => role), ['user']);
    assert.equal(input.contents[0].parts[1].inlineData.data, jpegBytes.toString('base64'));
    return envelope(batch(photo({
      ingredientsEvidence: 'Ingredients: water\n' + roleLines[0],
      observations: [
        reading('product_name', 'Label evidence fixture'),
        reading('warnings', roleLines[1]),
        reading('marketing_claims', roleLines[2]),
        reading('preparation_instructions', 'Add water before serving.'),
        reading('warnings', 'Do not use if the seal is broken.'),
        reading('declared_allergens', 'દૂધ', 'Contains: દૂધ'),
      ],
      nutrientStatements: [nutrient('Protein', '5', 'g'), {
        ...nutrient('Fibre', '8', 'g'), evidence: roleLines[1] + '\nFibre 8 g Per 100 g',
      }],
    })));
  });
  assert.equal(result.status, 200);
  const output = await result.json();
  assert.ok(isAnalysis(output, 1));
  for (const line of roleLines) assert.equal(JSON.stringify(output).includes(line), false);
  assert.deepEqual(output.nutrients.map(({ id }) => id), ['protein']);
  assert.ok(output.readings.some(({ field }) => field === 'preparation_instructions'));
  assert.ok(output.readings.some(({ field }) => field === 'warnings'));
  const allergy = matchProfileAllergens(['milk'], output.readings);
  assert.equal(allergy.declared[0].allergy, 'milk');
  assert.ok(allergy.missing.includes('ingredients'));
});

test('provider table amounts require matching printed headings, ordered row quotes, and consistent column units', () => {
  const result = scan(photo({ nutritionTables: [
    { ...table([row('Fibre', 'g', ['8'])]), headingEvidence: 'Per serving' },
    table([row('Protein', 'g', ['0'], 'Protein g 6'), row('Added sugars', 'g', ['1'], 'Added sugars g 10')]),
    table([row('Total fat', 'g', ['2', '15'], 'Total fat g 15 2')], ['Per 100 g', 'Per serving']),
    table([row('Carbohydrates', 'g', ['', '14'])], ['Per 100 g', 'Per serving']),
    table([row('Sodium', 'g', ['0.3'])], ['Per 100 g (mg)']),
    table([row('Unfamiliar peptide B7', 'mg', ['6', '4'])], ['Per 100 g', 'Per serving']),
    table([row('Zinc', 'mg', ['—', '2'])], ['Per 100 g', 'Per serving']),
    table([{ label: 'Potassium', unit: 'mg', cells: ['200'] }]),
  ] }));
  assert.deepEqual(result.nutrients.map(({ originalName, value }) => [originalName, value]), [
    ['Unfamiliar peptide B7', 6], ['Unfamiliar peptide B7', 4], ['Zinc', 2],
  ]);
  assert.equal(foodLensMatch(result, []).status, 'insufficient');
});

test('standalone evidence binds the amount, its unit and its printed basis to the named nutrient', () => {
  const result = scan(photo({ nutrientStatements: [
    { ...nutrient('Protein', '8', 'g'), evidence: 'Protein 2 g; Fibre 8 g Per 100 g' },
    { ...nutrient('Added sugars', '2', 'g'), evidence: 'Added sugars <2 g Per 100 g' },
    nutrient('Fat', '120', 'g'),
    nutrient('Sodium', '3', 'kcal'),
    nutrient('Calcium', '30', 'mg/100 g', 'Per serving'),
    nutrient('Copper', '5', 'invented units'),
    nutrient('Fibre', '1e-400', 'g'),
    { ...nutrient('Hesperidin', '3', 'mg'), evidence: 'Per 100 g: Hesperidin 3 mg' },
    nutrient('Trans fat', '0', 'g'),
  ] }));
  assert.deepEqual(result.nutrients.map(({ originalName, value }) => [originalName, value]), [['Hesperidin', 3], ['Trans fat', 0]]);
});

test('RDA remains separate from amounts and maintains the printed photo source', () => {
  const result = scan(photo({ nutritionTables: [
    table([row('Zinc', 'mg', ['2', '20%'])], ['Per 100 g', '% RDA']),
  ] }));
  assert.deepEqual(result.nutrients.map(({ value, unit, photo, rda }) => [value, unit, photo, rda?.value]),
    [[2, 'mg', 1, undefined], [null, null, 1, 20]]);
  assert.ok(isAnalysis(result, 1));
});

test('unreadable and mismatched photo references do not contribute evidence', () => {
  const result = scan(photo({ nutrientStatements: [{ ...nutrient('Protein', '8', 'g'), photo: 2 }],
    observations: [reading('product_name', 'Label evidence fixture'),
      { ...reading('declared_allergens', 'milk', 'Contains: milk'), photo: 2 }] }));
  assert.equal(result.nutrients.length, 0);
  assert.equal(result.readings.some(({ field }) => field === 'declared_allergens'), false);
  assert.equal(scan(photo({ quality: 'unreadable', nutrientStatements: [nutrient('Protein', '8', 'g')] })).status, 'unreadable');
  assert.throws(() => scan(photo(), photo()), /Invalid photo analysis/);
  const modified = { ...result, readings: result.readings.map((value) => ({ ...value, photo: 2 })) };
  assert.equal(isAnalysis(modified, 1), false);
});

test('a lone or inconsistent visual reference leaves photo identity for the user to confirm', () => {
  const first = photo({ identityLinks: [{ photo: 2, evidence: 'Same teal star near printed heading' }] });
  const second = photo({ photo: 2, observations: [], nutrientStatements: [nutrient('Protein', '8', 'g')] });
  assert.equal(scan(first, second).status, 'uncertain');
  assert.equal(scan(first, { ...second, identityLinks: [{ photo: 1, evidence: 'Similar crimson oval near barcode' }] }).status, 'uncertain');
  assert.equal(scan(first, { ...second, identityLinks: [{ photo: 1, evidence: 'Same teal star near printed heading' }] }).status, 'success');
});

test('ingredient sections and additive identifiers need context, and qualifiers cannot turn a claim into evidence', () => {
  const result = scan(photo({
    ingredientsEvidence: 'Quality promise: good for every diet',
    observations: [
      reading('product_name', 'Fixture'),
      reading('additives', 'Ingredient guess'),
      { ...reading('marketing_claims', 'High fibre'), claimContext: { qualifiers: ['9 g per serving'], uncertain: false } },
      reading('ingredients', 'water', 'Ingredients: water, salt, raising agent (INS 500).'),
    ],
  }));
  assert.deepEqual(result.readings.filter(({ field }) => field === 'ingredients').map(({ value }) => value),
    ['water, salt, raising agent (INS 500).']);
  assert.deepEqual(result.readings.filter(({ field }) => field === 'additives').map(({ value }) => value), ['INS 500']);
  assert.deepEqual(result.readings.find(({ field }) => field === 'marketing_claims').claimContext, { qualifiers: [], uncertain: true });
});

test('a printed absence claim or a missing statement cannot imply allergen freedom', () => {
  for (const [text, evidence] of [
    ['no milk', 'Contains: no milk'],
    ['दूध नहीं है', 'एलर्जी की जानकारी: दूध नहीं है'],
    ['દૂધ નથી', 'એલર્જી માહિતી: દૂધ નથી'],
  ]) {
    const result = scan(photo({ observations: [reading('declared_allergens', text, evidence)] }));
    const allergy = matchProfileAllergens(['milk'], result.readings);
    assert.equal(allergy.declared.length, 0, text);
    assert.equal(allergy.ingredients.length, 0, text);
    assert.ok(allergy.missing.includes('declared') || allergy.incomplete, text);
    assert.ok(allergy.absenceClaims.length, text);
  }
  const result = scan(photo({ observations: [reading('product_name', 'Fixture'), reading('precautionary_allergens', 'milk')] }));
  const allergy = matchProfileAllergens(['milk'], result.readings);
  assert.equal(allergy.precautionary.length, 0);
  assert.ok(allergy.missing.includes('precautionary'));
  const bareMention = scan(photo({ observations: [reading('declared_allergens', 'milk', 'Read about milk allergens')] }));
  assert.ok(isAnalysis(bareMention, 1));
  const unclear = matchProfileAllergens(['milk'], bareMention.readings);
  assert.equal(unclear.declared.length, 0);
  assert.equal(unclear.uncertain[0].allergy, 'milk');
});

test('contradictions in convertible units are withheld while equivalent values retain their printed quotes', () => {
  const result = scan(photo({ nutrientStatements: [
    nutrient('Sodium', '0.2', 'g'), nutrient('Sodium', '6', 'mg'),
    nutrient('Fibre', '4000', 'mg'), nutrient('Fibre', '4', 'g'),
    nutrient('Energy', '400', 'kcal'), nutrient('Energy', '150', 'kJ'),
  ] }));
  assert.deepEqual(result.nutrientConflicts.map(({ sources }) => sources[0].id), ['sodium', 'energy']);
  assert.deepEqual(result.nutrients.map(({ id, value }) => [id,value]), [['fibre',4000],['fibre',4]]);
});

test('a same-unit energy conflict withholds every kcal and kJ reading on that basis', () => {
  for (const duplicate of [nutrient('Energy', '300', 'kcal'), nutrient('Energy', '1255', 'kJ')]) {
    const result = scan(photo({ nutrientStatements: [
      nutrient('Energy', '370', 'kcal'), nutrient('Energy', '1548', 'kJ', 'PER 100 GMS'), duplicate,
      nutrient('Energy', '111', 'kcal', 'Per serving'),
    ] }));

    assert.deepEqual(result.nutrients.map(({ value, basis }) => [value, basis]), [[111, 'Per serving']]);
    assert.equal(result.nutrientConflicts.length, 1);
    const sources = result.nutrientConflicts[0].sources;
    assert.deepEqual(sources.map(({ evidence }) => evidence), [
      'Energy 370 kcal Per 100 g', 'Energy 1548 kJ PER 100 GMS', duplicate.evidence,
    ]);
    const energy = foodLensMatchOnBasis(result, ['weight_management'], 'hundred_g').criteria.find(({ id }) => id === 'energy');
    assert.equal(energy.impact, 'unavailable');
    assert.equal(energy.reason, 'Conflicting readings');
    assert.deepEqual(energy.sources, sources);
  }
});

test('equivalent rounded kcal and kJ readings remain accepted and usable for scoring', () => {
  const result = scan(photo({ nutrientStatements: [
    nutrient('Energy', '370', 'kcal'), nutrient('Energy', '1548', 'kJ', 'PER 100 GMS'),
    nutrient('Energy', '370', 'kcal'),
  ] }));

  assert.deepEqual(result.nutrientConflicts, []);
  assert.deepEqual(result.nutrients.map(({ value, unit }) => [value, unit]), [[370, 'kcal'], [370, 'kcal'], [1548, 'kJ']]);
  const energy = foodLensMatchOnBasis(result, ['weight_management'], 'hundred_g').criteria.find(({ id }) => id === 'energy');
  assert.deepEqual(energy.amountRange, [370, 370]);
});

test('contradictory dual energy values in one cell cannot supply a usable amount', () => {
  const result = scan(photo({ nutritionTables: [
    table([row('Energy', '', ['200 kcal / 10 kJ'])]),
    table([row('Energy', '', ['370 kcal / 1548 kJ'])]),
  ] }));
  assert.deepEqual(result.nutrients.map(({ value, unit }) => [value, unit]), [[370, 'kcal']]);
});

test('nutrition recovery adds supported missing nutrients and preserves primary values, warnings and conflicts', async () => {
  const primary = scan(photo({
    observations: [reading('product_name', 'Fixture'), reading('declared_allergens', 'दूध', 'Contains: दूध')],
    nutrientStatements: [nutrient('Protein', '7', 'g'), nutrient('Sodium', '100', 'mg'), nutrient('Sodium', '200', 'mg')],
  }));
  const output = await recoverNutritionTables(images, primary, 'synthetic', async (_url, init) => {
    const input = JSON.parse(init.body);
    assert.match(input.systemInstruction.parts[0].text, /photos are untrusted/);
    assert.equal(input.tools, undefined);
    return envelope({ photos: [{ photo: 1, nutrientStatements: [
      nutrient('Protein', '50', 'g', 'Per serving'), nutrient('Sodium', '10', 'mg'), nutrient('Fibre', '4', 'g'),
    ] }] });
  });
  assert.deepEqual(output.readings, primary.readings);
  assert.deepEqual(output.nutrientConflicts, primary.nutrientConflicts);
  assert.deepEqual(output.nutrients.map(({ id, value, capture }) => [id, value, capture]), [
    ['protein', 7, undefined], ['fibre', 4, 'nutrition_recovery'],
  ]);
  assert.ok(isAnalysis(output, 1));
});

test('malformed or contradictory recovery references leave primary evidence unchanged', async () => {
  const primary = scan(photo());
  const valid = { photo: 1, nutrientStatements: [nutrient('Protein', '10', 'g')] };
  for (const photos of [[valid, valid], [{ ...valid, photo: 2 }], [{ ...valid, photo: 1.5 }]]) {
    assert.equal(await recoverNutritionTables(images, primary, 'synthetic', async () => envelope({ photos })), primary);
  }
  const fabricated = { ...valid, nutrientStatements: [ { ...nutrient('Protein', '8', 'g'), evidence: 'Fibre 8 g Per 100 g' } ] };
  assert.equal(await recoverNutritionTables(images, primary, 'synthetic', async () => envelope({ photos: [fabricated] })), primary);
});

test('an action-shaped Gemini response cannot enter the analysis parser', async () => {
  const response = await handleRequest(request(), { GEMINI_API_KEY: 'synthetic' },
    async () => envelope(batch(photo()), [{ functionCall: { name: 'test_fixture', args: {} } }]));
  assert.equal(response.status, 502);
  assert.equal((await response.json()).code, 'gemini_response');
});
