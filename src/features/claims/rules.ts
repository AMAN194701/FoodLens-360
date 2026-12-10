export const ruleVersion = '2026-12-10.1';
export const gazette = 'https://www.fssai.gov.in/upload/notifications/2022/12/63998e33c2ad6Gazette_Notification_Amendment_14_12_2022.pdf';
export const original = 'https://fssai.gov.in/upload/uploadfiles/files/Gazette_Notification_Advertising_Claims_27_11_2018.pdf';
export const compendium = 'https://fssai.gov.in/upload/uploadfiles/files/Compendium_Advertising_Claims_Regulations_14_12_2022.pdf';
export const rdaSource = 'https://www.fssai.gov.in/upload/advisories/2021/08/6109077a384adDirection_RDA_02_08_2021.pdf#page=2';
export const labelling = 'https://www.fssai.gov.in/docs/food-law/regulations/Comp_Labelling_Display_Version_IX_04_12_2026.pdf#page=13';
const regulation = 'Food Safety and Standards (Advertising and Claims) Regulations, 2018';

export type Basis = 'hundred_g' | 'hundred_ml' | 'hundred_kcal' | 'serving' | 'energy_percent';
type Unit = 'g' | 'mg' | 'kcal' | '% RDA' | '% energy';
type Condition = { basis: Basis; limit: number; unit: Unit; operator: '<' | '≤' | '≥'; nutrient?: string };
export type Rule = {
  id: string;
  category: 'content' | 'absence' | 'non-addition' | 'comparative';
  wording: string[];
  nutrient?: string;
  jurisdiction: 'India';
  foodCategories: string;
  evidence: string;
  alternatives: Condition[][];
  exceptions: string;
  disclosure: string;
  regulation: string;
  clause: string;
  source: string;
  effective: string;
  reviewed: string;
};

function schedule(id: string, wording: string[], row: number, alternatives: Condition[][], exceptions = 'Special-purpose foods require their own rules.'): Rule {
  return {
    id, category: id.endsWith('-free') ? 'absence' : 'content', wording, nutrient: id.replace(/-(?:very-low|low|free|source|high)$/, ''),
    jurisdiction: 'India', foodCategories: 'General packaged foods assessed as sold. Solid and liquid bases are separate.',
    evidence: 'Readable nutrient declarations on an applicable basis from the same package.',
    alternatives, exceptions, disclosure: 'These checks use declared values. Package-wide disclosures and laboratory measurements are outside this assessment.',
    regulation, clause: `Schedule I, row ${row}`, source: gazette + '#page=' + (row <= 3 ? '11' : row <= 12 ? '12' : '13'),
    effective: '2022-12-13', reviewed: '2026-12-10',
  };
}
const amount = (basis: Basis, limit: number, unit: Unit, operator: Condition['operator'] = '≤', nutrient?: string): Condition =>
  ({ basis, limit, unit, operator, nutrient });
const density = (solid: number, liquid: number, unit: Unit = 'g', operator: Condition['operator'] = '≤') =>
  [[amount('hundred_g', solid, unit, operator)], [amount('hundred_ml', liquid, unit, operator)]];
const sat = (paths: Condition[][], includeSaturatedAmount: boolean) => paths.map((path, index) => [
  ...path,
  ...(includeSaturatedAmount ? [amount(index === 0 ? 'hundred_g' : 'hundred_ml', index === 0 ? 1.5 : 0.75, 'g', '≤', 'saturated_fat')] : []),
  amount('energy_percent', 10, '% energy', '≤', 'saturated_fat'),
]);
const rda = (solid: number, liquid: number, kcal: number, serving: number) => [
  ...density(solid, liquid, '% RDA', '≥'), [amount('hundred_kcal', kcal, '% RDA', '≥')], [amount('serving', serving, '% RDA', '≥')],
];
const fibre = (solid: number, liquid: number, kcal: number) => [
  ...density(solid, liquid, 'g', '≥'), [amount('hundred_kcal', kcal, 'g', '≥')],
];
export const scheduleRules = [
  schedule('energy-low', ['low energy', 'low calorie', 'low calories'], 1, density(40, 20, 'kcal')),
  schedule('energy-free', ['energy free', 'calorie free', 'zero calories', 'zero calorie'], 1, [[amount('hundred_ml', 4, 'kcal')]], 'Energy-free threshold in this row applies to liquids only.'),
  schedule('fat-low', ['low fat', 'low in fat'], 2, density(3, 1.5)),
  schedule('fat-free', ['fat free', 'zero fat'], 2, density(0.5, 0.5)),
  schedule('cholesterol-low', ['low cholesterol', 'low in cholesterol'], 3, sat(density(20, 10, 'mg'), true)),
  schedule('cholesterol-free', ['cholesterol free', 'zero cholesterol', 'no cholesterol'], 3, sat(density(5, 5, 'mg'), true)),
  schedule('saturated_fat-low', ['low saturated fat', 'low in saturated fat'], 4, sat(density(1.5, 0.75), false)),
  schedule('saturated_fat-free', ['saturated fat free', 'zero saturated fat'], 4, density(0.1, 0.1)),
  schedule('trans_fat-free', ['trans fat free', 'zero trans fat', 'no trans fat', '0 g trans fat'], 6, density(0.2, 0.2, 'g', '<'), 'Edible oils and fats have a separate provision. The general food threshold is not applied to them.'),
  schedule('sugars-low', ['low sugar', 'low sugars', 'low in sugar', 'low in sugars'], 10, density(5, 2.5)),
  schedule('sugars-free', ['sugar free', 'zero sugar', 'zero sugars', 'no sugars', 'no sugar'], 10, density(0.5, 0.5)),
  schedule('protein-source', ['source of protein', 'good source of protein', 'a source of protein'], 11, rda(10, 5, 5, 10)),
  schedule('protein-high', ['high protein', 'high in protein', 'rich in protein', 'protein rich'], 11, rda(20, 10, 10, 20)),
  ...[['calcium', 'calcium'], ['iron', 'iron'], ['vitamin_c', 'vitamin c']].flatMap(([id, name]) => [
    schedule(`${id}-source`, [`source of ${name}`, `good source of ${name}`, `a source of ${name}`], 12, rda(15, 7.5, 5, 15)),
    schedule(`${id}-high`, [`high ${name}`, `high in ${name}`, `rich in ${name}`, `${name} rich`], 12, rda(30, 15, 10, 30)),
  ]),
  schedule('sodium-low', ['low sodium', 'low in sodium'], 13, density(120, 120, 'mg')),
  schedule('sodium-very-low', ['very low sodium', 'very low in sodium'], 13, density(40, 40, 'mg')),
  schedule('sodium-free', ['sodium free', 'zero sodium'], 13, density(5, 5, 'mg')),
  schedule('fibre-source', ['source of fibre', 'good source of fibre', 'a source of fibre'], 14, fibre(3, 1.5, 1.5)),
  schedule('fibre-high', ['high fibre', 'high in fibre', 'rich in fibre', 'fibre rich'], 14, fibre(6, 3, 3)),
];
export const noAddedSugar: Rule = {
  ...schedule('no-added-sugar', ['no added sugar', 'no added sugars', 'without added sugar', 'without added sugars', 'no sugar added', 'unsweetened'], 10, []),
  category: 'non-addition', nutrient: 'added_sugars', clause: 'Regulation 6(1)(a)–(b)', source: original + '#page=22',
  effective: '2018-11-19', evidence: 'Added-sugars declaration, full ingredient and subingredient list, any naturally occurring sugars disclosure, and formulation and process records.',
  exceptions: 'A non-sugar sweetener is not automatically an added sugar. Process-generated sugars require separate evidence.',
  disclosure: 'If naturally occurring sugars are present, the label must disclose them. A photo may not show the disclosure.',
};
export const comparativeRule: Rule = {
  ...schedule('comparative', ['less', 'reduced', 'more', 'increased', 'twice'], 10, []),
  category: 'comparative', clause: 'Regulation 5(4)–(5)', source: gazette + '#page=10',
  evidence: 'Identifiable versions of the same or similar food with comparable nutrition on both scanned labels.',
  exceptions: 'This check covers energy and selected macronutrients (at least 30% difference) and sodium (at least 25%). Salt sold as such and other micronutrients have separate conditions.',
  disclosure: 'The reference food and the difference must appear near the claim. Photo text alone does not prove placement or category eligibility.',
};
export const verifiedRules = [...scheduleRules, noAddedSugar, comparativeRule];
