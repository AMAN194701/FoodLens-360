import type { Reading } from '../../../shared/packaged-food.ts';
import type { Nutrient } from '../../../shared/nutrients.ts';
import { scoreRules } from './match-score.ts';
import { goalLabels } from './profiles.ts';
import { matchProfileAllergens } from './allergen-match.ts';
import type { Goal, NutritionProfile } from './profiles.ts';

type LabelAmount = Pick<Nutrient, 'id' | 'value' | 'printedValue' | 'unit' | 'basis' | 'photo'>;

const amountGoals: Partial<Record<Goal, { ids: string[]; label: string; tip: string }>> = {
  high_protein: { ids: ['protein'], label: 'Protein', tip: 'Compare the protein in the portion you expect to eat.' },
  fitness: { ids: ['carbohydrates', 'energy'], label: 'Carbohydrate or energy', tip: 'Use the label to compare portions when planning meals around activity.' },
  lower_sugar: { ids: ['added_sugars', 'sugars'], label: 'Sugar', tip: 'Check whether the label lists total or added sugars when comparing portions.' },
  lower_sodium: { ids: ['sodium'], label: 'Sodium', tip: 'Compare sodium amounts for the same portion size.' },
  weight_management: { ids: ['energy'], label: 'Energy', tip: 'Check the energy amount for the portion you expect to eat.' },
  micronutrients: { ids: ['calcium', 'iron', 'vitamin_d', 'magnesium', 'potassium'], label: 'Vitamin or mineral', tip: 'Compare amounts on the same basis.' },
  higher_fibre: { ids: ['fibre'], label: 'Fibre', tip: 'Compare fibre amounts for the same portion size.' },
};

export function profileLabelNotes(profile: NutritionProfile, readings: Reading[], nutrients: LabelAmount[]) {
  const allergens = matchProfileAllergens(profile.allergies, readings);
  const goals = profile.goals.map((goal) => {
    const detail = amountGoals[goal];
    if (!detail) {
      const text = goal === 'vegetarian'
        ? readings.some(({ field }) => field === 'ingredients')
          ? 'Review the ingredients and package markings for your vegetarian preference.'
          : 'The ingredients could not be read. Check the package for your vegetarian preference.'
        : 'Check how the printed serving size and the available nutrient amounts fit the portion you plan to eat.';
      return { title: goalLabels[goal], text };
    }
    const amount = detail.ids.map((id) => nutrients.find((entry) => entry.id === id && entry.value !== null)).find(Boolean);
    const printedName = amount?.id === 'added_sugars' ? 'Added sugars' : amount?.id === 'sugars' ? 'Total sugars'
      : amount?.id === 'carbohydrates' ? 'Carbohydrates' : amount?.id === 'energy' ? 'Energy'
      : goal === 'micronutrients' && amount ? scoreRules[amount.id as keyof typeof scoreRules].label : detail.label;
    return {
      title: goalLabels[goal],
      text: amount
        ? `${printedName}: ${amount.printedValue} ${amount.unit}${amount.basis ? ` · ${amount.basis}` : ''} (Photo ${amount.photo}). ${detail.tip}`
        : `The ${detail.label.toLowerCase()} amount was not readable in this scan.`,
    };
  });
  return { allergens, goals };
}
