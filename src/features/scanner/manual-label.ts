import type { ManualAnalysis } from '../../../shared/packaged-food.ts';
import { unitScale } from '../../../shared/result-view.ts';
import type { matchProfileAllergens } from '../profiles/allergen-match.ts';

export function manualWarnings(result: ManualAnalysis) {
  const grams = (id: string) => {
    const item = result.nutrients.find((entry) => entry.id === id && entry.operator === '=');
    if (!item?.unit || item.value === null) return;
    const { dimension, scale } = unitScale(item.unit);
    if (dimension === 'mass') return item.value * scale;
  };
  const over = (left: string, right: string) => {
    const a = grams(left), b = grams(right);
    return a !== undefined && b !== undefined && a > b;
  };
  const majorTotal = (grams('carbohydrates') ?? 0) + (grams('fat') ?? 0) + (grams('protein') ?? 0);
  return [
    ...(over('sugars', 'carbohydrates') ? ['Total sugars are higher than carbohydrates. Check the label.'] : []),
    ...(over('added_sugars', 'sugars') ? ['Added sugars are higher than total sugars. Check the label.'] : []),
    ...(over('saturated_fat', 'fat') ? ['Saturated fat is higher than total fat. Check the label.'] : []),
    ...(result.manual.basis === 'hundred_g' && (majorTotal > 100 || result.nutrients.some(({ id }) => (grams(id) ?? 0) > 100))
      ? ['Some amounts add up to more than 100 g per 100 g. Check the label.'] : []),
  ];
}

export function manualAllergyMessage(result: Pick<ManualAnalysis, 'manual'>, matches?: ReturnType<typeof matchProfileAllergens>) {
  if (result.manual.statementRead !== true || !(result.manual.contains.length || result.manual.mayContain.length)
      || matches?.incomplete || matches?.uncertain.length) return 'Not verified. Check the pack.';
  if (matches && !matches.declared.length && !matches.ingredients.length && !matches.precautionary.length) {
    return 'No match with what you entered. Always check the pack.';
  }
}
