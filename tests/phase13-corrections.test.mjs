import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeAnalysis } from '../shared/packaged-food.ts';
import { comparableBasis } from '../shared/nutrition-basis.ts';
import { buildSummary } from '../shared/product-summary.ts';
import { ingredientInsights } from '../shared/ingredient-intelligence.ts';
import { classifyWarning, partitionWarnings, hasBlockingManufacturerWarning } from '../shared/warnings.ts';
import { coachPlan } from '../shared/coach.ts';
import { allAllergies, matchAllLabelAllergens, matchProfileAllergens } from '../src/features/profiles/allergen-match.ts';
import { foodLensMatch } from '../src/features/profiles/match-score.ts';
import { compareMatches, comparisonInsights, comparisonRows } from '../src/features/comparison/compare.ts';
import { rankAlternatives, inferredCategory } from '../src/features/alternatives/rank.ts';
import { assessClaims } from '../src/features/claims/verify.ts';
import { answerWithEvidence } from '../src/features/coach/evidence.ts';
import { coachTurn } from '../src/features/coach/orchestration.ts';
import { calculatePortion } from '../src/features/nutrition/portion.ts';

const read = (field, value, unit = '', evidence = value) => ({ field, value, unit, basis: '', evidence });

test('wheat biscuit table preserves macronutrients alongside Vitamin C and handles Per 100 GMS & Vitamin B12', () => {
  const analysis = normalizeAnalysis({
    relationship: 'same_product',
    photos: [{
      photo: 1,
      quality: 'readable',
      match: 'same_product',
      identityEvidence: '',
      observations: [
        read('product_name', 'Digestive Wheat Biscuit'),
        read('product_category', 'Biscuits'),
        read('mfg_date', '10/2026', '', 'MFG 10/2026'),
      ],
      ingredientsEvidence: 'Ingredients: Wheat flour, Edible oil, Sugar, Milk solids.',
      nutritionTables: [{
        headings: ['Nutrients', 'Per 100 GMS', '% RDA*'],
        rows: [
          { label: 'Energy (kcal/kJ)', unit: '', cells: ['465 kcal / 1945 kJ'] }, // omitted trailing % RDA cell!
          { label: 'Protein (g)', unit: '', cells: ['7.5'] },
          { label: 'Carbohydrates (g)', unit: '', cells: ['68.0'] },
          { label: 'of which Total Sugars (g)', unit: '', cells: ['18.0', ''] },
          { label: 'Added Sugars (g)', unit: '', cells: ['16.0', '32%'] },
          { label: 'Total Fat (g)', unit: '', cells: ['18.0', '27%'] },
          { label: 'Dietary Fibre (g)', unit: '', cells: ['4.5', '15%'] },
          { label: 'Sodium (mg)', unit: '', cells: ['310', '16%'] },
          { label: 'Vitamin C (mg)', unit: '', cells: ['12', '15%'] },
          { label: 'Vitamin B12 (mcg)', unit: '', cells: ['0.8', '36%'] },
        ],
      }],
    }],
  }, 1);

  assert.equal(analysis.status, 'success');
  assert.ok(analysis.nutrients.some((n) => n.id === 'energy' && n.value === 465 && n.unit === 'kcal'));
  assert.ok(analysis.nutrients.some((n) => n.id === 'protein' && n.value === 7.5 && n.unit === 'g'));
  assert.ok(analysis.nutrients.some((n) => n.id === 'carbohydrates' && n.value === 68 && n.unit === 'g'));
  assert.ok(analysis.nutrients.some((n) => n.id === 'added_sugars' && n.value === 16 && n.unit === 'g'));
  assert.ok(analysis.nutrients.some((n) => n.id === 'vitamin_c' && n.value === 12 && n.unit === 'mg'));
  assert.ok(analysis.nutrients.some((n) => n.id === 'vitamin_b12' && n.value === 0.8 && n.unit === 'mcg'));
  assert.ok(analysis.readings.some((r) => r.field === 'product_category' && r.value === 'Biscuits'));
  assert.ok(analysis.readings.some((r) => r.field === 'mfg_date' && r.value === '10/2026'));

  // Score succeeds without serving_size and does not get penalized by micronutrient %RDA headings.
  const score = foodLensMatch(analysis, ['lower_sugar']);
  assert.equal(score.status, 'scored');
  assert.ok(score.score < 80);
});

test('comparableBasis normalizes multilingual and portion headings and distinguishes zero vs missing', () => {
  assert.equal(comparableBasis('Per 100 GMS'), 'hundred_g');
  assert.equal(comparableBasis('Per 100 gm (Approx.)'), 'hundred_g');
  assert.equal(comparableBasis('g/100g'), 'hundred_g');
  assert.equal(comparableBasis('Per portion'), 'serving');
  assert.equal(comparableBasis('प्रति 100 ग्राम'), 'hundred_g');
  assert.equal(comparableBasis('પ્રતિ ૧૦૦ ગ્રામ'), 'hundred_g');

  const rows = normalizeAnalysis({
    relationship: 'same_product',
    photos: [{
      photo: 1, quality: 'readable', match: 'same_product', identityEvidence: '',
      observations: [read('product_name', 'Zero vs Missing Check')],
      nutritionTables: [{
        headings: ['Nutrient', 'Per 100 gm'],
        rows: [
          { label: 'Added Sugars (g)', unit: '', cells: ['0'] },
          { label: 'Sodium (mg)', unit: '', cells: ['-'] },
        ],
      }],
    }],
  }, 1).nutrients;
  const zeroSugar = rows.find((r) => r.id === 'added_sugars');
  assert.equal(zeroSugar?.value, 0);
  assert.equal(rows.some((r) => r.id === 'sodium'), false);
});

test('grouped cereal extraction, ordinary ingredients, and reviewed INS 950 evidence', () => {
  const insights = ingredientInsights([
    read('ingredients', 'Wheat flour, Edible oil, Water, Cereal Extract (46%) [Barley, Wheat, Malted Barley, Wheat Malt], INS 950'),
  ]);
  const names = insights.map((entry) => entry.info?.name ?? entry.printed);
  assert.ok(names.some((name) => /wheat flour/i.test(name)));
  assert.ok(names.some((name) => /edible oil|vegetable oil/i.test(name)));
  assert.ok(names.some((name) => /cereal extract/i.test(name)));
  assert.ok(names.some((name) => /^barley$/i.test(name)));
  assert.ok(names.some((name) => /malted barley/i.test(name)));
  assert.ok(names.some((name) => /wheat malt/i.test(name)));

  const ins950 = insights.find((entry) => /acesulfame/i.test(entry.info?.name ?? ''));
  assert.ok(ins950);
  assert.ok(ins950.info.references.some((ref) => /efsa|fda|doi\.org/i.test(ref.url)));

  const edibleOil = insights.find((entry) => /edible oil/i.test(entry.printed));
  assert.ok(edibleOil?.info);
  assert.match(edibleOil.info.consideration, /specific/i);
});

test('ingredient-matched wheat & milk allergens are reported without declared_allergens box across EN/HI/GU and 14 categories', () => {
  assert.equal(allAllergies.length, 14);
  const readings = [read('ingredients', 'Whole wheat flour, Milk solids')];
  const allMatched = matchAllLabelAllergens(readings);
  assert.ok(allMatched.ingredients.some((hit) => hit.allergy === 'wheat'));
  assert.ok(allMatched.ingredients.some((hit) => hit.allergy === 'milk'));

  const hiMilk = matchProfileAllergens(['milk'], [read('ingredients', 'गेहूँ का आटा, दूध पाउडर')]);
  assert.equal(hiMilk.ingredients.length, 1);
  const guWheat = matchProfileAllergens(['wheat'], [read('ingredients', 'ઘઉંનો લોટ, ખાંડ')]);
  assert.equal(guWheat.ingredients.length, 1);
});

test('commercial export warning is non-blocking while Women Plus consumption warning stays blocking', () => {
  const parleWarning = read('warnings', 'WARNING: COMMERCIAL EXPORT OF THIS PACK IS STRICTLY PROHIBITED AND LIABLE FOR PROSECUTION.');
  const classifiedParle = classifyWarning(parleWarning);
  assert.equal(classifiedParle.category, 'commercial_export');
  assert.equal(classifiedParle.blocksOptimization, false);

  const womensPlusWarning = read('warnings', 'Not recommended for children. Consult a doctor if pregnant or lactating.');
  const classifiedWp = classifyWarning(womensPlusWarning);
  assert.equal(classifiedWp.blocksOptimization, true);
  assert.equal(hasBlockingManufacturerWarning([parleWarning], []), false);
  assert.equal(hasBlockingManufacturerWarning([womensPlusWarning], []), true);

  assert.equal(partitionWarnings([parleWarning]).commercial.length, 1);
});

test('promotional slogans separate from measurable claims and multi-nutrient RDA claims check Vit K2 separately', () => {
  const analysis = normalizeAnalysis({
    relationship: 'same_product',
    photos: [{
      photo: 1, quality: 'readable', match: 'same_product', identityEvidence: '',
      observations: [
        read('product_name', 'Horlicks Women Plus'),
        read('serving_size', '30', 'g', 'Serving size 30 g'),
        read('marketing_claims', 'Baked With Love'),
        read('marketing_claims', 'Hand Made'),
        read('marketing_claims', 'Nutrition for strong bones'),
        read('marketing_claims', 'Clinically proven to help improve bone strength in 6 months'),
        read('marketing_claims', '100% RDA of calcium, vitamin D and K2'),
      ],
      nutrientStatements: [
        { name: 'Calcium', amount: '500', unit: 'mg', basis: 'Per serving', evidence: 'Calcium 500 mg Per serving' },
        { name: 'Vitamin D', amount: '300', unit: 'IU', basis: 'Per serving', evidence: 'Vitamin D 300 IU Per serving' },
        { name: 'Vitamin K', amount: '55', unit: 'mcg', basis: 'Per serving', evidence: 'Vitamin K 55 mcg Per serving' },
      ],
    }],
  }, 1);

  const claims = assessClaims(analysis);
  const slogans = claims.filter((c) => c.claim.category === 'promotional');
  assert.equal(slogans.length, 2);
  assert.ok(slogans.every((s) => s.status === 'no-rule'));

  const boneClaim = claims.find((c) => /strong bones/i.test(c.claim.wording));
  assert.equal(boneClaim?.claim.category, 'health');

  const clinicalClaim = claims.find((c) => /clinically proven/i.test(c.claim.wording));
  assert.equal(clinicalClaim?.claim.category, 'clinical');
  assert.match(clinicalClaim?.verdict ?? '', /clinical/i);

  const rdaClaim = claims.find((c) => /100% RDA/i.test(c.claim.wording));
  assert.equal(rdaClaim?.claim.category, 'rda');
  // Generic Vitamin K must not silently verify Vitamin K2 requirement without K2 evidence
  assert.equal(rdaClaim?.status, 'insufficient');
});

test('comparison insights compare compatible rows and handle mixed/incomplete scans without fabricating data', () => {
  const scanA = normalizeAnalysis({
    relationship: 'same_product',
    photos: [{
      photo: 1, quality: 'readable', match: 'same_product', identityEvidence: '',
      observations: [read('product_name', 'Alpha Oat Bar'), read('package_weight', '100', 'g', '100 g')],
      nutrientStatements: [
        { name: 'Protein', amount: '15', unit: 'g', basis: 'Per 100 g', evidence: 'Protein 15 g Per 100 g' },
        { name: 'Added sugars', amount: '2', unit: 'g', basis: 'Per 100 g', evidence: 'Added sugars 2 g Per 100 g' },
      ],
    }],
  }, 1);
  const scanB = normalizeAnalysis({
    relationship: 'same_product',
    photos: [{
      photo: 1, quality: 'readable', match: 'same_product', identityEvidence: '',
      observations: [read('product_name', 'Incomplete Choco Biscuit')],
      nutrientStatements: [{ name: 'Added sugars', amount: '25', unit: 'g', basis: 'Per 100 g', evidence: 'Added sugars 25 g Per 100 g' }],
    }],
  }, 1);
  const pA = { id: 'a', photoCount: 1, result: scanA };
  const pB = { id: 'b', photoCount: 1, result: scanB };
  const rows = comparisonRows([pA, pB], 'hundred_g');
  assert.equal(rows.find((r) => r.id === 'protein')?.cells[1], undefined);
  const insights = comparisonInsights([pA, pB], 'hundred_g');
  assert.ok(insights.some((line) => /Lower added sugar: Alpha Oat Bar/i.test(line)));
  assert.equal(compareMatches([pA, pB], 'hundred_g').preferred, undefined);
});

test('coach calculates portions and handles cross-category sugar comparisons', async () => {
  assert.equal(coachPlan('Is this product a good choice for me?').tool, 'match');

  const scan = normalizeAnalysis({
    relationship: 'same_product',
    photos: [{
      photo: 1, quality: 'readable', match: 'same_product', identityEvidence: '',
      observations: [read('product_name', 'Protein Bite'), read('package_weight', '100', 'g', '100 g')],
      ingredientsEvidence: 'Ingredients: Milk solids, Wheat flour, Colour (INS 102)',
      nutrientStatements: [
        { name: 'Protein', amount: '20', unit: 'g', basis: 'Per 100 g', evidence: 'Protein: 20 g per 100 g' },
        { name: 'Added sugars', amount: '12', unit: 'g', basis: 'Per 100 g', evidence: 'Added sugars: 12 g per 100 g' },
      ],
    }],
  }, 1);
  const p1 = { id: 'p1', photoCount: 1, result: scan };
  const p2 = {
    id: 'p2', photoCount: 1,
    result: normalizeAnalysis({
      relationship: 'same_product',
      photos: [{
        photo: 1, quality: 'readable', match: 'same_product', identityEvidence: '',
        observations: [read('product_name', 'Fruit Drink')],
        nutrientStatements: [{ name: 'Added sugars', amount: '4', unit: 'g', basis: 'Per 100 g', evidence: 'Added sugars: 4 g per 100 g' }],
      }],
    }, 1),
  };

  const portionAnswer = answerWithEvidence('product', 'How much protein is in 30 g?', { product: p1 });
  assert.match(portionAnswer.answer, /6 g/);

  const cmpAnswer = answerWithEvidence('comparison', 'Which compared product contains less sugar?', { comparison: [p1, p2] });
  assert.match(cmpAnswer.facts.join(' '), /Fruit Drink lists the lowest added sugars amount/i);

  const follow = await coachTurn('Is this ingredient something I should limit?', { product: p1 }, { previous: { question: 'What is INS 102?', tool: 'ingredient' } });
  assert.match(follow.result.answer, /tartrazine/i);

  // Portion math & summary verification
  const calc = calculatePortion(p1, { unit: 'g', quantity: 50 });
  assert.equal(calc.nutrients.find((n) => n.id === 'protein')?.amount, 10);

  const sum = buildSummary(scan, ['lower_sugar']);
  assert.ok(sum.overview.length > 0);
  assert.equal(inferredCategory(normalizeAnalysis({ relationship: 'same_product', photos: [{ photo: 1, quality: 'readable', match: 'same_product', identityEvidence: '', observations: [read('product_name', 'Choco Biscuit'), read('product_category', 'Biscuits')] }] }, 1)), 'en:biscuits');
});
