import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { defaultIntake, validatePlannerApiRequest } from '../shared/planner.ts';
import { buildPlannerApiPayload } from '../shared/planner-engine.ts';
import { generatePersonalizedPlan } from '../src/features/coach/planner-client.ts';
import { handleRequest } from '../worker/index.ts';
import { prepareProviderImage } from '../worker/image-validation.ts';
import { extendedWebpBytes, jpegBytes, jpegImageDescription, pngPixelsOnly, pngWithImageDescription, syntheticImageNote } from './image-fixtures.mjs';

test('image egress removes identifying metadata and preserves the encoded pixels and dimensions', () => {
  const jpegWithDescription = Buffer.concat([jpegBytes.subarray(0, 2), jpegImageDescription(), jpegBytes.subarray(2)]);
  for (const [type, input, marker, expected] of [
    ['image/jpeg', jpegWithDescription, syntheticImageNote, jpegBytes],
    ['image/png', pngWithImageDescription(), syntheticImageNote, pngPixelsOnly],
    ['image/webp', extendedWebpBytes, 'synthetic-fixture', undefined],
  ]) {
    assert.ok(input.includes(marker));
    const clean = prepareProviderImage(input, type, () => {});
    assert.equal(clean.status, 'ok', type);
    assert.equal(clean.pixels, 256, type);
    assert.equal(Buffer.from(clean.bytes).includes(marker), false, type);
    if (expected) assert.deepEqual(Buffer.from(clean.bytes), expected, type);
    const final = prepareProviderImage(clean.bytes, type, () => {});
    assert.equal(final.status, 'ok', type);
    assert.equal(final.bytes, clean.bytes, type);
  }
});

test('Planner consent gates cookie-free requests carrying only a meal count and allowed catalog IDs', async () => {
  const intake = {
    ...defaultIntake(), profileId: 'synthetic-account-profile', age: 40, health: ['pregnancy_lactation'],
    allergies: ['milk'], customRestrictions: 'synthetic-private-note',
    availableFoods: ['rice', 'synthetic-private-entry'], customFoods: ['synthetic-private-recipe'],
    selectedScanIds: ['synthetic-private-scan'], dailyBudgetInr: 378,
  };
  let requests = 0;
  const send = async (url, init) => {
    assert.equal(url, '/api/planner');
    assert.equal(init.credentials, 'omit');
    assert.deepEqual(Object.keys(JSON.parse(init.body)), ['mealsPerDay', 'permittedMeals']);
    assert.doesNotMatch(init.body, /synthetic-|pregnancy_lactation|dailyBudget|reviewReasons|lifestyle|378/);
    const fields = validatePlannerApiRequest(JSON.parse(init.body));
    assert.ok(fields.permittedMeals.length);
    requests++;
    return Response.json({ error: 'synthetic fallback' }, { status: 503 });
  };
  assert.equal((await generatePersonalizedPlan(intake, [], { consent: false, online: true, send })).plan.source, 'local');
  assert.equal((await generatePersonalizedPlan(intake, [], { consent: true, online: false, send })).plan.source, 'local');
  assert.equal(requests, 0);
  assert.equal((await generatePersonalizedPlan(intake, [], { consent: true, online: true, send, reasons: ['too_expensive'] })).plan.source, 'local');
  assert.equal(requests, 1);
});

test('Planner rejects arbitrary IDs, duplicates and extra nested or top-level data', () => {
  const payload = buildPlannerApiPayload(defaultIntake());
  const [allowed] = payload.permittedMeals;
  assert.ok(validatePlannerApiRequest(payload));
  assert.equal(validatePlannerApiRequest({ ...payload, account: 'synthetic-account' }), undefined);
  assert.equal(validatePlannerApiRequest({ ...payload, permittedMeals: [{ ...allowed, slot: 'bedtime' }] }), undefined);
  assert.equal(validatePlannerApiRequest({ ...payload, permittedMeals: [allowed, { id: 'synthetic_input_99' }] }), undefined);
  assert.equal(validatePlannerApiRequest({ ...payload, permittedMeals: [allowed, allowed] }), undefined);
});

test('Gemini errors do not echo provider content into public errors or application logs', async t => {
  const warnings = t.mock.method(console, 'warn', () => {});
  const form = new FormData();
  form.append('images', new Blob([jpegBytes], { type: 'image/jpeg' }), 'synthetic-upload-name.jpg');
  const input = new Request('http://localhost/api/packaged-food/analyze', {
    method: 'POST', body: form, headers: { Cookie: 'session=synthetic-cookie' },
  });
  const send = async () => Response.json({ error: {
    status: 'INVALID_ARGUMENT', message: syntheticImageNote, details: [{ reason: 'synthetic-private-diagnostic' }],
  } }, { status: 400 });
  const result = await handleRequest(input, { GEMINI_API_KEY: 'synthetic-key' }, send);
  assert.equal(result.status, 502);
  assert.equal(warnings.mock.callCount(), 1);
  const logged = warnings.mock.calls[0].arguments;
  assert.equal(logged[1].reason, 'INVALID_ARGUMENT');
  assert.doesNotMatch(JSON.stringify(logged) + await result.text(), /synthetic-image-note|synthetic-private-diagnostic|synthetic-cookie|synthetic-key|synthetic-upload-name/);
});

test('checked-in local and hosted configurations keep Gemini disabled, even with a synthetic key present', async () => {
  for (const config of ['wrangler.jsonc', 'wrangler.deploy.jsonc']) {
    assert.match(readFileSync(new URL('../' + config, import.meta.url), 'utf8'), /"GEMINI_ENABLED"\s*:\s*"false"/);
  }
  const input = new Request('http://localhost/api/planner', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildPlannerApiPayload(defaultIntake())),
  });
  const result = await handleRequest(input, {
    GEMINI_API_KEY: 'synthetic-key', GEMINI_ENABLED: 'false', GEMINI_APP_ORIGIN: 'http://localhost',
    GEMINI_QUOTA: { idFromName: () => assert.fail('disabled inference opened the ledger') },
  }, () => assert.fail('disabled inference tried to contact Gemini'));
  assert.equal(result.status, 503);
  assert.equal(input.bodyUsed, false);
});
