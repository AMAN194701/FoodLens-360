import { canonicalMeasureUnit, comparableBasis, nutritionBasisKey, nutritionBasisText } from './nutrition-basis.ts';
import { normalized } from './label-text.ts';
import type { Analysis, Reading } from './packaged-food.ts';
import type { Nutrient } from './nutrients.ts';

export type LabelResult = Pick<Extract<Analysis, { status: 'success' }>, 'readings' | 'conflicts' | 'nutrients' | 'nutrientConflicts' | 'source' | 'manual'>;
export type NutritionView = 'printed' | 'hundred_g' | 'hundred_ml' | 'serving';
export type ServingBasis = { amount: number; unit: 'g' | 'mL'; sources: Reading[] };
export type DisplayNutrient = Nutrient & { calculated: boolean; sources: Nutrient[] };

export const nutritionViews: Record<NutritionView, string> = {
  printed: 'As printed', hundred_g: 'Per 100 g', hundred_ml: 'Per 100 mL', serving: 'Per serving',
};

function gather<T, Key>(values: T[], key: (value: T) => Key) {
  const groups = new Map<Key, T[]>();
  for (const value of values) {
    const id = key(value);
    const group = groups.get(id) ?? [];
    group.push(value);
    groups.set(id, group);
  }
  return groups;
}

export function deduplicateReadings(readings: Reading[]) {
  return [...gather(readings, ({ field, value, unit, basis }) => JSON.stringify([field, ...[value, unit, basis].map(normalized)])).values()]
    .flatMap((sources) => sources[0] ? [{ ...sources[0], sources }] : []);
}

const massUnits: Record<string, number> = { kg: 1000, g: 1, mg: 0.001, mcg: 0.000001, 'μg': 0.000001, ug: 0.000001 };

export function unitScale(unit: string) {
  const key = canonicalMeasureUnit(unit);
  if (Object.hasOwn(massUnits, key)) return { dimension: 'mass', scale: massUnits[key] ?? 1 };
  return { dimension: key, scale: 1 };
}

function measure(value: string, unit: string) {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return;
  const amount = Number(value);
  if (!(amount > 0) || !Number.isFinite(amount)) return;
  const { dimension, scale } = unitScale(unit);
  if (dimension === 'mass') return { amount: amount * scale, unit: 'g' } as const;
  if (dimension === 'ml') return { amount, unit: 'mL' } as const;
  if (dimension === 'l') return { amount: amount * 1000, unit: 'mL' } as const;
}

const preparation = /\b(?:prepar(?:ed|ation)|reconstitut\w*|as consumed|with (?:milk|water|yogurt|curd)|mix(?:ed|ing)?|dilut\w*)\b/i;

export function servingBasis(readings: Reading[], conflicts: LabelResult['conflicts']): ServingBasis | undefined {
  if (conflicts.some(({ field }) => field === 'serving_size')) return;
  const sources = readings.filter(({ field }) => field === 'serving_size');
  const sizes = sources.map(({ value, unit, evidence }) => !preparation.test(evidence) ? measure(value, unit) : undefined);
  const size = sizes[0];
  if (!size || !sizes.every((item) => item?.unit === size.unit && item.amount === size.amount)) return;
  return { ...size, sources };
}

function safeBasis(text: string, serving?: ServingBasis, allowInferredServing = false) {
  const direct = comparableBasis(text);
  if (direct) return direct;
  const portion = /^per serving\s*\((\d+(?:[.,]\d+)?)\s*(kg|g|mg|ml|l)\)$/.exec(nutritionBasisText(text));
  if (portion) {
    const size = measure((portion[1] ?? '').replace(',', '.'), portion[2] ?? '');
    if (serving) {
      if (size?.amount === serving.amount && size.unit === serving.unit) return 'serving';
    } else if (allowInferredServing && size) {
      return 'serving';
    }
  }
}

function unambiguousHeaderServing(nutrients: Nutrient[]) {
  const sizes = nutrients.flatMap((entry) => {
    if (preparation.test(entry.basis)) return [];
    const portion = /^per serving\s*\((\d+(?:[.,]\d+)?)\s*(kg|g|mg|ml|l)\)$/.exec(nutritionBasisText(entry.basis));
    const size = portion ? measure((portion[1] ?? '').replace(',', '.'), portion[2] ?? '') : undefined;
    return size ? [size] : [];
  });
  const first = sizes[0];
  return !!first && sizes.every((item) => item.amount === first.amount && item.unit === first.unit);
}

function nutrientKey(entry: Nutrient) {
  return JSON.stringify([entry.id, nutritionBasisKey(entry.basis), entry.value, entry.operator, entry.unit && canonicalMeasureUnit(entry.unit),
    entry.rda?.value, entry.rda?.operator, entry.rda && normalized(entry.rda.heading)]);
}

export function nutrientView(nutrients: Nutrient[], view: NutritionView, serving?: ServingBasis): DisplayNutrient[] {
  const printed = [...gather(nutrients, nutrientKey).values()]
    .flatMap((sources) => sources[0] ? [{ ...sources[0], calculated: false, sources }] : []);
  if (view === 'printed') return printed;
  const allowInferredServing = !serving && unambiguousHeaderServing(nutrients);
  const hundred = serving?.unit === 'g' ? 'hundred_g' : 'hundred_ml';
  const direct = new Set(printed.filter((entry) => entry.value !== null && safeBasis(entry.basis, serving, allowInferredServing) === view)
    .map(({ id, unit }) => JSON.stringify([id, unitScale(unit ?? '').dimension])));
  return printed.flatMap((entry): DisplayNutrient[] => {
    if (entry.value === null) return [];
    const basis = safeBasis(entry.basis, serving, allowInferredServing);
    if (basis === view) return [entry];
    if (!serving || !basis || (basis !== hundred && basis !== 'serving') || (view !== hundred && view !== 'serving')
        || entry.unit === '%' || direct.has(JSON.stringify([entry.id, unitScale(entry.unit).dimension]))) return [];
    const factor = view === 'serving' ? serving.amount / 100 : 100 / serving.amount;
    const value = Number((entry.value * factor).toPrecision(12));
    if (!Number.isFinite(value) || (value === 0 && entry.value !== 0)) return [];
    return [{ ...entry, value, basis: nutritionViews[view], printedValue: String(value), rda: undefined, calculated: true }];
  });
}

export function groupNutrients(entries: DisplayNutrient[], view: NutritionView = 'printed') {
  const grouped = gather(entries, (entry) => JSON.stringify([view === 'printed' ? nutritionBasisKey(entry.basis) : nutritionViews[view],
    entry.value === null ? 'reference_percentage' : unitScale(entry.unit).dimension]));
  return [...grouped.values()].flatMap((group) => {
    const first = group[0];
    if (!first) return [];
    const dimension = first.value === null ? 'Label percentages' : unitScale(first.unit).dimension;
    return [{
      basis: view === 'printed' ? first.basis : nutritionViews[view],
      dimension,
      entries: group.sort((left, right) => {
        if (left.value === null || right.value === null) return 0;
        return right.value * unitScale(right.unit).scale - left.value * unitScale(left.unit).scale;
      }),
    }];
  });
}

export function nutritionOptions(nutrients: Nutrient[], serving?: ServingBasis): NutritionView[] {
  if (!serving) return ['printed'];
  const hundred = serving.unit === 'g' ? 'hundred_g' : 'hundred_ml';
  return nutrientView(nutrients, hundred, serving).length && nutrientView(nutrients, 'serving', serving).length
    ? ['printed', hundred, 'serving'] : ['printed'];
}
