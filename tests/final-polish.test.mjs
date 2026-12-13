import assert from 'node:assert/strict';
import { test } from 'node:test';
import { confirmSamePackage, isAnalysis, normalizeAnalysis } from '../shared/packaged-food.ts';
import { foodLensMatch } from '../src/features/profiles/match-score.ts';
import { matchProfileAllergens } from '../src/features/profiles/allergen-match.ts';
import { defaultIntake } from '../shared/planner.ts';
import {
  buildWeeklyMealPlan,
  evaluatePlannerSafety,
  isTextSafeForIntake,
  replacementChoicesForSlot,
} from '../shared/planner-engine.ts';
import { localizePlannedMeal, localizeSafetyCopy } from '../shared/planner-i18n.ts';
import { buildPdfFromJpegPages } from '../src/features/coach/planner-pdf.ts';

const obs = (field, value, evidence = value, unit = '', basis = '') => ({ field, value, evidence, unit, basis });
const photo = (n, observations = [], extra = {}) => ({
  photo: n, quality: 'readable', match: 'same_product', identityEvidence: '',
  identityLinks: [], multipleProducts: false,
  nutritionTables: [], nutrientStatements: [], ingredientsEvidence: '',
  observations, ...extra,
});
const report = (photos, relationship = 'same_product') => ({ photos, relationship });
const nutritionTable = (photoNumber) => ({
  nutritionTables: [{
    headings: ['Nutrients', 'Per 100 GMS'],
    rows: [
      { label: 'Energy (kcal)', unit: '', cells: ['400'] },
      { label: 'Protein (g)', unit: '', cells: ['15'] },
      { label: 'Added Sugars (g)', unit: '', cells: ['3'] },
      { label: 'Total Fat (g)', unit: '', cells: ['8'] },
      { label: 'Saturated Fat (g)', unit: '', cells: ['2'] },
      { label: 'Dietary Fibre (g)', unit: '', cells: ['4'] },
      { label: 'Sodium (mg)', unit: '', cells: ['100'] },
    ],
  }],
  match: 'same_product',
  photo: photoNumber,
});

test('three complementary photos of one product merge into a single unified analysis', () => {
  const brand = 'Example';
  const name = 'Example Women Plus';
  const front = photo(1, [
    obs('brand', brand),
    obs('product_name', name),
    obs('variant', "Women's", "Variant: Women's"),
    obs('barcode', '4006381333931', 'Barcode: 4006381333931'),
    obs('marketing_claims', 'Nutrition for strong bones'),
  ], { identityLinks: [{ photo: 2, evidence: 'Shared brand panel design visible in both photos' }] });
  const ingredients = photo(2, [
    obs('brand', brand),
    obs('product_name', name),
    obs('variant', "Women's", "Variant: Women's"),
  ], { ingredientsEvidence: 'Ingredients: Milk solids, Skimmed milk powder, Sugar, Calcium carbonate.' });
  // Nutrition close-up: cropped product name only ("Women Plus"), no barcode or link.
  const nutrition = photo(3, [obs('brand', brand), obs('product_name', 'Women Plus')], nutritionTable(3));

  const result = normalizeAnalysis(report([front, ingredients, nutrition]), 3);
  assert.equal(result.status, 'success');
  assert.equal(isAnalysis(result), true);
  assert.equal(result.photoSources?.length, 3);
  // One product identity family: the full name and its cropped short form, nothing else.
  const names = [...new Set(result.readings.filter((r) => r.field === 'product_name').map((r) => r.value))];
  assert.ok(names.length >= 1 && names.every((value) => name.toLowerCase().includes(value.toLowerCase())));
  // Complementary evidence from every photo is present exactly once in the unified record.
  assert.ok(result.readings.some((r) => r.field === 'ingredients' && r.photo === 2));
  assert.ok(result.readings.some((r) => r.field === 'marketing_claims' && r.photo === 1));
  assert.ok(result.nutrients.some((n) => n.id === 'protein' && n.value === 15 && n.photo === 3));
  // Downstream: allergy detection and Match Score use the merged record.
  const milk = matchProfileAllergens(['milk'], result.readings);
  assert.equal(milk.ingredients.length, 1);
  const score = foodLensMatch(result, ['lower_sugar']);
  assert.equal(score.status, 'scored');
});

test('a photo with no identifiers stays uncertain until confirmed, then merges into one analysis', () => {
  const front = photo(1, [
    obs('brand', 'Example'),
    obs('product_name', 'Example Women Plus'),
  ], { ingredientsEvidence: 'Ingredients: Milk solids, Wheat flour.' });
  const nutritionOnly = photo(2, [], { ...nutritionTable(2), match: 'uncertain' });

  const result = normalizeAnalysis(report([front, nutritionOnly]), 2);
  assert.equal(result.status, 'uncertain');
  assert.equal(result.sources.length, 2);

  const merged = confirmSamePackage(result.sources, result.issues);
  assert.equal(merged.status, 'success');
  assert.equal(merged.userConfirmed, true);
  assert.equal(isAnalysis(merged), true);
  assert.deepEqual(merged.photoSources?.map(({ photo: p }) => p), [1, 2]);
  // The merged record is complete where neither photo alone was sufficient.
  assert.ok(merged.nutrients.some((n) => n.id === 'added_sugars' && n.photo === 2));
  assert.equal(foodLensMatch(merged, ['lower_sugar']).status, 'scored');
  assert.equal(matchProfileAllergens(['milk'], merged.readings).ingredients.length, 1);
});

test('a shared brand alone never auto-merges, but confirmation still unifies the readings', () => {
  const front = photo(1, [
    obs('brand', 'Example'),
    obs('product_name', 'Example Women Plus'),
    obs('variant', "Women's", "Variant: Women's"),
  ]);
  // Nutrition close-up showing only the brand logo: insufficient identity evidence.
  const brandOnly = photo(2, [obs('brand', 'Example')], { ...nutritionTable(2), match: 'uncertain' });

  const result = normalizeAnalysis(report([front, brandOnly]), 2);
  assert.equal(result.status, 'uncertain');
  const merged = confirmSamePackage(result.sources, result.issues);
  assert.equal(merged.status, 'success');
  assert.ok(merged.nutrients.some((n) => n.id === 'protein' && n.photo === 2));
});

test('different products from the same brand are not auto-merged', () => {
  const front = photo(1, [
    obs('brand', 'Example'),
    obs('product_name', 'Example Women Plus'),
    obs('variant', "Women's", "Variant: Women's"),
  ]);
  const other = photo(2, [
    obs('brand', 'Example'),
    obs('product_name', 'Example Lite Shake'),
    obs('variant', 'Lite', 'Variant: Lite'),
  ]);
  const result = normalizeAnalysis(report([front, other]), 2);
  assert.notEqual(result.status, 'success');

  // Differing package sizes for the same named product also stay unmerged automatically.
  const sized = (n, weight) => photo(n, [
    obs('brand', 'Example'),
    obs('product_name', 'Example Women Plus'),
    obs('package_weight', weight, `Net Weight ${weight} g`, 'g'),
  ]);
  assert.equal(normalizeAnalysis(report([sized(1, '500'), sized(2, '750')]), 2).status, 'uncertain');
});

test('genuinely conflicting identities are never silently merged', () => {
  const barcode = (n, digits) => photo(n, [obs('barcode', digits, `Barcode: ${digits}`)]);
  const first = barcode(1, '4006381333931');
  assert.equal(normalizeAnalysis(report([first, barcode(2, '5901234123457')]), 2).status, 'different_products');

  const pack = (n, variant) => photo(n, [
    obs('brand', 'Example'),
    obs('product_name', 'Example Plus'),
    obs('variant', variant, `Variant: ${variant}`),
  ]);
  assert.equal(normalizeAnalysis(report([pack(1, "Women's"), pack(2, "Mother's")]), 2).status, 'different_products');
});

test('user-confirmed merge preserves conflicting nutrient readings instead of picking one', () => {
  const energy = (value) => ({ name: 'Energy', amount: value, unit: 'kcal', basis: 'Per 100 g', evidence: `Energy ${value} kcal per 100 g` });
  const p1 = photo(1, [obs('product_name', 'Example Cereal')], { nutrientStatements: [energy('370')] });
  const p2 = photo(2, [], { nutrientStatements: [energy('300')], match: 'uncertain' });

  const result = normalizeAnalysis(report([p1, p2], 'uncertain'), 2);
  assert.equal(result.status, 'uncertain');
  const merged = confirmSamePackage(result.sources, result.issues);
  assert.equal(merged.status, 'success');
  assert.equal(merged.nutrientConflicts.length, 1);
  assert.deepEqual(merged.nutrientConflicts[0].sources.map(({ photo: p, value }) => [p, value]), [[1, 370], [2, 300]]);
  assert.equal(merged.nutrients.some((n) => n.id === 'energy' && n.basis.toLowerCase().includes('100')), false);
});

test('coach replacements never offer foods matching the intake allergies', () => {
  const intake = { ...defaultIntake(), diet: 'vegetarian', allergies: ['milk'] };
  const choices = replacementChoicesForSlot(intake, 'lunch', '__current__', []);
  assert.ok(choices.length > 0);
  for (const choice of choices) {
    const check = isTextSafeForIntake(`${choice.name} ${choice.portion} ${choice.swaps.join(' ')}`, intake);
    assert.equal(check.safe, true, `${choice.name} should be safe for a milk-allergic vegetarian`);
  }
});

test('planned meals localize into Hindi and Gujarati', () => {
  const plan = buildWeeklyMealPlan(defaultIntake(), []);
  const meal = plan.days[0].meals[0];
  assert.ok(meal);
  const hi = localizePlannedMeal(meal, 'hi');
  const gu = localizePlannedMeal(meal, 'gu');
  assert.match(hi.name, /[ऀ-ॿ]/);
  assert.match(gu.name, /[઀-૿]/);
  assert.notEqual(hi.name, meal.name);
  assert.notEqual(gu.name, meal.name);
});

test('meal plan PDF builder emits a real multi-page PDF document', () => {
  const page = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), width: 100, height: 140 };
  const pdf = buildPdfFromJpegPages([page, page]);
  const head = new TextDecoder('latin1').decode(pdf.subarray(0, 8));
  assert.ok(head.startsWith('%PDF-1.4'));
  assert.ok(pdf.length > 500);
});

test('missing age cannot bypass the under-18 weight-goal safeguard', () => {
  const unknownAge = evaluatePlannerSafety({ ...defaultIntake(), goal: 'weight_loss' }, []);
  assert.equal(unknownAge.effectiveGoal, 'balanced_nutrition');
  assert.equal(unknownAge.ageUnknown, true);
  assert.match(unknownAge.medicalDisclaimer, /age was not entered/i);

  const minor = evaluatePlannerSafety({ ...defaultIntake(), age: 15, goal: 'weight_gain' }, []);
  assert.equal(minor.effectiveGoal, 'balanced_nutrition');
  assert.equal(minor.minorAdjusted, true);
  assert.notEqual(minor.ageUnknown, true);

  const adult = evaluatePlannerSafety({ ...defaultIntake(), age: 30, goal: 'weight_loss' }, []);
  assert.equal(adult.effectiveGoal, 'weight_loss');
  assert.equal(adult.minorAdjusted, false);

  // The unknown-age notice localizes with the rest of the safety copy.
  const plan = buildWeeklyMealPlan({ ...defaultIntake(), goal: 'weight_loss' }, []);
  assert.equal(plan.safety.ageUnknown, true);
  assert.match(localizeSafetyCopy(plan, 'hi').medicalDisclaimer, /आयु दर्ज नहीं/);
  assert.match(localizeSafetyCopy(plan, 'gu').medicalDisclaimer, /ઉંમર નાખી નથી/);
});
