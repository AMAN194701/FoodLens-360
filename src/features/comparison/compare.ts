import { deduplicateReadings, nutrientView, servingBasis, unitScale } from '../../../shared/result-view.ts';
import type { DisplayNutrient } from '../../../shared/result-view.ts';
import { cleanNutrientName } from '../../../shared/nutrients.ts';
import type { Nutrient } from '../../../shared/nutrients.ts';
import { normalized } from '../../../shared/label-text.ts';
import { ingredientInsights } from '../../../shared/ingredient-intelligence.ts';
import { matchProfileAllergens } from '../profiles/allergen-match.ts';
import { foodLensMatchOnBasis } from '../profiles/match-score.ts';
import type { ScoreBasis } from '../profiles/match-score.ts';
import type { NutritionProfile } from '../profiles/profiles.ts';
import type { ComparisonProduct, Currency, Purchase, SuccessfulScan } from './store.ts';

const bases: ScoreBasis[] = ['hundred_g', 'hundred_ml', 'serving'];

function serving(result: SuccessfulScan) {
  return servingBasis(result.readings, result.conflicts);
}

function supported(product: ComparisonProduct, basis: ScoreBasis) {
  return nutrientView(product.result.nutrients, basis, serving(product.result));
}

export function comparisonBases(products: ComparisonProduct[]) {
  const size = products[0] && serving(products[0].result);
  const samePortion = size && products.every(({ result }) => {
    const item = serving(result);
    return item?.amount === size.amount && item.unit === size.unit;
  });
  return bases.filter((basis) => basis !== 'serving' || samePortion)
    .map((basis) => ({ basis, coverage: products.filter((product) => supported(product, basis).length > 0).length }))
    .filter(({ coverage }) => coverage > 0)
    .sort((a, b) => b.coverage - a.coverage)
    .map(({ basis }) => basis);
}

function measure(entry: DisplayNutrient) {
  const unit = entry.unit ?? '';
  const scale = unitScale(unit);
  if (entry.id === 'energy' && /^(?:kj|kcal)$/i.test(unit)) {
    return { dimension:'energy', scale: normalized(unit) === 'kj' ? 1 / 4.184 : 1, unit: 'kcal', unitScale: 1 };
  }
  return { ...scale, unit, unitScale: scale.scale };
}

type Cell = { amount: number; operator: NonNullable<Nutrient['operator']>; sources: Nutrient[]; calculated: boolean };
type Row = { id: string; key: string; name: string; unit: string; scale: number; cells: (Cell | undefined)[]; disputes: Nutrient[][] };
function convertedCell(group: DisplayNutrient[], row: Row): Cell | undefined {
  const entry = group.find((entry) => normalized(entry.unit ?? '') === 'kcal') ?? group[0];
  if (!entry?.operator || entry.value === null) return;
  // Independently rounded kJ and kcal are both evidence. Prefer printed kcal.
  const candidates = entry.id === 'energy' && normalized(entry.unit ?? '') === 'kcal' ? group.filter((item) => normalized(item.unit ?? '') === 'kcal') : group;
  const converted = (item: DisplayNutrient) => (item.value ?? 0) * measure(item).scale / row.scale;
  const amount = Number(converted(entry).toPrecision(12));
  if (!candidates.every((item) => item.operator === entry.operator && Math.abs(converted(item) - amount) <= Math.abs(amount) * 1e-10)) return;
  return { amount, operator: entry.operator, sources: group.flatMap(({ sources }) => sources),
    calculated: entry.calculated || normalized(entry.unit ?? '') !== normalized(row.unit) };
}

export function comparisonRows(products: ComparisonProduct[], basis: ScoreBasis) {
  if (!comparisonBases(products).includes(basis)) return [];
  const rows = new Map<string, Row>();
  products.forEach((product, index) => {
    const groups = new Map<string, DisplayNutrient[]>();
    const keyFor = (entry: DisplayNutrient) => JSON.stringify([entry.id, measure(entry).dimension]);
    function rowFor(entry: DisplayNutrient) {
      const key = keyFor(entry);
      const spec = measure(entry);
      let row = rows.get(key);
      if (!row) {
        row = { id:entry.id, key, name:entry.normalizedName ?? cleanNutrientName(entry.originalName), unit:spec.unit,
          scale:spec.unitScale, cells:Array.from({length:products.length}), disputes:Array.from({length:products.length}, () => []) };
        rows.set(key,row);
      }
      return row;
    }
    for (const entry of supported(product, basis)) {
      const key = rowFor(entry).key;
      const group = groups.get(key) ?? [];
      group.push(entry);
      groups.set(key,group);
    }
    for (const conflict of product.result.nutrientConflicts) {
      for (const entry of nutrientView(conflict.sources,basis,serving(product.result))) {
        rowFor(entry).disputes[index]?.push(...entry.sources);
      }
    }
    for (const [key, group] of groups) {
      const row = rows.get(key)!;
      if (row.disputes[index]?.length) continue;
      const cell = convertedCell(group,row);
      if (cell) row.cells[index] = cell;
      else row.disputes[index] = group.flatMap(({ sources }) => sources);
    }
  });
  return [...rows.values()];
}

const categories = [
  ['Biscuits and crackers', /\b(?:biscuits?|crackers?|cookies?)\b/i],
  ['Breakfast cereal', /\b(?:breakfast cereals?|cereals?|muesli|granola|corn flakes)\b/i],
  ['Juice', /\bjuices?\b/i],
  ['Yogurt', /\b(?:yogurt|yoghurt)\b/i],
  ['Instant noodles', /\bnoodles?\b/i],
  ['Confectionery', /\b(?:candy|candies|confectionery|chocolate bars?)\b/i],
  ['Nutrition powder', /\b(?:nutrition powder|protein powder|drink mix|malted drink)\b/i],
] as const;

export function productIdentity(result: SuccessfulScan) {
  const facts = deduplicateReadings(result.readings);
  const field = (name: 'product_name' | 'brand' | 'variant') => {
    const values = facts.filter(({ field }) => field === name);
    return values.length === 1 && !result.conflicts.some(({field}) => field === name) ? values[0]?.value : undefined;
  };
  const name = field('product_name');
  const variant = field('variant');
  const matches = categories.filter(([, pattern]) => pattern.test([name,variant].filter(Boolean).join(' ')));
  return { name: name ?? 'Unnamed product', brand:field('brand'), variant, category:matches.length === 1 ? matches[0]?.[0] : undefined };
}

export function compareMatches(products: ComparisonProduct[], basis: ScoreBasis, profile?: Pick<NutritionProfile, 'goals' | 'allergies'>) {
  const comparableBasis = comparisonBases(products).includes(basis);
  const items = products.map((product) => ({
    id:product.id, ...productIdentity(product.result), product,
    score:comparableBasis ? foodLensMatchOnBasis(product.result, profile?.goals ?? [],basis) : undefined,
    allergy:matchProfileAllergens(profile?.allergies ?? [],product.result.readings),
    warnings:deduplicateReadings(product.result.readings.filter(({ field }) => ['declared_allergens','precautionary_allergens','warnings'].includes(field))),
  }));
  const preparationStatus = (result: SuccessfulScan) => result.readings.some(({ field }) => field === 'preparation_instructions')
    || result.nutrients.some(({ basis }) => /\b(?:prepared|as consumed|reconstitut\w*|dilut\w*)\b/i.test(basis));
  const samePreparation = products.every(({result}) => preparationStatus(result) === (products[0] && preparationStatus(products[0].result)));
  const categoriesMatch = !!items[0]?.category && items.every((item) => item.category === items[0]?.category);
  let reason = '';
  if (!categoriesMatch) reason = 'Product categories differ or could not be confirmed. Compare the label readings without an overall ranking.';
  else if (!samePreparation) reason = 'Preparation differs or is unclear. Compare the label readings without an overall ranking.';
  else if (!profile) reason = 'Choose a nutrition profile to assess your personal match.';
  else if (items.some(({ allergy, warnings, product }) => warnings.some(({ field }) => field === 'warnings')
    || product.result.conflicts.some(({ field }) => ['warnings','declared_allergens','precautionary_allergens','ingredients'].includes(field))
    || product.result.issues.length || (profile.allergies.length && (allergy.incomplete || allergy.missing.length
      || allergy.declared.length || allergy.ingredients.length || allergy.precautionary.length || allergy.uncertain.length)))) {
    reason = 'An allergy concern, package warning or incomplete label needs review. There is no overall recommendation.';
  } else if (products.some(({source})=>source)) {
    reason = 'Catalogue data has not been verified against the actual package. Compare the readings or scan the package to verify it.';
  } else if (!items.every(({ score }) => score?.status === 'scored' && !score.provisional
    && score.criteria.map(({ id }) => id).join() === items[0]?.score?.criteria.map(({ id }) => id).join())) {
    reason = 'The labels do not provide complete, comparable evidence for the same scoring criteria.';
  }
  if (reason || products.length < 2) return { products:items, categoriesMatch:categoriesMatch && samePreparation, reason };
  const ranked = [...items].sort((a,b) => (b.score?.score ?? 0) - (a.score?.score ?? 0));
  const [preferred, runnerUp] = ranked;
  if (!preferred || !runnerUp || preferred.score?.score === runnerUp.score?.score) {
    return {products:items,categoriesMatch,reason:'The leading products are tied for this profile.'};
  }
  const reasons = preferred.score?.criteria.flatMap((item) => {
    const next = runnerUp.score?.criteria.find(({ id }) => id === item.id);
    if (item.impact === 'unavailable' || !next || next.impact === 'unavailable' || item.points[0] <= next.points[0]) return [];
    return [{ label:item.label, amount:item.amountRange[0], other:next.amountRange[0], unit:item.unit,
      contribution:(item.points[0]-next.points[0])*item.weight }];
  }).sort((a,b)=>b.contribution-a.contribution).slice(0,3) ?? [];
  return { products:items,categoriesMatch,preferred,runnerUp,reasons,reason:'Higher Match Score with the same scoring criteria available for every product on this basis.' };
}

const currencyAliases: Record<Currency, string[]> = { INR:['inr','₹','rs','rs.'], USD:['usd','us$'], EUR:['eur','€'], GBP:['gbp','£'] };

export function comparisonPrice({ result, purchase }: ComparisonProduct) {
  const field = (field: 'mrp' | 'package_weight') => {
    if (result.conflicts.some((item) => item.field === field)) return;
    const matches = deduplicateReadings(result.readings.filter((item) => item.field === field));
    return matches.length === 1 ? matches[0] : undefined;
  };
  const pack = field('package_weight');
  const price = field('mrp');
  const scale = pack && unitScale(pack.unit);
  const unit = scale?.dimension === 'mass' ? 'g' : scale?.dimension === 'ml' || scale?.dimension === 'l' ? 'mL' : undefined;
  const packageAmount = unit && pack && /^\d+(?:\.\d+)?$/.test(pack.value)
    ? Number(pack.value) * (scale?.dimension === 'l' ? 1000 : scale?.scale ?? 1) : undefined;
  const compare = (price: Purchase) => ({
    ...price, per100:packageAmount && packageAmount > 0 && Number.isFinite(packageAmount) ? price.amount * 100 / packageAmount : undefined, unit,
  });
  const currency = price && (Object.keys(currencyAliases) as Currency[]).find((code) => currencyAliases[code].includes(normalized(price.unit)));
  const printed = price && currency && /^\d+(?:\.\d+)?$/.test(price.value) && Number.isFinite(Number(price.value))
    ? compare({ amount:Number(price.value),currency }) : undefined;
  return { printed, purchase: purchase && compare(purchase), price, pack };
}

export function compareIngredients(products: ComparisonProduct[]) {
  const lists = products.map(({ result }) => ingredientInsights(result.readings));
  const broadNames = new Set(['Added sugar ingredient', 'Food fat', 'Whole-grain ingredient', 'Vegetable oil', 'Vitamins', 'Minerals']);
  const key = (item: ReturnType<typeof ingredientInsights>[number]) => normalized(
    item.info && !broadNames.has(item.info.name) ? item.info.name : item.printed);
  return lists.map((list) => list.map((item) => ({
    ...item, shared:products.length >= 2 && item.info?.status === 'Identified in reference'
      && lists.every((other) => other.some((insight) => insight.info?.status === 'Identified in reference' && key(insight) === key(item))),
  })));
}
