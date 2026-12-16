import { jpegBytes } from './image-fixtures.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleRequest } from '../worker/index.ts';
import { isAnalysis, normalizeAnalysis } from '../shared/packaged-food.ts';

const jpeg = new File([jpegBytes], 'label.jpg', { type: 'image/jpeg' });
const observation = (field, value, evidence = value, unit = '', basis = '') => ({ field, value, evidence, unit, basis });
const nutrientNames = { calories: 'Energy', protein: 'Protein', added_sugar: 'Added sugars', sodium: 'Sodium', fat: 'Fat', fibre: 'Fibre' };
const photo = (number, observations, match = 'same_product') => ({
  photo: number, quality: 'readable', match, identityEvidence: 'Example cereal package with a green stripe',
  observations: observations.filter(({ field }) => !nutrientNames[field]),
  nutrientStatements: observations.filter(({ field }) => nutrientNames[field]).map(({ field, value, unit, basis, evidence }) =>
    ({ name: nutrientNames[field], amount: value, unit, basis, evidence })),
});
const report = (...photos) => ({ photos, relationship: 'same_product' });
const front = { ...photo(1, [observation('product_name', 'Example cereal')]),
  identityLinks: [{ photo: 2, evidence: 'Matching green stripe with a blue sun emblem in both photos' }] };
const back = { ...photo(2, [
  observation('calories', '370', 'Energy 370 kcal per 100 g', 'kcal', 'per 100 g'),
  observation('calories', '111', 'Energy 111 kcal per serving (30 g)', 'kcal', 'per serving (30 g)'),
  observation('protein', '8', 'Protein 8 g per 100 g', 'g', 'per 100 g'),
  observation('added_sugar', '4', 'Total sugars 4 g per 100 g', 'g', 'per 100 g'),
  observation('sodium', '50', 'Sodium 150 mg per 100 g', 'mg', 'per 100 g'),
  observation('fat', '5', 'Fat 5 g', 'g', 'per 100 g'),
  observation('fibre', '100', 'Fibre unreadable per 100 g', 'g', 'per 100 g'),
  observation('calories', '1548', 'Energy 1548 kJ per 100 g', 'kJ', 'per 100 g'),
]), identityLinks: [
  { photo: 1, evidence: 'Matching green stripe with a blue sun emblem in both photos' },
] };

function request(files = [jpeg], headers = {}) {
  const body = new FormData();
  for (const file of files) body.append('images', file);
  return new Request('http://localhost:8787/api/packaged-food/analyze', { method: 'POST', body, headers });
}

function gemini(result) {
  return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(result) }] } }] });
}

test('preserves separate label bases and retains only supported readings', () => {
  const result = normalizeAnalysis(report(front, back), 2);
  assert.equal(result.status, 'success');
  assert.deepEqual(result.readings.map(({ field, value, photo }) => [field, value, photo]), [['product_name', 'Example cereal', 1]]);
  assert.deepEqual(result.nutrients.map(({ id, value, basis, photo }) => [id, value, basis, photo]), [
    ['energy', 370, 'per 100 g', 2], ['energy', 111, 'per serving (30 g)', 2],
    ['protein', 8, 'per 100 g', 2], ['energy', 1548, 'per 100 g', 2],
  ]);
});

test('rejects conflicting identities but does not treat a model mismatch without evidence as confirmed', () => {
  const different = normalizeAnalysis(report(front, photo(2, [...back.observations, observation('product_name', 'Different cereal')])), 2);
  assert.equal(different.status, 'different_products');
  assert.equal('readings' in different || 'sources' in different, false);
  const unsupported = normalizeAnalysis({
    ...report(front, photo(2, back.observations, 'different_products')), relationship: 'different_products',
  }, 2);
  assert.equal(unsupported.status, 'uncertain');
  assert.throws(() => normalizeAnalysis(report(front, front), 2));
});

test('conflicting readings for the same basis become unknown and retain their sources', () => {
  const third = { ...photo(3, [
    observation('calories', '300', 'Energy 300 kcal per 100 g', 'kcal', 'per 100 g'),
  ]), identityLinks: [{ photo: 2, evidence: 'Same green stripe and blue sun emblem above the label' }] };
  const linkedBack = { ...back, identityLinks: [...back.identityLinks, { photo: 3, evidence: 'Same green stripe and blue sun emblem above the label' }] };
  const result = normalizeAnalysis(report(front, linkedBack, third), 3);
  assert.equal(result.status, 'success');
  const [conflict] = result.nutrientConflicts;
  assert.deepEqual([conflict.sources[0].id, conflict.sources[0].basis, conflict.sources[0].unit], ['energy', 'per 100 g', 'kcal']);
  assert.deepEqual(conflict.sources.map(({ photo, value, unit }) => [photo, value, unit]), [[2, 370, 'kcal'], [2, 1548, 'kJ'], [3, 300, 'kcal']]);
  assert.deepEqual(result.nutrients.filter(({ id }) => id === 'energy').map(({ value }) => value), [111]);
});

test('worker sends only image input to Gemini and returns validated readings', async () => {
  const response = await handleRequest(request([jpeg, jpeg]), { GEMINI_API_KEY: 'test-key' }, async (url, init) => {
    assert.match(String(url), /gemini-3\.1-flash-lite:generateContent$/);
    assert.equal(init.headers['x-goog-api-key'], 'test-key');
    assert.equal(init.redirect, 'manual', 'Wrangler must be able to send the request without following redirects');
    assert.equal(String(url).includes('test-key'), false);
    assert.equal(JSON.parse(init.body).contents[0].parts.filter(({ inlineData }) => inlineData).length, 2);
    return gemini(report(front, back));
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.json()).status, 'success');
});

test('worker rejects spoofed images, cross-site requests and oversized bodies before calling Gemini', async () => {
  const never = async () => assert.fail('Gemini should not be called');
  const env = { GEMINI_API_KEY: 'test-key' };
  assert.equal((await handleRequest(request([new File(['text'], 'spoof.jpg', { type: 'image/jpeg' })]), env, never)).status, 415);
  assert.equal((await handleRequest(request([jpeg], { Origin: 'https://unrelated.example' }), env, never)).status, 403);
  assert.equal((await handleRequest(request([jpeg], { 'Content-Length': String(20 * 1024 * 1024) }), env, never)).status, 413);
});

test('worker handles quota limits, missing config, and malformed provider responses', async () => {
  const env = { GEMINI_API_KEY: 'test-key' };
  const limited = await handleRequest(request(), env, async () => new Response('', { status: 429, headers: { 'Retry-After': '45' } }));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '45');
  assert.equal((await handleRequest(request(), {}, fetch)).status, 503);
  assert.equal((await handleRequest(request(), env, async () => gemini({ nonsense: true }))).status, 502);
});

test('worker reports a rejected Gemini key without leaking the upstream message', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const response = await handleRequest(request(), { GEMINI_API_KEY: 'test-key' }, async () => Response.json({
    error: {
      status: 'INVALID_ARGUMENT',
      message: 'Rejected secret test-key',
      details: [{ reason: 'API_KEY_INVALID', metadata: { project: 'private-project' } }],
    },
  }, { status: 400 }));
  const body = await response.json();
  assert.equal(response.status, 502);
  assert.equal(body.code, 'gemini_credentials');
  assert.match(body.error, /Gemini.*API key/i);
  const log = JSON.stringify(warn.mock.calls[0].arguments);
  assert.ok(body.reference);
  assert.ok(log.includes(body.reference));
  assert.match(log, /API_KEY_INVALID/);
  assert.match(log, /"upstreamStatus":400/);
  assert.doesNotMatch(log + JSON.stringify(body), /test-key|private-project/);
});

test('worker distinguishes Gemini transport errors and an invalid result', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const env = { GEMINI_API_KEY: 'test-key' };
  const transport = await handleRequest(request(), env, async () => { throw new TypeError('Illegal invocation'); });
  assert.equal((await transport.json()).code, 'gemini_connection');
  assert.match(JSON.stringify(warn.mock.calls[0].arguments), /ILLEGAL_INVOCATION/);
  const invalid = await handleRequest(request(), env, async () => gemini({ nonsense: true }));
  assert.equal((await invalid.json()).code, 'gemini_response');
  assert.match(JSON.stringify(warn.mock.calls[1].arguments), /INVALID_LABEL_SCHEMA/);
});

test('maps printed nutrition cells to their own columns and preserves wrapped ingredients', () => {
  const reference = [
    ['calories', 'Energy (kcal)', '462', '4.3'],
    ['protein', 'Protein (g)', '6.7', ''],
    ['carbohydrates', 'Carbohydrate (g)', '75.9', ''],
    ['sugar', 'Total Sugars (g)', '27.7', ''],
    ['added_sugar', 'Added Sugars (g)', '26.9', '10.1'],
    ['fat', 'Total Fat (g)', '14.6', '4.1'],
    ['saturated_fat', 'Saturated Fat (g)', '6.8', '5.8'],
    ['trans_fat', 'Trans Fat (g)', '0', '0'],
    ['cholesterol', 'Cholesterol (mg)', '0', ''],
    ['sodium', 'Sodium (mg)', '281', '2.6'],
  ];
  const ingredients = 'INGREDIENTS: Wheat flour, sugar,\nvegetable oil, milk solids.';
  const result = normalizeAnalysis(report({
    ...photo(1, [
      observation('product_name', 'Example biscuits', 'Example biscuits', '', 'label'),
      observation('serving_size', '18.8', 'Serving Size: 18.8 g', 'g', 'label'),
      observation('declared_allergens', 'Wheat and milk', 'CONTAINS: Wheat and milk', '', 'label'),
    ]),
    nutritionTables: [{
      headings: ['Amount per 100g', '% RDA per serving'],
      rows: reference.map(([, label, amount, rda]) => ({ label, unit: '', cells: [amount, rda] })),
    }],
    ingredientsEvidence: ingredients,
  }), 1);
  assert.equal(result.status, 'success');
  for (const [, label, amount] of reference) {
    const readings = result.nutrients.filter((reading) => reading.originalName === label && reading.value !== null);
    assert.equal(readings.length, 1, label);
    assert.equal(readings[0].value, Number(amount), label);
    assert.equal(readings[0].basis, 'Amount per 100g', label);
    assert.equal(readings[0].evidence, `Amount per 100g\n${label}\n${amount}`);
  }
  assert.equal(result.readings.find((reading) => reading.field === 'ingredients').evidence, ingredients);
  assert.equal(result.readings.find((reading) => reading.field === 'serving_size')?.value, '18.8');
  assert.equal(result.readings.find((reading) => reading.field === 'product_name')?.value, 'Example biscuits');
  assert.equal(result.readings.find((reading) => reading.field === 'declared_allergens')?.value, 'Wheat and milk');
  assert.equal(isAnalysis(result), true);
});

test('keeps actual serving amounts separate and withholds ambiguous or unsupported cells', () => {
  const result = normalizeAnalysis(report({
    ...photo(1, [
      observation('protein', '5', 'Protein 5 g RDA per serving', 'g', 'RDA per serving'),
      observation('fat', '10', 'Fat 10% per serving', '%', 'per serving'),
      observation('sodium', '50', 'Sodium 50 mg', 'mg', 'per 100g'),
    ]),
    nutritionTables: [{
      headings: ['Per 100 g', 'Amount per serving (18.8 g)', '% RDA'],
      rows: [
        { label: 'Protein (g)', unit: '', cells: ['6.7', '1.3', ''] },
        { label: 'Sodium (mg)', unit: '', cells: ['281', '2.6'] },
        { label: 'Added sugars', unit: '', cells: ['26.9', '', '10.1'] },
        { label: 'Calcium', unit: 'mg', cells: ['40', '', ''] },
        { label: 'Total Fat', unit: '', cells: ['14.6g', '2.7 g', '4.1'] },
      ],
    }],
  }), 1);
  assert.equal(result.status, 'success');
  assert.deepEqual(result.nutrients.filter(({ value }) => value !== null).map(({ id, value }) => [id, value]), [
    ['protein', 6.7], ['protein', 1.3], ['calcium', 40], ['fat', 14.6], ['fat', 2.7],
  ]);
});

test('a matching front and back can link a readable ingredient close-up by a specific shared mark', () => {
  const front = photo(1, [observation('product_name', 'Bright Oats'), observation('brand', 'Example Foods')]);
  const rear = { ...photo(2, [observation('product_name', 'Bright Oats'), observation('brand', 'Example Foods'), ...back.observations]), nutrientStatements: back.nutrientStatements, identityLinks: [{ photo: 3, evidence: 'Identical blue sun emblem adjoining the ingredients panel' }] };
  const detail = { ...photo(3, [], 'uncertain'), identityLinks: [{ photo: 2, evidence: 'Identical blue sun emblem adjoining the ingredients panel' }], ingredientsEvidence: 'Ingredients: oats, salt' };
  const result = normalizeAnalysis(report(front, rear, detail), 3);
  assert.equal(result.status, 'success');
  assert.ok(result.readings.some((reading) => reading.field === 'ingredients' && reading.photo === 3));
  assert.ok(result.nutrients.some((reading) => reading.id === 'protein' && reading.photo === 2));
  assert.equal(isAnalysis(result), true);
});

test('uncertain photos keep validated readings separate for confirmation', () => {
  const result = normalizeAnalysis({ ...report(front, { ...back, identityLinks: [], match: 'uncertain' }), relationship: 'uncertain' }, 2);
  assert.equal(result.status, 'uncertain');
  assert.deepEqual(result.sources.map(({ photo, readings, nutrients }) => [photo, [...new Set([...readings, ...nutrients].map((reading) => reading.photo))]]), [[1, [1]], [2, [2]]]);
  assert.equal(isAnalysis(result), true);
});

test('rejects different variants and keeps differing pack sizes and their package details separate', () => {
  const pack = (number, variant, weight, unit, price) => photo(number, [
    observation('product_name', 'Example Plus'), observation('brand', 'Example'),
    observation('variant', variant, `Variant: ${variant}`),
    observation('package_weight', weight, `Net Weight ${weight} ${unit}`, unit),
    observation('mrp', price, `MRP ₹${price}`, '₹'),
  ]);
  const small = pack(1, "Women's", '500', 'g', '400');
  const different = normalizeAnalysis(report(small, pack(2, "Mother's", '500', 'g', '450')), 2);
  assert.equal(different.status, 'different_products');
  assert.equal('sources' in different, false);
  const sizes = normalizeAnalysis(report(small, pack(2, "Women's", '1', 'kg', '700')), 2);
  assert.equal(sizes.status, 'uncertain');
  assert.deepEqual(sizes.sources.map((source) => source.readings.find((reading) => reading.field === 'mrp').value), ['400', '700']);
  const equivalent = normalizeAnalysis(report(small, pack(2, "Women's", '0.5', 'kg', '400')), 2);
  assert.equal(equivalent.status, 'success');
});

test('single-image analysis retains declared additives and actual claims without promoting warning text', () => {
  const result = normalizeAnalysis(report(photo(1, [
    observation('additives', 'Lecithin (INS 322)', 'Emulsifier: Lecithin (INS 322)'),
    observation('marketing_claims', 'High in fibre'),
    observation('marketing_claims', 'Not for medicinal use'),
    observation('marketing_claims', 'May contain milk'),
    observation('marketing_claims', 'Store in a cool, dry place'),
  ])), 1);
  assert.deepEqual(result.readings.map(({ field, value }) => [field, value]), [
    ['additives', 'Lecithin (INS 322)'], ['marketing_claims', 'High in fibre'],
  ]);
});

test('a readable barcode can link complementary photos and different GTINs stay separate', () => {
  const barcode = (number, digits) => photo(number, [observation('barcode', digits, `Barcode: ${digits}`)]);
  const first = barcode(1, '4006381333931');
  assert.equal(normalizeAnalysis(report(first, barcode(2, '4 006381 333931')), 2).status, 'success');
  assert.equal(normalizeAnalysis(report(first, barcode(2, '5901234123457')), 2).status, 'different_products');
  assert.equal(normalizeAnalysis(report(first, barcode(2, '4006381333932')), 2).status, 'uncertain');
});

test('retains a printed INS code from the ingredient block when no additive observation was supplied', () => {
  const result = normalizeAnalysis(report({
    ...photo(1, []),
    ingredientsEvidence: 'Ingredients: flour, raising agent (INS 500(ii)), salt.',
  }), 1);
  assert.deepEqual(result.readings.filter(({ field }) => field === 'additives').map(({ value, photo }) => [value, photo]), [['INS 500(ii)', 1]]);
});

test('matching photos with conflicting package-specific values preserve both source quotes', () => {
  const pack = (number, price) => photo(number, [
    observation('product_name', 'Example Chocolate Bites'), observation('brand', 'Example'),
    observation('mrp', price, `MRP ₹${price}`, '₹'),
  ]);
  const result = normalizeAnalysis(report(pack(1, '80'), pack(2, '90')), 2);
  assert.equal(result.status, 'success');
  assert.equal(result.readings.some(({ field }) => field === 'mrp'), false);
  assert.deepEqual(result.conflicts.find(({ field }) => field === 'mrp').sources.map(({ photo, value }) => [photo, value]), [[1, '80'], [2, '90']]);
});

test("Women's Plus printed GMS heading reaches scoring and summary through the Worker", async () => {
  const { foodLensMatch } = await import('../src/features/profiles/match-score.ts');
  const { buildSummary } = await import('../shared/product-summary.ts');
  const printed = 'PER 100 GMS';
  const scan = { ...photo(1,[observation('product_name',"Horlicks Women's Plus")]), nutritionTables:[
    {headings:[printed],headingEvidence:printed,rows:[
      {label:'PROTEIN',unit:'GMS',cells:['15'],evidence:'PROTEIN GMS 15'},
      {label:'Total Carbohydrate',unit:'g',cells:['68.2'],evidence:'Total Carbohydrate g 68.2'},
      {label:'Total sugars',unit:'g',cells:['28'],evidence:'Total sugars g 28'},
    ]},
  ] };
  const response = await handleRequest(request(), { GEMINI_API_KEY:'mock-key' }, async (_url, init) =>
    JSON.parse(init.body).contents[0].parts.some(({inlineData}) => inlineData) ? gemini(report(scan)) : new Response(null,{status:429}));
  assert.equal(response.status,200);
  const label = await response.json();
  assert.ok(isAnalysis(label,1));
  assert.deepEqual(label.nutrients.map(({id,value,basis})=>[id,value,basis]),[
    ['protein',15,printed],['carbohydrates',68.2,printed],['sugars',28,printed],
  ]);
  const balanced = foodLensMatch(label,[]);
  assert.equal(balanced.basis,'hundred_g');
  assert.equal(balanced.completeness.count,1);
  assert.equal(balanced.status,'insufficient');
  assert.match(balanced.reason,/fibre.*added sugars/i);
  const highProtein = foodLensMatch(label,['high_protein']);
  assert.ok(highProtein.completeness.percent > balanced.completeness.percent);
  assert.match(buildSummary(label,['high_protein']).overview,/protein/i);
  assert.ok(buildSummary(label).points.some(({kind,text})=>kind==='consider' && /28 g of total sugar/.test(text)));
  assert.doesNotMatch(buildSummary(label).guidance,/scan a clearer/);
});

test("explicit zero added sugars remains distinct from total sugars on a GMS heading", async () => {
  const { foodLensMatch } = await import('../src/features/profiles/match-score.ts');
  const label = normalizeAnalysis(report({
    ...photo(1, [observation('product_name', 'Example fortified powder')]),
    nutritionTables:[{headings:['PER 100 GMS'],rows:[
      {label:'Protein',unit:'g',cells:['15']}, {label:'Dietary fibre',unit:'g',cells:['6']},
      {label:'Sodium',unit:'mg',cells:['100']}, {label:'Saturated fat',unit:'g',cells:['1']},
      {label:'Total sugars',unit:'g',cells:['28']}, {label:'Added sugars',unit:'g',cells:['0']},
    ]}],
  }),1);
  assert.ok(isAnalysis(label,1));
  assert.equal(label.nutrients.find(({id})=>id==='added_sugars').value,0);
  assert.equal(label.nutrients.find(({id})=>id==='sugars').value,28);
  const score = foodLensMatch(label,['lower_sugar']);
  assert.equal(score.completeness.percent,100);
  assert.deepEqual(score.unassessedGoals,[]);
});

test('AUD-02 rate-limited uploads are denied before the multipart body is read',async()=>{
  const upload=request();
  let called=0;
  const response=await handleRequest(upload,{GEMINI_API_KEY:'fixture'},async()=>{called++;},()=>12);
  assert.equal(response.status,429);
  assert.equal(response.headers.get('Retry-After'),'12');
  assert.equal(upload.bodyUsed,false);
  assert.equal(called,0);
});

test('AUD-16 client cancellation reaches extraction and skips highlight prioritization',async()=>{
  const abort=new AbortController();
  const body=new FormData();
  body.append('images',jpeg);
  const upload=new Request('http://localhost:8787/api/packaged-food/analyze',{method:'POST',body,signal:abort.signal});
  let calls=0;
  const response=await handleRequest(upload,{GEMINI_API_KEY:'fixture'},async(_url,{signal})=>{
    calls++;
    abort.abort();
    assert.equal(signal.aborted,true);
    signal.throwIfAborted();
  });
  assert.equal(response.status,499);
  assert.equal(calls,1);
});

test('AUD-16 client cancellation also reaches optional highlight prioritization',async()=>{
  const {prioritizeSummary}=await import('../worker/gemini.ts');
  const {sample}=await import('./coach-fixtures.mjs');
  const controller=new AbortController();
  let calls=0;
  let cancelled=false;
  const order=await prioritizeSummary(sample('cancelled highlights').result,'fixture',async(_url,{signal})=>{
    calls++;
    controller.abort();
    cancelled=signal.aborted;
    signal.throwIfAborted();
  },controller.signal);
  assert.deepEqual(order,[]);
  assert.equal(calls,1);
  assert.equal(cancelled,true);
});
