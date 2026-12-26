import test from 'node:test';
import assert from 'node:assert/strict';
import {
  budgetTierFromInr,
  defaultIntake,
  sanitizeIntake,
  validatePlannerApiRequest,
  validatePlannerApiResponse,
} from '../shared/planner.ts';
import { indianMealCatalog } from '../shared/planner-catalog.ts';
import {
  buildPlannerApiPayload,
  buildWeeklyMealPlan,
  deduplicatePackagedPool,
  isAvailableFoodSafe,
  isPackagedFoodSafe,
  isTextSafeForIntake,
  replaceMealInPlan,
  replacementChoicesForSlot,
} from '../shared/planner-engine.ts';
import { localizePlannedMeal, localizeSafetyCopy } from '../shared/planner-i18n.ts';
import { generatePersonalizedPlan } from '../src/features/coach/planner-client.ts';
import { buildPdfFromJpegPages } from '../src/features/coach/planner-pdf.ts';
import { plannerStorageKey, readPlannerWorkspace } from '../src/features/coach/planner-store.ts';
import { handlePlanner } from '../worker/planner.ts';
import { normalizeAnalysis } from '../shared/packaged-food.ts';

function scanFixture(name, declaredAllergen, ingredients) {
  const result = normalizeAnalysis({
    relationship: 'same_product',
    photos: [{
      photo: 1,
      quality: 'readable',
      match: 'same_product',
      identityEvidence: '',
      observations: [
        { field: 'product_name', value: name, unit: '', basis: '', evidence: name },
        ...(declaredAllergen ? [{ field: 'declared_allergens', value: declaredAllergen, unit: '', basis: '', evidence: `Contains ${declaredAllergen}` }] : []),
        { field: 'serving_size', value: '30', unit: 'g', basis: '', evidence: 'Serving size 30 g' },
      ],
      ingredientsEvidence: `Ingredients: ${ingredients}`,
    }],
  }, 1);
  return { id: name.toLowerCase().replace(/\s+/g, '-'), result, photoCount: 1 };
}

test('planner builds 7-day schedules matching meal count, availability, and dietary exclusions', () => {
  const jainIntake = sanitizeIntake({
    ...defaultIntake(),
    diet: 'jain',
    allergies: ['milk', 'peanuts'],
    mealsPerDay: 5,
    availableFoods: ['poha', 'dal', 'rice', 'moong', 'fruits', 'vegetables'],
    duration: '1_month',
  });
  const plan = buildWeeklyMealPlan(jainIntake, []);
  assert.equal(plan.days.length, 7);
  for (const day of plan.days) {
    assert.equal(day.meals.length, 5);
    for (const meal of day.meals) {
      const cat = indianMealCatalog.find((m) => m.id === meal.mealId);
      if (cat) {
        assert.ok(cat.diets.includes('jain'), `${cat.name} should be Jain compliant`);
        assert.equal(cat.allergens.includes('milk'), false);
        assert.equal(cat.allergens.includes('peanuts'), false);
      }
    }
  }
  assert.equal(plan.source, 'local');
});

test('planner enforces under-18 weight-loss/gain guard and clinical medical-review notices', () => {
  const minor = sanitizeIntake({ ...defaultIntake(), age: 15, goal: 'weight_loss' });
  const minorPlan = buildWeeklyMealPlan(minor, []);
  assert.equal(minorPlan.safety.minorAdjusted, true);
  assert.equal(minorPlan.safety.effectiveGoal, 'balanced_nutrition');
  assert.match(minorPlan.safety.medicalDisclaimer, /Under-18 safeguard/i);

  const clinical = sanitizeIntake({
    ...defaultIntake(),
    age: 30,
    health: ['diabetes_blood_sugar', 'pregnancy_lactation'],
  });
  const clinicalPlan = buildWeeklyMealPlan(clinical, []);
  assert.equal(clinicalPlan.safety.requiresMedicalReview, true);
  assert.match(clinicalPlan.safety.medicalDisclaimer, /dietitian/i);
});

test('packaged food integration excludes allergic scans and warns on incomplete scans without fabricating allergy safety', () => {
  const milkBiscuit = scanFixture('Milk Cream Biscuit', 'Milk', 'Wheat flour, milk solids, sugar');
  const unknownBar = scanFixture('Oat Energy Bar', '', 'Rolled oats, honey');
  const intake = sanitizeIntake({
    ...defaultIntake(),
    allergies: ['milk'],
    selectedScanIds: [milkBiscuit.id, unknownBar.id],
  });

  const milkCheck = isPackagedFoodSafe(milkBiscuit, intake);
  assert.equal(milkCheck.safe, false);

  const unknownCheck = isPackagedFoodSafe(unknownBar, intake);
  assert.equal(unknownCheck.safe, true);
  assert.match(unknownCheck.warning ?? '', /incomplete/i);

  const plan = buildWeeklyMealPlan(intake, [milkBiscuit, unknownBar]);
  assert.ok(!plan.days.some((d) => d.meals.some((m) => m.packagedId === milkBiscuit.id)));
  assert.ok(plan.safety.unconfirmedPackagedWarnings.some((w) => /Milk Cream Biscuit/.test(w)));
  assert.ok(plan.safety.unconfirmedPackagedWarnings.some((w) => /Oat Energy Bar/.test(w)));
});

test('single meal replacement and practicality review adjust the schedule safely without budget fabrications', () => {
  const intake = sanitizeIntake({
    ...defaultIntake(),
    diet: 'vegetarian',
    allergies: ['tree_nuts'],
    dailyBudgetInr: 140,
    mealsPerDay: 4,
  });
  assert.equal(budgetTierFromInr(intake.dailyBudgetInr), 'low');

  const plan = buildWeeklyMealPlan(intake, []);
  assert.match(plan.safety.budgetNotice, /not live market prices/i);

  const day0 = plan.days[0];
  const choices = replacementChoicesForSlot(intake, day0.meals[0].slot, day0.meals[0].mealId, []);
  assert.ok(choices.length >= 1);
  const replaced = replaceMealInPlan(plan, 0, 0, choices[0]);
  assert.equal(replaced.days[0].meals[0].mealId, choices[0].mealId);

  const adjusted = buildWeeklyMealPlan(intake, [], { reasons: ['too_expensive', 'want_more_variety', 'difficult_to_prepare'] });
  assert.equal(adjusted.reviewSummary?.length, 3);
  assert.equal(adjusted.days.length, 7);
});

test('planner API payload excludes private personal fields and Worker rejects invalid/unpermitted model outputs', async () => {
  const intake = sanitizeIntake({
    ...defaultIntake(),
    profileId: 'private-member-id',
    age: 16,
    heightCm: 165,
    weightKg: 52,
    allergies: ['milk', 'peanuts'],
    health: ['diabetes_blood_sugar'],
    customRestrictions: 'Private doctor note',
    diet: 'vegetarian',
    cooking: 'basic_induction_kettle',
    mealsPerDay: 4,
  });

  const payload = buildPlannerApiPayload(intake);
  const serialized = JSON.stringify(payload);
  assert.doesNotMatch(serialized, /private-member-id|diabetes|Private doctor|165|52/);
  assert.equal('allergies' in payload, false);
  assert.ok(validatePlannerApiRequest(payload));

  const unpermittedSchedule = {
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => ({
      day,
      mealIds: ['unvetted_milk_dish', 'bf_idli_sambar', 'sn_fruit_banana_nuts', 'dn_khichdi_vegan'],
    })),
  };
  assert.equal(validatePlannerApiResponse(unpermittedSchedule, new Set(payload.permittedMeals.map((m) => m.id)), 4), undefined);

  const req = (body, headers = {}) => new Request('https://foodlens.test/api/planner', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const noSend = () => { throw new Error('Should not send'); };
  assert.equal((await handlePlanner(req(payload, { Origin: 'https://evil.test' }), 'key', noSend, () => 0)).status, 403);
  assert.equal((await handlePlanner(req(payload), undefined, noSend, () => 0)).status, 503);
  assert.equal((await handlePlanner(req(payload), 'key', noSend, () => 15)).status, 429);

  // Worker rejects adversarial model JSON proposing unpermitted meal IDs
  const badGemini = Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(unpermittedSchedule) }] } }] });
  assert.equal((await handlePlanner(req(payload), 'key', async () => badGemini, () => 0)).status, 502);

  // Valid model schedule returns 200 and preserves local safety on client
  const safeIds = payload.permittedMeals.map((m) => m.id);
  const validSchedule = {
    days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => ({
      day,
      mealIds: [safeIds[0], safeIds[1 % safeIds.length], safeIds[2 % safeIds.length], safeIds[3 % safeIds.length]],
    })),
  };
  const okGemini = Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(validSchedule) }] } }] });
  const workerRes = await handlePlanner(req(payload), 'key', async () => okGemini, () => 0);
  assert.equal(workerRes.status, 200);

  // Client falls back gracefully if quota reached (429) without breaking local generation
  const limited = await generatePersonalizedPlan(intake, [], {
    consent: true,
    online: true,
    send: async () => new Response(null, { status: 429, headers: { 'Retry-After': '30' } }),
  });
  assert.equal(limited.ai, false);
  assert.equal(limited.retryAfter, 30);
  assert.equal(limited.plan.days.length, 7);

  // Consent disabled makes zero requests
  let calls = 0;
  const localOnly = await generatePersonalizedPlan(intake, [], {
    consent: false,
    online: true,
    send: async () => { calls++; return new Response(); },
  });
  assert.equal(calls, 0);
  assert.equal(localOnly.ai, false);
});

test('planner fallback preserves the local plan and distinguishes AI failure notices', async () => {
  for (const [status, code, expected] of [
    [429, 'analysis_rate_limited', /FoodLens.*local.*request limit/i],
    [429, 'gemini_quota', /Gemini.*temporarily limiting requests/i],
    [503, 'gemini_unavailable', /Gemini personalization is temporarily unavailable/i],
  ]) {
    const result = await generatePersonalizedPlan(defaultIntake(), [], { consent: true,
      send: async () => Response.json({ code }, { status, headers: { 'Retry-After': '20' } }),
    });
    assert.equal(result.ai, false);
    assert.equal(result.plan.days.length, 7);
    assert.match(result.notice, expected);
    assert.equal(result.retryAfter, status === 429 ? 20 : undefined);
  }
});

test('planner workspace storage keys isolate workspaces and clamp malformed records', () => {
  assert.notEqual(plannerStorageKey('guest'), plannerStorageKey('acct-1'));
  assert.deepEqual(readPlannerWorkspace('{"version":1,"savedPlans":[{"invalid":true}]}').savedPlans, []);
});

test('milk allergy excludes dairy foods, custom items, and meal swap options everywhere', () => {
  const intake = sanitizeIntake({
    ...defaultIntake(),
    diet: 'vegetarian',
    allergies: ['milk'],
    availableFoods: ['rice', 'roti', 'dal', 'milk', 'curd', 'paneer', 'fruits', 'vegetables'],
    customFoods: ['Paneer bhurji', 'Masala chaas', 'Sattu sharbat'],
    mealsPerDay: 5,
  });

  assert.equal(isAvailableFoodSafe('milk', intake), false);
  assert.equal(isAvailableFoodSafe('curd', intake), false);
  assert.equal(isAvailableFoodSafe('paneer', intake), false);
  assert.equal(isAvailableFoodSafe('dal', intake), true);

  assert.equal(isTextSafeForIntake('Paneer bhurji', intake).safe, false);
  assert.equal(isTextSafeForIntake('Masala chaas', intake).safe, false);
  assert.equal(isTextSafeForIntake('Homemade desi ghee roti', intake).safe, false);
  assert.equal(isTextSafeForIntake('Sattu sharbat', intake).safe, true);

  const plan = buildWeeklyMealPlan(intake, []);
  const dairyLeak = /\b(milk|doodh|curd|dahi|yogurt|buttermilk|chaas|paneer|ghee|butter|whey|cheese|lassi|khoya|malai)\b/i;
  for (const day of plan.days) {
    for (const meal of day.meals) {
      assert.doesNotMatch(`${meal.name} ${meal.portion} ${meal.swaps.join(' ')}`, dairyLeak);
      for (const swap of replacementChoicesForSlot(intake, meal.slot, meal.mealId, [])) {
        assert.doesNotMatch(`${swap.name} ${swap.portion} ${swap.swaps.join(' ')}`, dairyLeak);
      }
    }
  }
});

test('deduplicatePackagedPool removes duplicates while preserving distinct variants', () => {
  const classicA = scanFixture('Parle Glucose Biscuit', '', 'Wheat flour, sugar');
  const classicB = scanFixture('Parle Glucose Biscuit', '', 'Wheat flour, sugar');
  const gold = scanFixture('Parle Gold Biscuit', '', 'Wheat flour, sugar');
  const deduped = deduplicatePackagedPool([classicA, classicB, gold]);
  assert.equal(deduped.length, 2);
});

test('goals, cooking facilities, and budget genuinely shape generated meal plans', () => {
  const noCookLow = buildWeeklyMealPlan(sanitizeIntake({
    ...defaultIntake(),
    age: 28,
    goal: 'weight_loss',
    cooking: 'no_cooking',
    dailyBudgetInr: 70,
    mealsPerDay: 4,
  }), []);
  const kitchenGain = buildWeeklyMealPlan(sanitizeIntake({
    ...defaultIntake(),
    age: 28,
    goal: 'weight_gain',
    cooking: 'full_kitchen',
    dailyBudgetInr: 450,
    mealsPerDay: 4,
  }), []);
  const noCookIds = new Set(noCookLow.days.flatMap((d) => d.meals.map((m) => m.mealId)));
  const kitchenIds = new Set(kitchenGain.days.flatMap((d) => d.meals.map((m) => m.mealId)));
  const overlap = [...noCookIds].filter((id) => kitchenIds.has(id));
  assert.ok(overlap.length < noCookIds.size);
  assert.notEqual(noCookLow.safety.budgetNotice, kitchenGain.safety.budgetNotice);
});

test('localization and A4 PDF builder preserve safety and produce valid multi-page %PDF-1.4 bytes', () => {
  const plan = buildWeeklyMealPlan(sanitizeIntake({
    ...defaultIntake(),
    goal: 'balanced',
    duration: '1_month',
    health: ['diabetes'],
  }), []);
  const sampleMeal = plan.days[0].meals[0];
  for (const lang of ['hi', 'gu']) {
    const localized = localizePlannedMeal(sampleMeal, lang);
    assert.equal(localized.mealId, sampleMeal.mealId);
    assert.notEqual(localized.name, sampleMeal.name);
    const safety = localizeSafetyCopy(plan, lang);
    assert.ok(safety.medicalDisclaimer.length > 0);
    assert.ok(safety.allergenNotice.length > 0);
    assert.ok(safety.budgetNotice.length > 0);
  }

  const fakeJpeg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0xFF, 0xD9]);
  const pdf = buildPdfFromJpegPages([
    { bytes: fakeJpeg, width: 1240, height: 1754 },
    { bytes: fakeJpeg, width: 1240, height: 1754 },
  ]);
  const text = new TextDecoder('latin1').decode(pdf);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.includes('/Count 2'));
  assert.ok(text.includes('/MediaBox [0 0 595.28 841.89]'));
  assert.ok(text.includes('xref'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
});
