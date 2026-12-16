import { deduplicateReadings, nutrientView, servingBasis, unitScale } from './result-view.ts';
import type { DisplayNutrient, LabelResult } from './result-view.ts';
import { ingredientInsights } from './ingredient-intelligence.ts';
import { nutrientKnowledge } from './nutrient-knowledge.ts';
import { partitionWarnings } from './warnings.ts';

type SummaryPoint = { id: string; kind: 'positive' | 'consider'; text: string; photos: (number | undefined)[] };
type Basis = 'serving' | 'hundred_g' | 'hundred_ml';
const positives = [
  ['calcium', 1300, 'mg', 'micronutrients'], ['vitamin_d', 20, 'mcg', 'micronutrients'],
  ['vitamin_k', 120, 'mcg', 'micronutrients'], ['iron', 18, 'mg', 'micronutrients'],
  ['magnesium', 420, 'mg', 'micronutrients'], ['potassium', 4700, 'mg', 'micronutrients'],
  ['fibre', 28, 'g', 'higher_fibre'], ['protein', 50, 'g', 'high_protein'],
] as const;
const limits = [
  ['added_sugars', 'added sugar', 10, 'g', 'lower_sugar', 'It can take up a substantial share of a day’s added sugar.'],
  ['sugars', 'total sugar', 25, 'g', 'lower_sugar', 'Check added sugar separately if the pack lists it.'],
  ['saturated_fat', 'saturated fat', 4, 'g', '', 'Portion size matters if you’re limiting saturated fat.'],
  ['sodium', 'sodium', 460, 'mg', 'lower_sodium', 'A larger portion can make it harder to keep sodium intake down.'],
] as const;
const quantity = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });
const prepared = /\b(?:prepared|reconstitut\w*|as consumed|with (?:milk|water|yogurt|curd)|dilut\w*)\b/i;
const confectionery = /\b(?:confectionery|cand(?:y|ies)|toffees?|fudge|caramels?|sugar.coated chocolates?|milk chocolate|dark chocolate|white chocolate|chocolate (?:bars?|pieces|buttons|drops|sweets)|chocolate(?!\s+(?:powder|protein|drink|mix|milk|biscuit|cookie|wafer|cereal|oats|flavour|flavor)))\b/i;

function nutrientId(id: string | null) {
  return id?.replace(/^(vitamin_d)[23]$|^(vitamin_k)[12]$/, '$1$2');
}

function amountIn(entry: DisplayNutrient, unit: string) {
  const from = unitScale(entry.unit ?? '');
  const to = unitScale(unit);
  return entry.value !== null && from.dimension === 'mass' && to.dimension === 'mass' ? entry.value * from.scale / to.scale : undefined;
}

export function buildSummary(result: LabelResult, goals: readonly string[] = []) {
  const facts = deduplicateReadings(result.readings);
  const names = facts.filter(({ field }) => field === 'product_name');
  const name = names.length === 1 && !result.conflicts.some(({ field }) => field === 'product_name') ? names[0]?.value : undefined;
  const brand = facts.find(({ field }) => field === 'brand')?.value;
  const category = facts.find(({ field }) => field === 'product_category')?.value;
  const safety = facts.filter(({ field }) => ['declared_allergens', 'precautionary_allergens', 'warnings', 'expiry_date', 'mfg_date'].includes(field));
  const warningGroups = partitionWarnings(safety);
  const declared = safety.filter(({ field }) => field === 'declared_allergens');
  const traces = safety.filter(({ field }) => field === 'precautionary_allergens');
  const serving = servingBasis(result.readings, result.conflicts);
  const printed = nutrientView(result.nutrients, 'printed');
  const byBasis = new Map<Basis, DisplayNutrient[]>([['serving', nutrientView(result.nutrients, 'serving', serving)],
    ['hundred_g', nutrientView(result.nutrients, 'hundred_g', serving)], ['hundred_ml', nutrientView(result.nutrients, 'hundred_ml', serving)]]);
  function reading(id: string, unit: string, basis: Basis) {
    if (result.nutrientConflicts.some(({ sources }) => sources.some((source) => nutrientId(source.id) === id))) return;
    const candidates = (byBasis.get(basis) ?? []).filter((entry) => nutrientId(entry.id) === id);
    const entry = candidates[0];
    if (!entry?.operator) return;
    const operator = entry.operator;
    const value = amountIn(entry, unit);
    if (value === undefined || !candidates.every((other) => other.operator === entry.operator && amountIn(other, unit) === value)) return;
    return { entry, value, basis, lower: ['=', '>', '≥'].includes(operator), upper: ['=', '<', '≤'].includes(operator) };
  }
  const sweet = confectionery.test(name ?? '') || facts.some(({ field, value }) =>
    (field === 'variant' || field === 'product_category') && confectionery.test(value));
  const priorities = [
    ...positives.filter((rule) => goals.includes(rule[3]) || (rule[0] === 'protein' && goals.includes('fitness'))),
    ...positives.filter((rule) => !goals.includes(rule[3]) && !(rule[0] === 'protein' && goals.includes('fitness'))),
  ];
  const benefits = priorities.flatMap(([id, reference, unit, goal]) => {
    const portion = reading(id, unit, 'serving');
    const density = reading(id, unit, 'hundred_g') ?? reading(id, unit, 'hundred_ml');
    const assess = portion ?? density;
    if (!assess?.lower || assess.value < reference * 0.1) return [];
    if (id === 'protein' && (sweet || (density && (!density.lower || density.value < 10)))) return [];
    const info = nutrientKnowledge(assess.entry.id);
    return info ? [{ ...assess, info, goal, id, unit }] : [];
  });
  const addedSugarConcern = [...byBasis.keys()].some((basis) => {
    const sugar = reading('added_sugars', 'g', basis);
    return sugar?.lower && sugar.value >= 10;
  });
  const concerns = limits.flatMap(([id, title, min, unit, goal, explanation]) => {
    if (id === 'sugars' && addedSugarConcern) return [];
    const portions = (['serving', 'hundred_g', 'hundred_ml'] as const)
      .map((basis) => reading(id, unit, basis))
      .filter((item) => item?.lower && item.value >= min);
    const assess = portions[0];
    return assess ? [{ ...assess, id, title, goal, unit, explanation }] : [];
  }).sort((a, b) => Number(goals.includes(b.goal)) - Number(goals.includes(a.goal)));
  const photos = (entry: DisplayNutrient) => [...new Set(entry.sources.map(({ photo }) => photo))];
  const textBasis = { serving: 'per serving', hundred_g: 'per 100 g', hundred_ml: 'per 100 mL' };
  const choices = [
    ...benefits.slice(0, 7).map(({ entry, info, basis, id, value, unit }) => ({
      entry, kind: 'positive' as const, text: `${id === 'vitamin_k' && entry.id === 'vitamin_k2' ? 'Vitamin K2 is a form of vitamin K. ' : ''}${info.role} ${entry.operator === '=' ? '' : 'At least '}${quantity.format(value)} ${unit} ${textBasis[basis]} on this label.`,
    })),
    ...concerns.map(({ entry, title, basis, value, unit, explanation }) => ({
      entry, kind: 'consider' as const, text: `${entry.operator === '=' ? '' : 'At least '}${quantity.format(value)} ${unit} of ${title} ${textBasis[basis]}. ${explanation}`,
    })),
  ];
  const points: SummaryPoint[] = choices.map(({ entry, kind, text }, index) => ({
    id: `amount-${index}`, kind, text, photos: photos(entry),
  }));
  const ingredient = ingredientInsights(result.readings).filter(({ info }) => info?.highlight && !(addedSugarConcern && info.category === 'Added sugars'))
    .sort((a, b) => Number(b.info?.concern === 'Possible sensitivity concern') - Number(a.info?.concern === 'Possible sensitivity concern')
      || Number(b.info?.concern === 'Limit intake') - Number(a.info?.concern === 'Limit intake'))[0];
  const ingredientConcern = ingredient?.info?.highlight ? { id: 'ingredient-highlight', text: ingredient.info.highlight,
    photos: [...new Set(ingredient.sources.map(({ photo }) => photo))] } : undefined;
  const positiveGoal = benefits.some(({ goal, id }) => goals.includes(goal) || (id === 'protein' && goals.includes('fitness')))
    || (goals.includes('lower_sugar') && !concerns.some(({ goal }) => goal === 'lower_sugar') && [...byBasis.keys()].some((basis) => {
      const sugar = reading('added_sugars', 'g', basis);
      return sugar?.upper && sugar.value <= 2.5;
    }));
  const protein = reading('protein', 'g', 'serving') ?? reading('protein', 'g', 'hundred_g') ?? reading('protein', 'g', 'hundred_ml');
  const smallProtein = (goals.includes('high_protein') || goals.includes('fitness')) && protein?.upper && protein.value < 5;
  const limitation = concerns.find(({ goal }) => goals.includes(goal));
  const sugarHeavy = concerns.some(({ id, value, basis }) => (id === 'added_sugars' || id === 'sugars') &&
    (basis === 'serving' || value >= (id === 'added_sugars' ? 25 : 35)));
  const disputed = new Set(result.nutrientConflicts.flatMap(({ sources }) => sources.map(({ id }) => nutrientId(id))));
  const comparable = [...byBasis.values()].some((entries) => new Set(entries.flatMap(({ id, value, operator }) => {
    const key = id === 'sugars' || id === 'added_sugars' ? 'sugar' : nutrientId(id);
    return key && !disputed.has(nutrientId(id)) && value !== null && operator === '=' ? [key] : [];
  })).size >= 3);
  const hasIngredients = facts.some(({ field }) => field === 'ingredients');
  const missingInfo = [
    ...(!name ? ['product name'] : []),
    ...(!result.nutrients.some(({ value }) => value !== null) ? ['nutrition facts'] : []),
    ...(!hasIngredients ? ['ingredients list'] : []),
  ];
  const verdict = sugarHeavy ? 'Best enjoyed occasionally'
    : limitation || smallProtein ? 'Consider alternatives for your goals'
      : positiveGoal && comparable ? 'Better aligned with your goals'
        : comparable ? 'Reasonable option in suitable portions' : 'Insufficient information for a reliable assessment';
  const strong = benefits.slice(0, 2).map(({ info }) => info.name.toLowerCase().replace(/^vitamin (\w)/, (_, c: string) => `vitamin ${c.toUpperCase()}`));
  const overview = sugarHeavy ? (sweet ? 'This confectionery is concentrated in sugar.' : 'The readable label shows a substantial amount of sugar.')
    : strong.length ? `The label shows meaningful amounts of ${strong.join(' and ')} for the amounts shown.`
      : printed.some(({ basis }) => prepared.test(basis)) && ![...byBasis.values()].some((items) => items.length)
        ? 'The readable amounts are for the prepared product. Check what the instructions ask you to add.'
        : verdict.startsWith('Insufficient') && hasIngredients
          ? 'Nutrition readings are limited, so this summary reflects the readable ingredients and available label facts.'
          : 'The readable label helps you compare amounts for the portion you normally eat.';
  const preparation = facts.some(({ field }) => field === 'preparation_instructions');
  const guidance = limitation ? `If you’re limiting ${limitation.title}, compare it with alternatives on the same basis.`
    : smallProtein ? 'For your protein goal, compare the amount per serving with other options.'
    : verdict.startsWith('Insufficient') ? (benefits.length || concerns.length
      ? 'Use the readings below to compare the nutrients that matter to you. The scan does not support an overall recommendation.'
      : hasIngredients
        ? 'Review the ingredient notes and safety panel below. Add a clear photo of the full nutrition table for a complete assessment.'
        : 'The scan does not show enough comparable amounts for a nutrition recommendation.')
      : (positiveGoal ? 'Compare how much your usual serving contributes to your goal.'
        : sugarHeavy ? 'Keep portions small if you choose it.'
          : 'Compare the amounts below on the same basis and check your usual portion.');
  const useful = benefits.length && !sugarHeavy ? `Worth comparing if you’re looking for ${strong.join(' or ')}.` : '';
  const caution = [
    declared.length ? `If you avoid ${declared.map(({ value }) => value.replace(/^contains\s*:?\s*/i, '')).join(' or ')}, check the package before use.`
      : 'Allergens were not assessed. Check the original package.',
    traces.length ? `Check possible traces: ${traces.map(({ value }) => value).join(' · ')}.` : '',
  ].filter(Boolean).join(' ');

  return { name, brand, category, verdict, overview, guidance: guidance + (preparation && !/instructions/.test(overview) ? ' Check the preparation instructions before comparing.' : ''),
    useful, caution, safety, warningGroups, missingInfo, ingredientConcern, declared: declared.length > 0, points };
}

export function validateSummaryOrder(value: unknown, points: SummaryPoint[]) {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string =>
    typeof id === 'string' && points.some((point) => point.id === id)))].slice(0, 12) : [];
}
