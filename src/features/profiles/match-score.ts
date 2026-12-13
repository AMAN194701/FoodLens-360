import { normalized } from '../../../shared/label-text.ts';
import type { Nutrient } from '../../../shared/nutrients.ts';
import { nutrientView, nutritionViews, servingBasis, unitScale } from '../../../shared/result-view.ts';
import type { DisplayNutrient, LabelResult, NutritionView } from '../../../shared/result-view.ts';
import type { Goal } from './profiles.ts';

export const scoreRules = {
  protein: { label: 'Protein', unit: 'g', reference: 50, direction: 'more', baseWeight: 1 },
  fibre: { label: 'Fibre', unit: 'g', reference: 28, direction: 'more', baseWeight: 1 },
  added_sugars: { label: 'Added sugars', unit: 'g', reference: 50, direction: 'less', baseWeight: 1 },
  sodium: { label: 'Sodium', unit: 'mg', reference: 2300, direction: 'less', baseWeight: 1 },
  saturated_fat: { label: 'Saturated fat', unit: 'g', reference: 20, direction: 'less', baseWeight: 1 },
  calcium: { label: 'Calcium', unit: 'mg', reference: 1300, direction: 'more', baseWeight: 0 },
  magnesium: { label: 'Magnesium', unit: 'mg', reference: 420, direction: 'more', baseWeight: 0 },
  potassium: { label: 'Potassium', unit: 'mg', reference: 4700, direction: 'more', baseWeight: 0 },
  iron: { label: 'Iron', unit: 'mg', reference: 18, direction: 'more', baseWeight: 0 },
  vitamin_d: { label: 'Vitamin D', unit: 'mcg', reference: 20, direction: 'more', baseWeight: 0 },
  energy: { label: 'Energy', unit: 'kcal', reference: 2000, direction: 'less', baseWeight: 0 },
} as const;

export type Criterion = keyof typeof scoreRules;
export type ScoreBasis = Exclude<NutritionView, 'printed'>;
const scoreBases: ScoreBasis[] = ['hundred_g', 'hundred_ml', 'serving'];
export const scoreBasisLabels = nutritionViews;
export type ManualAmount = { id: Criterion; basis: ScoreBasis; value: number };
const micronutrients: Criterion[] = ['calcium', 'iron', 'vitamin_d', 'magnesium', 'potassium'];

type Range = [number, number];
type Interval = { low: number; high: number; openLow: boolean; openHigh: boolean };
type Rule = (typeof scoreRules)[Criterion];
type Finding = { id: Criterion; label: string; unit: string; weight: number } & (
  | { reason: string; impact: 'unavailable'; sources: Nutrient[] }
  | { impact: 'raises' | 'lowers' | 'neutral' | 'uncertain'; amountRange: Range; openLow: boolean; openHigh: boolean; points: Range; sources: Nutrient[]; confirmed?: boolean }
);

const goalWeights: Partial<Record<Goal, { criterion: Criterion; add: number }>> = {
  high_protein: { criterion: 'protein', add: 2 },
  fitness: { criterion: 'protein', add: 1 },
  higher_fibre: { criterion: 'fibre', add: 3 },
  lower_sugar: { criterion: 'added_sugars', add: 3 },
  lower_sodium: { criterion: 'sodium', add: 3 },
  weight_management: { criterion: 'energy', add: 3 },
};

function normalizedAmount(amount: DisplayNutrient, rule: Rule) {
  if (amount.value === null || !Number.isFinite(amount.value) || amount.value < 0) return;
  const unit = normalized(amount.unit);
  if (rule.unit === 'kcal') {
    if (unit === 'kj') return Number((amount.value / 4.184).toPrecision(12));
    if (unit === 'kcal' || unit === 'calories' || amount.unit === 'Cal') return amount.value;
    return;
  }
  const { dimension, scale } = unitScale(unit);
  if (dimension === 'mass') return Number((amount.value * scale / unitScale(rule.unit).scale).toPrecision(12));
  if (rule.label === 'Vitamin D' && unit === 'iu') return amount.value / 40;
}

function interval(entry: DisplayNutrient, rule: Rule): Interval | undefined {
  const value = normalizedAmount(entry, rule);
  if (value === undefined || entry.operator === '≈' || (value === 0 && entry.operator === '<')) return;
  switch (entry.operator) {
    case '=': return { low: value, high: value, openLow: false, openHigh: false };
    case '<': case '≤': return { low: 0, high: value, openLow: false, openHigh: entry.operator === '<' };
    case '>': case '≥': return { low: value, high: Infinity, openLow: entry.operator === '>', openHigh: true };
  }
}

function intersect(intervals: Interval[]): Interval | undefined {
  const low = Math.max(...intervals.map((item) => item.low));
  const high = Math.min(...intervals.map((item) => item.high));
  const openLow = intervals.some((item) => item.low === low && item.openLow);
  const openHigh = intervals.some((item) => item.high === high && item.openHigh);
  if (low > high || (low === high && (openLow || openHigh))) return;
  return { low, high, openLow, openHigh };
}

function pointsAt(value: number, rule: Rule) {
  const portion = value / rule.reference;
  const more = Math.max(0, Math.min(100, (portion - 0.05) / 0.15 * 100));
  const points = rule.direction === 'more' ? more : 100 - more;
  return Number(points.toPrecision(12));
}

function evaluate(id: Criterion, weight: number, entries: DisplayNutrient[], disputes: Nutrient[], manual?: ManualAmount): Finding {
  const rule = scoreRules[id];
  const info = { id, label: rule.label, unit: rule.unit, weight };
  const relevant = entries.filter((entry) => entry.id === id || (id === 'vitamin_d' && /^vitamin_d[23]$/.test(entry.id)));
  if (manual && Number.isFinite(manual.value) && manual.value >= 0) {
    const points = pointsAt(manual.value, rule);
    return { ...info, impact: points > 50 ? 'raises' : points < 50 ? 'lowers' : 'neutral', amountRange: [manual.value, manual.value],
      openLow: false, openHigh: false, points: [points, points], sources: [...disputes, ...relevant.flatMap(({ sources }) => sources)], confirmed: true };
  }
  if (disputes.length) return { ...info, impact: 'unavailable', reason: 'Conflicting readings', sources: disputes };
  // Use the printed kcal when both energy units are printed. The kJ line often
  // rounds independently. Use kJ to supply energy when no kcal line is usable.
  const hasKcal = id === 'energy' && relevant.some((entry) => normalized(entry.unit ?? '') !== 'kj' && interval(entry, rule));
  const supported = relevant.flatMap((entry) => {
    const range = interval(entry, rule);
    return range && !(hasKcal && normalized(entry.unit ?? '') === 'kj') ? [{ entry, range }] : [];
  });
  if (!supported.length) {
    return {
      ...info, impact: 'unavailable', sources: relevant.flatMap(({ sources }) => sources),
      reason: relevant.length ? 'No usable amount or bound' : 'No readable amount on this basis',
    };
  }

  const sources = supported.flatMap(({ entry }) => entry.sources);
  const combined = intersect(supported.map(({ range }) => range));
  if (!combined) return { ...info, impact: 'unavailable', reason: 'Conflicting readings', sources };

  const first = pointsAt(combined.low, rule);
  const last = pointsAt(combined.high, rule);
  const points: Range = [Math.min(first, last), Math.max(first, last)];
  const impact = points[0] > 50 ? 'raises' : points[1] < 50 ? 'lowers'
    : points[0] === 50 && points[1] === 50 ? 'neutral' : 'uncertain';
  return { ...info, impact, amountRange: [combined.low, combined.high], openLow: combined.openLow, openHigh: combined.openHigh, points, sources };
}

const explanationFormat = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });

export function explainCriterion(item: Finding, basis: ScoreBasis, goals: Goal[]) {
  if (item.impact === 'unavailable') {
    return item.reason === 'Conflicting readings' ? 'The scanned readings disagree. Check the original package.'
      : 'No usable amount on this basis.';
  }
  const { reference, direction } = scoreRules[item.id];
  const [low, high] = item.amountRange;
  const where = basis === 'serving' ? 'per serving' : basis === 'hundred_g' ? 'per 100 g' : 'per 100 mL';
  const size = high <= reference * 0.05 ? 'low' : low >= reference * 0.2 ? 'high'
    : low === high ? 'moderate' : 'uncertain';
  if (size === 'uncertain') return 'The printed range spans across the scoring reference.';
  const goal = goals.find((choice) => goalWeights[choice]?.criterion === item.id);
  const preference = goal ? {
    high_protein: 'high-protein goal', fitness: 'fitness goal', higher_fibre: 'higher-fibre goal',
    lower_sugar: 'lower-sugar goal', lower_sodium: 'lower-sodium goal', weight_management: 'weight-management goal',
  }[goal as 'high_protein' | 'fitness' | 'higher_fibre' | 'lower_sugar' | 'lower_sodium' | 'weight_management'] : undefined;
  const amountText = `${explanationFormat.format(low)} ${item.unit} ${where}`;
  const refText = `${explanationFormat.format(reference)} ${item.unit} reference`;
  if (preference && item.impact === 'lowers') {
    return `${amountText} is ${size} compared with the ${refText} and pulls down your ${preference}.`;
  }
  if (preference && item.impact === 'raises') {
    return `${amountText} is ${size} compared with the ${refText} and supports your ${preference}.`;
  }
  if (item.impact === 'raises') {
    return `${amountText} is ${size} vs. the ${refText} (${direction === 'more' ? 'helpful amount' : 'kept low'}).`;
  }
  if (item.impact === 'lowers') {
    return `${amountText} is ${size} vs. the ${refText} (${direction === 'less' ? 'high for a nutrient to limit' : 'small contribution'}).`;
  }
  return `${amountText} is moderate compared with the ${refText}.`;
}

export function foodLensMatch(result: LabelResult, goals: Goal[], manual: ManualAmount[] = []) {
  const scores = scoreBases.map((basis) => assess(result, goals, basis, manual));
  return scores.find((match) => match.status === 'scored' && match.completeness.percent === 100)
    ?? scores.find((match) => match.status === 'scored')
    ?? scores.slice().sort((a, b) => b.completeness.percent - a.completeness.percent)[0]!;
}

function assess(result: LabelResult, goals: Goal[], basis: ScoreBasis, manual: ManualAmount[]) {
  const adjustments = [...new Set(goals)].flatMap((goal) => goalWeights[goal] ?? []);
  const serving = servingBasis(result.readings, result.conflicts);
  const servingConflict = result.conflicts.some(({ field }) => field === 'serving_size');
  const usableBasis = basis !== 'serving' || !servingConflict;
  const conversion = serving;
  const entries = usableBasis ? nutrientView(result.nutrients, basis, conversion) : [];
  const criteria = (Object.keys(scoreRules) as Criterion[]).flatMap((id) => {
    const weight = scoreRules[id].baseWeight + adjustments.reduce((sum, item) => sum + (item.criterion === id ? item.add : 0), 0)
      + (goals.includes('micronutrients') && micronutrients.includes(id) ? 1 : 0);
    if (!weight) return [];
    const disputes = usableBasis ? result.nutrientConflicts.flatMap(({ sources }) =>
      sources.some((source) => source.id === id || (id === 'vitamin_d' && /^vitamin_d[23]$/.test(source.id)))
        && nutrientView(sources, basis, conversion).length ? sources : []) : [];
    const density = serving?.unit === 'g' ? 'hundred_g' : 'hundred_ml';
    const correction = usableBasis ? [...manual].reverse().find((entry) => entry.id === id && (entry.basis === basis
      || (serving && [entry.basis, basis].includes('serving') && [entry.basis, basis].includes(density)))) : undefined;
    if (micronutrients.includes(id)
        && !entries.some((entry) => entry.id === id || (id === 'vitamin_d' && /^vitamin_d[23]$/.test(entry.id)))
        && !disputes.length && !correction) return [];
    const factor = !correction || correction.basis === basis || !serving ? 1
      : basis === 'serving' ? serving.amount / 100 : 100 / serving.amount;
    return evaluate(id, weight, entries, disputes, correction && { ...correction, value: correction.value * factor });
  });

  const used = criteria.filter((item) => item.impact !== 'unavailable');
  const unassessedGoals = [...new Set(goals)].filter((goal) => {
    if (goal === 'micronutrients') return !used.some(({ id }) => micronutrients.includes(id));
    const adjustment = goalWeights[goal];
    return adjustment && !used.some(({ id }) => id === adjustment.criterion);
  });
  const missingMicronutrientGroup = unassessedGoals.includes('micronutrients') && !criteria.some(({ id }) => micronutrients.includes(id));
  const totalWeight = criteria.reduce((sum, item) => sum + item.weight, Number(missingMicronutrientGroup));
  const usedWeight = used.reduce((sum, item) => sum + item.weight, 0);
  const total = criteria.length + Number(missingMicronutrientGroup);
  const completeness = { count: used.length, total, percent: Math.round(100 * usedWeight / totalWeight) };
  const base = { criteria, completeness, serving, basis, unassessedGoals };
  function insufficient(reason: string) {
    return { ...base, status: 'insufficient' as const, score: null, reason };
  }

  const missing = criteria.filter(({ impact }) => impact === 'unavailable').map(({ label }) => label.toLowerCase());
  const missingDetails = missing.length ? `Missing comparable amounts: ${missing.join(', ')}.` : '';
  if (!used.length) return insufficient(result.nutrients.some(({ value }) => value !== null)
    ? `This scan has readable nutrition, but none of the scoring criteria have a usable amount on the same basis. ${missingDetails}`
    : `No nutrition amounts were read. ${missingDetails}`);
  if (used.length < 3 || used.length * 100 < total * 60
      || !used.some(({ id }) => scoreRules[id].direction === 'more') || !used.some(({ id }) => scoreRules[id].direction === 'less')) {
    return insufficient(`Only ${used.length} of ${total} scoring criteria are usable. ${missingDetails}`);
  }

  const low = used.reduce((sum, item) => sum + item.points[0] * item.weight, 0) / totalWeight;
  const high = used.reduce((sum, item) => sum + item.points[1] * item.weight, 0) / totalWeight;
  if (high - low > 20) return insufficient('The printed limits leave too wide a range for a meaningful score.');
  const bounded = high - low > 1e-9;
  const score = bounded ? Math.floor(low + 1e-9) : Math.round(low);
  const range: Range = bounded ? [score, Math.ceil(high - 1e-9)] : [score, score];
  return { ...base, status: 'scored' as const, score, range,
    provisional: usedWeight < totalWeight || bounded || used.some((item) => item.confirmed) };
}

export function foodLensMatchOnBasis(result: LabelResult, goals: Goal[], basis: ScoreBasis) {
  return assess(result, goals, basis, []);
}
