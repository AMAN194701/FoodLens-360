import { deduplicateReadings, nutrientView, servingBasis, unitScale } from '../../../shared/result-view.ts';
import type { DisplayNutrient } from '../../../shared/result-view.ts';
import { cleanNutrientName } from '../../../shared/nutrients.ts';
import type { Nutrient } from '../../../shared/nutrients.ts';
import { normalized } from '../../../shared/label-text.ts';
import { ingredientInsights } from '../../../shared/ingredient-intelligence.ts';
import { hasBlockingManufacturerWarning } from '../../../shared/warnings.ts';
import { matchProfileAllergens } from '../profiles/allergen-match.ts';
import { foodLensMatchOnBasis } from '../profiles/match-score.ts';
import type { ScoreBasis } from '../profiles/match-score.ts';
import type { NutritionProfile } from '../profiles/profiles.ts';
import { goalLabels } from '../profiles/profiles.ts';
import { buildSummary } from '../../../shared/product-summary.ts';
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
  ['Confectionery', /\b(?:candy|candies|confectionery|chocolate bars?|milk chocolate|dark chocolate|white chocolate)\b/i],
  ['Nutrition powder', /\b(?:nutrition powder|protein powder|drink mix|malted (?:drink|food)|health drink)\b/i],
] as const;

export function productIdentity(result: SuccessfulScan) {
  const facts = deduplicateReadings(result.readings);
  const field = (name: 'product_name' | 'brand' | 'variant' | 'product_category') => {
    const values = facts.filter(({ field }) => field === name);
    return values.length === 1 && !result.conflicts.some(({field}) => field === name) ? values[0]?.value : undefined;
  };
  const name = field('product_name');
  const variant = field('variant');
  const printedCategory = field('product_category');
  const matches = categories.filter(([, pattern]) => pattern.test([name, variant, printedCategory].filter(Boolean).join(' ')));
  return { name: name ?? 'Unnamed product', brand:field('brand'), variant, category:matches.length === 1 ? matches[0]?.[0] : printedCategory };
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
  else if (items.some(({ allergy, product }) => hasBlockingManufacturerWarning(product.result.readings, product.result.conflicts)
    || product.result.conflicts.some(({ field }) => ['declared_allergens','precautionary_allergens','ingredients'].includes(field))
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

/** Declared package measure for portion calculations, from the printed net quantity. */
export function packageMeasure(product: ComparisonProduct, override?: { amount: number; unit: 'g' | 'mL' }) {
  const { pack } = comparisonPrice(product);
  if (pack && /^\d+(?:\.\d+)?$/.test(pack.value)) {
    const { dimension, scale } = unitScale(pack.unit);
    const amount = Number(pack.value) * (dimension === 'l' ? 1000 : scale);
    if (amount > 0 && Number.isFinite(amount)) {
      if (dimension === 'mass') return { amount, unit: 'g' } as const;
      if (dimension === 'l' || dimension === 'ml') return { amount, unit: 'mL' } as const;
    }
  }
  if (override && override.amount > 0 && Number.isFinite(override.amount)) {
    return { amount: override.amount, unit: override.unit } as const;
  }
}

export function comparisonInsights(
  products: ComparisonProduct[],
  basis: ScoreBasis | undefined,
  profile?: Pick<NutritionProfile, 'goals' | 'allergies'>,
) {
  if (products.length < 2) return [];
  const insights: string[] = [];
  const names = products.map(({ result }) => productIdentity(result).name);
  if (basis && comparisonBases(products).includes(basis)) {
    const rows = comparisonRows(products, basis);
    const basisLabel = basis === 'hundred_g' ? 'per 100 g' : basis === 'hundred_ml' ? 'per 100 mL' : 'per serving';
    const specs: [string, 'min' | 'max', string][] = [
      ['added_sugars', 'min', 'Lower added sugar'],
      ['sugars', 'min', 'Lower total sugar'],
      ['protein', 'max', 'Higher protein'],
      ['fibre', 'max', 'Higher dietary fibre'],
      ['sodium', 'min', 'Lower sodium'],
      ['saturated_fat', 'min', 'Lower saturated fat'],
    ];
    for (const [id, mode, label] of specs) {
      const row = rows.find((entry) => entry.id === id);
      if (!row) continue;
      const comparable = row.cells.flatMap((cell, index) =>
        cell && cell.operator === '=' ? [{ index, amount: cell.amount }] : []);
      if (comparable.length < 2) continue;
      const sorted = [...comparable].sort((a, b) => mode === 'min' ? a.amount - b.amount : b.amount - a.amount);
      if (sorted[0]!.amount !== sorted[1]!.amount) {
        const format = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });
        insights.push(`${label}: ${names[sorted[0]!.index]} (${format.format(sorted[0]!.amount)} ${row.unit} vs ${format.format(sorted[1]!.amount)} ${row.unit} ${basisLabel}).`);
      }
    }
    const matches = compareMatches(products, basis, profile);
    if (matches.preferred) {
      insights.unshift(`Best match for ${profile ? 'active profile' : 'balanced preferences'}: ${matches.preferred.name} (${matches.preferred.score?.score}/100).`);
    }
  }
  const priced = products.flatMap((product, index) => {
    const info = comparisonPrice(product);
    const entry = info.purchase ?? info.printed;
    return entry?.per100 !== undefined ? [{ index, per100: entry.per100, currency: entry.currency, unit: entry.unit }] : [];
  });
  if (priced.length >= 2 && new Set(priced.map((p) => `${p.currency}:${p.unit}`)).size === 1) {
    const sorted = [...priced].sort((a, b) => a.per100 - b.per100);
    if (sorted[0]!.per100 < sorted[1]!.per100) {
      const money = new Intl.NumberFormat('en', { style: 'currency', currency: sorted[0]!.currency });
      insights.push(`Lowest cost per 100 ${sorted[0]!.unit}: ${names[sorted[0]!.index]} (${money.format(sorted[0]!.per100)} vs ${money.format(sorted[1]!.per100)}).`);
    }
  }
  return insights.slice(0, 5);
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

// Prioritised nutrients for the quick summary and the "Key nutrition" tab.
// Carbohydrates and fat are shown for visibility but never as an advantage, because
// a higher amount is not always better.
export const summaryNutrientIds: string[] = [
  'energy', 'protein', 'carbohydrates', 'sugars', 'added_sugars', 'fat', 'saturated_fat', 'fibre', 'sodium',
];

const nutrientDirection: Record<string, 'more' | 'less'> = {
  protein: 'more', fibre: 'more', added_sugars: 'less', sodium: 'less', saturated_fat: 'less', sugars: 'less', energy: 'less',
};

const amountFormat = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });
const basisText = (basis: ScoreBasis) => basis === 'hundred_g' ? 'per 100 g' : basis === 'hundred_ml' ? 'per 100 mL' : 'per serving';
const fmt = (value: number) => amountFormat.format(value);

function percentDifference(winner: number, other: number) {
  if (other <= 0) return undefined;
  const pct = Math.round(Math.abs(winner - other) / other * 100);
  return pct > 0 ? pct : undefined;
}

function friendlyNutrient(id: string) {
  switch (id) {
    case 'added_sugars': return { label: 'added sugar', less: 'Contains', more: 'Contains' };
    case 'sugars': return { label: 'total sugar', less: 'Contains', more: 'Contains' };
    case 'saturated_fat': return { label: 'saturated fat', less: 'Contains', more: 'Contains' };
    case 'sodium': return { label: 'sodium', less: 'Contains', more: 'Contains' };
    case 'protein': return { label: 'protein', less: 'Provides', more: 'Provides' };
    case 'fibre': return { label: 'dietary fibre', less: 'Provides', more: 'Provides' };
    case 'energy': return { label: 'energy', less: 'Provides', more: 'Provides' };
    default: return { label: id.replace(/_/g, ' '), less: 'Has', more: 'Has' };
  }
}

function advantageText(row: Row, winner: number, other: number) {
  const direction = nutrientDirection[row.id];
  const w = row.cells[winner]?.amount;
  const o = row.cells[other]?.amount;
  if (w === undefined || o === undefined) return undefined;
  const { label } = friendlyNutrient(row.id);
  const pct = percentDifference(w, o);
  const comparison = `${label}: ${fmt(w)} ${row.unit} vs ${fmt(o)} ${row.unit}`;
  if (direction === 'less') return pct ? `Contains ${pct}% less ${label} (${fmt(w)} ${row.unit} vs ${fmt(o)} ${row.unit}).` : `Contains less ${label} (${comparison}).`;
  return pct ? `Provides ${pct}% more ${label} (${fmt(w)} ${row.unit} vs ${fmt(o)} ${row.unit}).` : `Provides more ${label} (${comparison}).`;
}

export type QuickComparisonReason = { text: string; kind: 'advantage' | 'tradeoff' | 'caution' };

export type QuickComparison = {
  preferredName?: string;
  runnerUpName?: string;
  preferredScore?: number;
  reasons: QuickComparisonReason[];
  tradeOff?: QuickComparisonReason;
  who?: string;
  caution?: string;
  allergyWarning?: boolean;
  incomplete: boolean;
};

export function buildQuickComparison(
  products: ComparisonProduct[],
  basis: ScoreBasis | undefined,
  profile?: Pick<NutritionProfile, 'goals' | 'allergies'>,
): QuickComparison {
  const result: QuickComparison = { reasons: [], incomplete: products.length < 2 };
  if (products.length < 2) return result;

  const matches = compareMatches(products, basis ?? 'hundred_g', profile);

  const activeAllergies = profile?.allergies ?? [];
  const allergyConflict = activeAllergies.length > 0 && matches.products.some(({ allergy }) =>
    allergy.declared.length > 0 || allergy.ingredients.length > 0 || allergy.precautionary.length > 0 || allergy.uncertain.length > 0);
  if (allergyConflict) {
    result.allergyWarning = true;
    result.caution = 'An active allergy conflicts with at least one product. Check the package before choosing.';
    result.incomplete = true;
    return result;
  }

  if (!('preferred' in matches) || !matches.preferred) {
    result.reasons.push({ text: matches.reason, kind: 'caution' });
    result.incomplete = true;
    return result;
  }

  const preferred = matches.preferred;
  const runnerUp = matches.runnerUp;
  result.preferredName = preferred.name;
  result.runnerUpName = runnerUp.name;
  if (preferred.score?.status === 'scored') result.preferredScore = preferred.score.score;

  const preferredIndex = matches.products.findIndex((item) => item.id === preferred.id);
  const runnerUpIndex = matches.products.findIndex((item) => item.id === runnerUp.id);

  const scoreReasons = 'reasons' in matches && matches.reasons ? matches.reasons : [];
  const scoreLabels = new Set(scoreReasons.map((item) => normalized(item.label)));
  for (const item of scoreReasons.slice(0, 3)) {
    result.reasons.push({
      text: `${item.label}: ${fmt(item.amount)} ${item.unit} vs ${fmt(item.other)} ${item.unit} ${basisText(basis ?? 'hundred_g')}.`,
      kind: 'advantage',
    });
  }

  if (basis && comparisonBases(products).includes(basis)) {
    const rows = comparisonRows(products, basis);
    for (const id of summaryNutrientIds) {
      if (result.reasons.length >= 4) break;
      if (!nutrientDirection[id]) continue;
      const row = rows.find((entry) => entry.id === id);
      if (!row || scoreLabels.has(normalized(row.name))) continue;
      const wCell = row.cells[preferredIndex];
      const oCell = row.cells[runnerUpIndex];
      if (!wCell || !oCell || wCell.operator !== '=' || oCell.operator !== '=') continue;
      const direction = nutrientDirection[id];
      const beats = direction === 'less' ? wCell.amount < oCell.amount : wCell.amount > oCell.amount;
      if (!beats) continue;
      const text = advantageText(row, preferredIndex, runnerUpIndex);
      if (text) result.reasons.push({ text, kind: 'advantage' });
    }

    for (const id of summaryNutrientIds) {
      if (result.tradeOff) break;
      if (!nutrientDirection[id]) continue;
      const row = rows.find((entry) => entry.id === id);
      if (!row) continue;
      const wCell = row.cells[runnerUpIndex];
      const oCell = row.cells[preferredIndex];
      if (!wCell || !oCell || wCell.operator !== '=' || oCell.operator !== '=') continue;
      const direction = nutrientDirection[id];
      const beats = direction === 'less' ? wCell.amount < oCell.amount : wCell.amount > oCell.amount;
      if (!beats) continue;
      const text = advantageText(row, runnerUpIndex, preferredIndex);
      if (text) result.tradeOff = { text: `${runnerUp.name} — ${text}`, kind: 'tradeoff' };
    }
  }

  if (result.preferredScore !== undefined && result.preferredScore < 45) result.caution = 'This choice is only relatively better on the available readings; neither product is necessarily a good everyday option.';
  else {
    const summary = buildSummary(preferred.product.result, profile?.goals ?? []);
    if (summary.verdict === 'Best enjoyed occasionally') result.caution = 'The leading product is only relatively better; neither product is necessarily a good everyday option.';
  }

  if (profile) {
    const goals = [...new Set(profile.goals)].filter((goal) => goal in goalLabels);
    result.who = goals.length
      ? `Suits a ${goals.map((goal) => goalLabels[goal]).join(' and ')} preference.`
      : 'Matched against the active profile.';
  }
  return result;
}
