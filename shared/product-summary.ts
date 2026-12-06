import { deduplicateReadings, nutrientView } from './result-view.ts';
import type { DisplayNutrient, LabelResult } from './result-view.ts';
import { nutrientKnowledge } from './nutrient-knowledge.ts';

type SummaryPoint = { id: string; kind: 'positive' | 'consider'; text: string; photos: number[] };
const nutritionKeys = ['energy', 'protein', 'carbohydrates', 'sugars', 'added_sugars', 'fat', 'fibre', 'sodium'];
const roleOrder = ['calcium', 'vitamin_d', 'vitamin_d3', 'vitamin_d2', 'vitamin_k2', 'vitamin_k', 'iron', 'fibre', 'protein', 'magnesium', 'carbohydrates'];
const preparedBasis = /\b(?:as prepared|prepared|reconstitut\w*|as consumed|with (?:milk|water|yogurt|curd)|dilut\w*)\b/i;
const watchLabels: Record<string, string> = { added_sugars: 'added sugar', saturated_fat: 'saturated fat', sodium: 'sodium' };
const containsIngredient = [
  { name: 'milk solids', pattern: /\bmilk solids\b/i },
  { name: 'wheat flour', pattern: /\bwheat flour\b/i },
  { name: 'oats', pattern: /\boat(?:s|meal)\b/i },
  { name: 'sugar', pattern: /(?:^|[:,(]\s*)sugar(?=\s*(?:[,).]|$))/i },
] as const;

function uniqueNutrients(entries: DisplayNutrient[]) {
  const seen = new Set<string>();
  return entries.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function joinList(items: string[]) {
  return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0] ?? '';
}

export function buildSummary(result: LabelResult) {
  const facts = deduplicateReadings(result.readings);
  const nameFacts = facts.filter(({ field }) => field === 'product_name');
  const name = nameFacts.length === 1 ? nameFacts[0]?.value : undefined;
  const safety = facts.filter(({ field }) => ['declared_allergens', 'precautionary_allergens', 'warnings', 'expiry_date'].includes(field));
  const declared = safety.filter(({ field }) => field === 'declared_allergens');
  const traces = safety.filter(({ field }) => field === 'precautionary_allergens');
  const warnings = safety.some(({ field }) => field === 'warnings');
  const ingredients = facts.filter(({ field }) => field === 'ingredients').map(({ value }) => value);
  const ingredient = containsIngredient.find(({ pattern }) => ingredients.some((text) => pattern.test(text)));
  const amounts = nutrientView(result.nutrients, 'printed').filter(({ value }) => value !== null);
  const productAmounts = amounts.filter(({ basis }) => !preparedBasis.test(basis));
  const mentionsPreparation = facts.some(({ field, value }) => field === 'preparation_instructions' && /\b(?:milk|water|yogurt|curd)\b/i.test(value));
  const present = (entry: DisplayNutrient) => entry.value !== null && entry.value > 0 && ['=', '>', '≥'].includes(entry.operator);
  const positives = roleOrder.flatMap((id) => {
    const entry = productAmounts.find((amount) => amount.id === id && present(amount));
    const info = entry && nutrientKnowledge(id);
    return entry && info ? [{ entry, info }] : [];
  });
  const highlights = uniqueNutrients([...amounts.filter(({ id }) => nutritionKeys.includes(id)),
    ...positives.map(({ entry }) => entry), ...amounts]).slice(0, 5);
  const watches = Object.keys(watchLabels).flatMap((id) => {
    const matching = productAmounts.filter((entry) => entry.id === id);
    const reading = matching.find(present) ?? matching.find(({ value }) => value !== null && value > 0);
    const title = watchLabels[id];
    return reading && title ? [{ reading, title, present: present(reading) }] : [];
  });
  const sugarValues = productAmounts.filter(({ id }) => id === 'added_sugars');
  const zeroAddedSugar = sugarValues.length > 0 && sugarValues.every(({ value, operator }) => value === 0 && operator === '=')
    && !result.nutrientConflicts.some(({ sources }) => sources.some(({ id }) => id === 'added_sugars'))
    ? sugarValues[0] : undefined;

  const choices: { entry: DisplayNutrient; kind: SummaryPoint['kind']; text: string }[] = [
    ...positives.slice(0, 7).map(({ entry, info }) => ({ entry, kind: 'positive' as const, text: info.name === 'Vitamin K' && entry.id === 'vitamin_k2' ? `Vitamin K2 is a form of vitamin K, which supports normal blood clotting and bone health.` : info.role })),
    ...(zeroAddedSugar ? [{
      entry: zeroAddedSugar, kind: 'positive' as const,
      text: 'The label lists zero added sugar for the stated amount. Check total sugars separately.',
    }] : []),
    ...watches.map(({ reading, title, present: isPresent }) => ({
      entry: reading, kind: 'consider' as const,
      text: isPresent ? `If you’re cutting back on ${title}, check how much you’d get in the portion you eat.`
        : `The label gives a limit for ${title}. Use that limit when comparing products.`,
    })),
  ];
  const points = choices.slice(0, 12).map(({ entry, kind, text }, index) => ({
    id: `amount-${index}`, kind, text,
    photos: [...new Set(entry.sources.map(({ photo }) => photo))].sort((a, b) => a - b),
  }));
  const leading = positives[0];
  const vitaminD = positives.find(({ info }) => info.name === 'Vitamin D');
  const addsSugar = watches.some(({ title, present: isPresent }) => title === 'added sugar' && isPresent);
  const targetNames = joinList([...new Set(positives.slice(0, 2).map(({ info }) => info.name.toLowerCase().replace(/^vitamin (\w)/, (_, letter: string) => `vitamin ${letter.toUpperCase()}`)))]);
  const subject = name ?? 'This product';
  const overview = leading?.entry.id === 'calcium' && vitaminD
    ? `${subject} provides calcium and vitamin D, two nutrients that help maintain bones.`
    : leading?.entry.id === 'carbohydrates' || (addsSugar && productAmounts.some((entry) => entry.id === 'carbohydrates' && present(entry)))
      ? `${subject} provides carbohydrates for energy${addsSugar ? ', including added sugar' : ''}.`
      : leading ? `${subject} provides ${targetNames}.`
        : amounts.length && !productAmounts.length ? 'The readable amounts are for the prepared product. Check what the instructions ask you to add.'
          : `${subject} has ${amounts.length ? 'some readable nutrition details. Use them to check how a portion fits your needs.' : 'too little readable nutrition to judge its benefits.'}`;

  const check = [
    ingredient ? `the ${ingredient.name} listed in the ingredients` : '',
    watches[0] ? `${watches[0].title} in your usual portion` : '',
    mentionsPreparation ? 'what the preparation instructions ask you to add' : '',
    warnings ? 'the package warnings below' : declared.length || traces.length ? 'the allergen statements below' : 'the original package for allergens',
  ].filter(Boolean);
  const reason = leading?.info.goal ?? (zeroAddedSugar ? 'a product that lists zero added sugar for the stated amount' : undefined);
  const caution = [
    declared.length ? `If you avoid ${joinList(declared.map(({ value }) => value.replace(/^contains\s*:?\s*/i, '').replace(/[.!]$/, '')))}, check the package before use.`
      : 'Allergens were not assessed. Check the package if you avoid an allergen.',
    traces.length ? `Check the possible traces: ${traces.map(({ value }) => value).join(' · ').replace(/[.!]$/, '')}.` : '',
    watches.length ? `Check your portion if you limit ${joinList(watches.slice(0, 2).map(({ title }) => title))}.` : '',
  ].filter(Boolean).join(' ');

  return {
    overview,
    guidance: reason ? `Consider it if you want ${reason}. Compare amounts on the same basis and check ${joinList(check)} first.`
      : amounts.length ? `Compare the amounts with alternatives for the portion you’d eat. Check ${joinList(check)} first.`
        : `Get a clearer nutrition photo before comparing. Check ${joinList(check)} first.`,
    useful: leading && positives[1]
      ? `People watching their intake of ${targetNames} can check how much their usual portion provides.`
      : reason ? `It may suit people looking for ${reason}, if the amount per serving fits their goal.`
      : 'The readable label does not point to a specific nutrition goal.',
    caution, safety, declared: declared.length > 0, highlights, points,
  };
}

export function validateSummaryOrder(value: unknown, points: SummaryPoint[]) {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string =>
    typeof id === 'string' && points.some((point) => point.id === id)))].slice(0, 12) : [];
}
