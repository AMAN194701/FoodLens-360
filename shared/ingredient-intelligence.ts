import { additiveEvidence } from './additive-evidence.ts';
import { additiveIdentities } from './additive-identities.ts';
import { normalized } from './label-text.ts';
import type { Reading } from './packaged-food.ts';

const codex = { title: 'Codex International Numbering System', url: 'https://www.fao.org/fao-who-codexalimentarius/sh-proxy/en/?lnk=1&url=https%253A%252F%252Fworkspace.fao.org%252Fsites%252Fcodex%252FStandards%252FCXG%2B36-1989%252FCXG_036e.pdf', reviewed: '2026-12-06' };
const eu = { title: 'European Commission food additive database', url: 'https://food.ec.europa.eu/food-safety/food-improvement-agents/additives/database_en', reviewed: '2026-12-06' };
const fda = { title: 'FDA types of food ingredients', url: 'https://www.fda.gov/food/food-additives-and-gras-ingredients-information-consumers/types-food-ingredients', reviewed: '2026-12-06' };
const sweeteners = { title: 'FDA aspartame and other sweeteners', url: 'https://www.fda.gov/food/food-additives-petitions/aspartame-and-other-sweeteners-food', reviewed: '2026-12-06' };
const sugar = { title: 'WHO guideline on sugars intake (2015)', url: 'https://www.who.int/publications/i/Item/9789241549028', reviewed: '2026-12-06' };
const trans = { title: 'WHO trans fat fact sheet', url: 'https://www.who.int/news-room/fact-sheets/detail/trans-fat/', reviewed: '2026-12-06' };
const maida = { title: 'FSSAI refined wheat flour standard', url: 'https://www.fssai.gov.in/upload/uploadfiles/files/Compendium_Food_Additives_Regulations_21_10_2022.pdf#page=205', reviewed: '2026-12-06' };
const grains = { title: 'MedlinePlus on whole and refined grains', url: 'https://medlineplus.gov/ency/article/002093.htm', reviewed: '2026-12-06' };
const colours = { title: 'FDA questions and answers on colour additives', url: 'https://www.fda.gov/food/color-additives-information-consumers/color-additives-questions-and-answers-consumers', reviewed: '2026-12-06' };
const sodiumGuide = { ...codex, title: 'WHO sodium reduction fact sheet', url: 'https://www.who.int/news-room/fact-sheets/detail/sodium-reduction' };
const redThree = { ...codex, title: 'FDA on FD&C Red No. 3', url: 'https://www.fda.gov/industry/color-additives/fdc-red-no-3' };
const gsfa = { ...codex, title: 'Codex GSFA food additive provisions', url: 'https://codex.fao.org/codex-texts/codex-online-databases/gsfa' };
const titaniumJecfa = { ...codex, title: 'JECFA titanium dioxide evaluation (2023)', url: 'https://apps.who.int/food-additives-contaminants-jecfa-database/Home/Chemical/2723' };
const titaniumEfsa = { ...codex, title: 'EFSA titanium dioxide assessment (2021)', url: 'https://www.efsa.europa.eu/en/news/titanium-dioxide-e171-no-longer-considered-safe-when-used-food-additive' };
type Reference = typeof fda;
type Concern = 'Low concern at permitted use levels' | 'Nutritional consideration' | 'Limit intake'
  | 'Possible sensitivity concern' | 'Evidence uncertain' | 'Health impact not assessed' | 'Evidence depends on exposure';
type Info = {
  name: string; category: string; purpose: string; benefit?: string; consideration: string; caution: string;
  concern: Concern; references: readonly Reference[]; status: 'Identified in reference' | 'Ingredient class only';
  highlight?: string;
};

const low = 'Low concern at permitted use levels';
const additiveReferences = [codex, eu];
function additive(name: string, category: string, purpose: string, consideration: string,
  concern: Concern = low, caution = 'If you avoid this ingredient, check the label for the exact name or code.',
  references: readonly Reference[] = additiveReferences): Info {
  return { name, category, purpose, consideration, concern, caution, references, status: 'Identified in reference' };
}

const lecithin = additive('Lecithin', 'Emulsifier', 'Helps oil and water stay mixed.',
  'The code alone does not identify the ingredient’s source. Check for a named source and any allergen declaration.');
const benzoate = additive('Sodium benzoate', 'Preservative', 'Helps limit microbial spoilage, especially in acidic drinks and foods.',
  'EFSA used a group intake guideline because several benzoates contribute to total exposure. The label does not disclose that exposure.',
  'Evidence depends on exposure', 'People advised to limit benzoates can check for E211.',
  [{ ...fda, title: 'EFSA assessment of benzoates including E211', url: 'https://doi.org/10.2903/j.efsa.2016.4433' }]);
const citric = additive('Citric acid', 'Acidity regulator', 'Adjusts acidity and helps maintain flavour.',
  'Its presence does not establish the food’s pH or the amount used.');
const xanthan = additive('Xanthan gum', 'Stabilizer and thickener', 'Thickens food and helps it keep an even texture.',
  'EFSA identified no safety concern for the general population at the exposures it estimated. The scan does not measure the amount.',
  'Evidence depends on exposure', 'People tracking a known sensitivity can check for xanthan or E415.',
  [{ ...fda, title: 'EFSA assessment of xanthan gum E415', url: 'https://doi.org/10.2903/j.efsa.2017.4909' }]);
const aspartame = { ...additive('Aspartame', 'Artificial sweetener', 'Adds sweetness in small amounts.',
  'People with phenylketonuria (PKU) should follow the phenylalanine warning and their care team’s advice.',
  'Possible sensitivity concern', 'People with PKU.', [sweeteners]),
  highlight: 'Aspartame is listed. Check the phenylalanine warning if it applies to you.' };
const tartrazine = additive('Tartrazine (Yellow 5)', 'Artificial colour', 'Adds a yellow colour.',
  'The code identifies the colour. It does not show the dose or whether it fits your own dietary restrictions.',
  low, 'People who already avoid Yellow 5 should check the colour declaration.', [colours]);
const carbonate = additive('Sodium bicarbonate', 'Raising agent', 'Helps dough and batter rise.',
  'Use the nutrition table to check total sodium. The ingredient name does not say how much sodium comes from it.');
const mono = additive('Mono- and diglycerides of fatty acids', 'Emulsifier', 'Helps ingredients mix and keeps texture consistent.',
  'The name does not establish the source of the fatty acids or the amount used.');
const sucralose = additive('Sucralose', 'Artificial sweetener', 'Adds sweetness in small amounts.',
  'In 2026, EFSA found no safety concern for currently authorised EU uses. It could not confirm additional uses involving prolonged high heat because the compounds formed and their effects are uncertain.',
  'Evidence depends on exposure', 'People planning prolonged high-temperature cooking with sucralose.',
  [{ ...fda, title: 'EFSA plain-language assessment of sucralose E955', url: 'https://www.efsa.europa.eu/en/plain-language-summary/re-evaluation-sucralose-e-955-food-additive' }]);
const potassiumSorbate = additive('Potassium sorbate', 'Preservative', 'Helps prevent spoilage and extend shelf life.',
  'Permitted use depends on the food category. The label generally does not disclose the amount.');
const addedSugar: Info = {
  name: 'Added sugar ingredient', category: 'Added sugars', purpose: 'Adds sweetness and can affect texture.',
  benefit: 'Provides energy from carbohydrates.',
  consideration: 'WHO recommends limiting free sugars across the diet. Use the added sugars line on the nutrition table to check the amount per portion.',
  caution: 'People limiting added sugars.', concern: 'Limit intake', references: [sugar], status: 'Identified in reference',
  highlight: 'A sugar ingredient is listed. Check added sugars for the portion you usually eat.',
};
const refined: Info = {
  name: 'Refined wheat flour (maida)', category: 'Refined grain', purpose: 'Provides structure and a fine texture.',
  benefit: 'Provides carbohydrates for energy.',
  consideration: 'Refining removes bran and germ, so refined flour generally contains less fibre than whole-grain flour. Check the product’s fibre amount.',
  caution: 'People prioritizing whole grains or avoiding wheat.', concern: 'Nutritional consideration', references: [maida, grains], status: 'Identified in reference',
  highlight: 'Refined wheat flour is listed. Check the fibre amount if you prefer whole-grain foods.',
};
const partlyHydrogenated: Info = {
  name: 'Partially hydrogenated oil', category: 'Hydrogenated oil', purpose: 'Makes some fats firmer and more stable.',
  consideration: 'WHO identifies partially hydrogenated oils as a main source of industrial trans fat. Check the printed trans fat amount. An ingredient name cannot establish exposure.',
  caution: 'People limiting trans fat.', concern: 'Limit intake', references: [trans], status: 'Identified in reference',
  highlight: 'Partially hydrogenated oil is listed. Check the trans fat declaration.',
};
const hydrogenated: Info = {
  ...partlyHydrogenated, name: 'Hydrogenated oil', concern: 'Nutritional consideration',
  consideration: 'This wording does not say whether the oil was partially or fully hydrogenated. Check both saturated and trans fat on the label.',
  highlight: 'Hydrogenated oil is listed. Check the printed saturated and trans fat amounts.',
};
const fullyHydrogenated: Info = {
  ...hydrogenated, name: 'Fully hydrogenated oil',
  consideration: 'Full and partial hydrogenation are different. This ingredient name does not establish how much saturated or trans fat is in the product.',
  caution: 'People limiting saturated fat can check its amount on the nutrition table.',
  highlight: undefined,
};
const purposes: Record<string, string> = {
  Colour: 'Adds or restores colour.', Preservative: 'Helps slow spoilage.',
  Emulsifier: 'Helps ingredients stay mixed.', Stabilizer: 'Helps food keep its texture.',
  Sweetener: 'Adds sweetness.', Thickener: 'Makes the food thicker.',
  'Acidity regulator': 'Adjusts or controls acidity.', Antioxidant: 'Slows changes caused by oxidation.',
  'Gelling agent': 'Helps the food set.', 'Raising agent': 'Helps dough or batter rise.',
  Humectant: 'Helps the food retain moisture.', 'Flavour enhancer': 'Strengthens an existing flavour.',
  'Anticaking agent': 'Helps prevent clumping.', 'Glazing agent': 'Gives the surface a coating or shine.',
  'Bulking agent': 'Adds volume or body.',
};
const codes: Record<string, Info> = Object.fromEntries(additiveIdentities.map(([code, name, category]) => [
  code, additive(name, category, purposes[category]!,
    'This code identifies the ingredient. Check the cited evaluations and local rules for the type of food. The package does not establish your exposure.',
    'Health impact not assessed', 'If you already avoid this ingredient, check the package for its exact name or code.', [codex, gsfa]),
]));
Object.assign(codes, { '102': tartrazine, '202': potassiumSorbate, '211': benzoate, '322': { ...lecithin, name: 'Lecithins' }, '322i': lecithin, '330': citric, '415': xanthan,
  '471': mono, '500ii': carbonate, '951': aspartame, '955': sucralose,
  '127': additive('Erythrosine', 'Colour', 'Adds a cherry-red colour.',
    'The U.S. FDA revoked food authorization under U.S. law after high-dose studies in male rats. FDA says the mechanism does not occur in humans. The U.S. food transition deadline is January 15, 2027, and other countries set their own rules.',
    'Evidence uncertain', 'People who avoid Red No. 3 can look for erythrosine on the label.', [redThree]),
  '171': additive('Titanium dioxide', 'Colour', 'Makes food look whiter or more opaque.',
    'EFSA could not rule out concern about damage to genetic material. JECFA reviewed the evidence separately and did not set a numerical intake limit. A label cannot resolve the difference or establish exposure.',
    'Evidence uncertain', 'If you avoid this colour, check for titanium dioxide or 171.', [titaniumJecfa, titaniumEfsa]),
});
for (const [code, evidence] of Object.entries(additiveEvidence)) {
  const identity = codes[code];
  if (identity) codes[code] = { ...identity, ...evidence };
}
const allergy = { ...fda, title: 'FDA food allergy label guidance', url: 'https://www.fda.gov/consumers/consumer-updates/have-food-allergies-read-label' };
const dairyPermeate = { ...codex, title: 'Codex dairy permeate powder standard', url: 'https://www.fao.org/fao-who-codexalimentarius/sh-proxy/en/?lnk=1&url=https%253A%252F%252Fworkspace.fao.org%252Fsites%252Fcodex%252FStandards%252FCXS%2B331-2017%252FCXS_331e.pdf' };
const chocolate = { ...maida, title: 'FSSAI chocolate and milk-solids standard', url: 'https://fssai.gov.in/upload/uploadfiles/files/Compendium_Food_Additives_Regulations_08_09_2020-compressed.pdf#page=339' };
const healthyDiet = { ...sugar, title: 'WHO healthy diet guidance', url: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet' };
const starch = { ...fda, title: 'US food standard for maltodextrin', url: 'https://www.govinfo.gov/content/pkg/CFR-2025-title21-vol3/xhtml/CFR-2025-title21-vol3-sec184-1444.html' };
const commonIngredients: [RegExp, Info][] = [
  [/\bmilk solids?(?: non fat)?\b/i, { ...additive('Milk solids', 'Dairy ingredient', 'Concentrated milk ingredients add body and dairy flavour.',
    'Contains milk-derived ingredients. The term alone does not show how much milk protein, lactose or fat the food contains.',
    'Possible sensitivity concern', 'People with milk allergy or who limit lactose.', [chocolate, allergy]),
    highlight: 'The ingredients list milk solids. Check the package’s milk declaration if you avoid dairy.' }],
  [/\b(?:cocoa|cacao) solids?\b/i, additive('Cocoa solids', 'Cocoa ingredient', 'Cocoa-derived material adds chocolate flavour, colour and body.',
    'This ingredient alone does not tell you how much cocoa or sugar is in the finished product.',
    'Nutritional consideration', 'People comparing chocolate products can check the cocoa percentage and nutrition table.', [chocolate])],
  [/\b(?:whey permeate(?: powder)?|whey ultra.?filtration permeate)\b/i, { ...additive('Whey permeate powder', 'Dairy ingredient',
    'A lactose-rich powder made from the liquid left after whey proteins are filtered. It adds milk solids and body.',
    'It comes from milk. Terms such as deproteinized do not establish that the product is free of milk allergens.',
    'Possible sensitivity concern', 'People with milk allergy and those limiting lactose.', [dairyPermeate, allergy]),
    highlight: 'Whey permeate is milk-derived. Check the original milk declaration if you avoid dairy.' }],
  [/\b(?:liquid glucose|glucose syrup)\b/i, { ...addedSugar, name: 'Glucose syrup',
    purpose: 'A concentrated sugar syrup used for sweetness and to help control crystallization.',
    consideration: 'It counts toward free sugars. Use the nutrition table to check how much added sugar the food contains.', references: [healthyDiet] }],
  [/\bmaltodextrin\b/i, additive('Maltodextrin', 'Starch-derived carbohydrate', 'Made by breaking starch into shorter chains. It adds body or carries flavours.',
    'It contributes carbohydrate. Its name does not show the amount or how the finished product affects blood sugar.',
    'Nutritional consideration', 'People tracking carbohydrate can use the nutrition table.', [starch])],
  ...['Palm', 'Coconut', 'Sunflower', 'Soybean', 'Rapeseed', 'Canola', 'Olive', 'Peanut', 'Vegetable'].map((name): [RegExp, Info] => [
    new RegExp(`^(?:refined )?${name} (?:oil|fat)s?\\b`, 'i'), additive(`${name} oil`, 'Cooking fat',
      'Provides fat for cooking, texture or filling.',
      /Palm|Coconut/.test(name) ? 'This oil is relatively high in saturated fat. Check the product’s saturated fat per portion.' : 'Use the nutrition table to check total and saturated fat. A list of oils does not show each oil’s contribution.',
      'Nutritional consideration', name === 'Peanut' ? 'People with peanut allergy should check the package and manufacturer’s information.' : 'People comparing fat or energy per portion.', [healthyDiet]),
  ]),
  [/\b(?:cocoa butter|milk fat|butter oil|ghee|butter|shortening)\b/i, additive('Food fat', 'Fat ingredient', 'Gives foods body, texture and flavour.',
    'The saturated fat contribution depends on the type and amount. Check the nutrition table.', 'Nutritional consideration',
    'People comparing saturated fat. Check the original ingredient for its source.', [healthyDiet])],

  [/^(?:edible )?iodi[sz]ed (?:table )?salt\b/i, additive('Iodized salt', 'Seasoning',
    'Provides iodine through salt. Iodine helps the thyroid make hormones.',
    'This ingredient name does not establish the iodine content. Use the sodium amount to compare sodium intake.',
    'Nutritional consideration', 'People limiting sodium.', [sodiumGuide,
      { ...fda, title: 'NIH iodine fact sheet', url: 'https://ods.od.nih.gov/factsheets/Iodine-Consumer/' }])],
  [/^vitamins?\b(?!\s+[a-z](?:\d|\b))/i, additive('Vitamins', 'Nutrient declaration',
    'Vitamins help the body perform functions such as releasing energy from food and maintaining cells.',
    'This is a general declaration. The specific vitamins or quantities may not be declared.',
    'Nutritional consideration', 'People tracking a particular vitamin need its own amount.',
    [{ ...fda, title: 'FDA vitamins and minerals reference', url: 'https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels' }])],
  [/^minerals?\b(?!\s+water)/i, additive('Minerals', 'Nutrient declaration',
    'Minerals help with functions such as building bones and supporting muscles and nerves.',
    'This is a general declaration. The specific minerals or quantities may not be declared.',
    'Nutritional consideration', 'People tracking a particular mineral need its own amount.',
    [{ ...fda, title: 'FDA vitamins and minerals reference', url: 'https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels' }])],
  [/^(?:(?:sea|table) )?salt(?:\s|$)/i, additive('Salt', 'Seasoning', 'Adds flavour and can help preserve food.',
    'Salt is one source of sodium. Compare the total sodium on the nutrition table.', 'Nutritional consideration',
    'People limiting sodium.', [sodiumGuide])],
  [/^(?:whole (?:grain )?(?:wheat|oats?)|rolled oats|oat flakes)(?:\s|$)/i, additive('Whole-grain ingredient', 'Whole grain',
    'Adds texture and body.', 'Whole grains keep the bran and germ. Check the nutrition table for the actual fibre amount.',
    'Nutritional consideration', 'People who need to avoid a particular grain should check its name and allergen declaration.', [grains])],
  [/^(?:(?:skimmed?|whole|nonfat) )?milk powder(?:\s|$)/i, additive('Milk powder', 'Dairy ingredient',
    'Adds milk solids and can give a richer texture.', 'This is a milk ingredient. Use the package’s allergen declaration and nutrition table.',
    'Possible sensitivity concern', 'People with milk allergy.',
    [{...fda, title: 'FDA food allergy label guidance', url: 'https://www.fda.gov/consumers/consumer-updates/have-food-allergies-read-label'}])],
];
const knownNames: [RegExp, Info][] = [
  ...commonIngredients,
  [/\b(?:tartrazine|yellow (?:no\.? )?5)\b/i, codes['102']!], [/\bsodium benzoate\b/i, benzoate],
  [/\bpotassium sorbate\b/i, potassiumSorbate], [/\blecithin\b/i, lecithin], [/\bcitric acid\b/i, citric],
  [/\bxanthan gum\b/i, xanthan], [/\bsodium (?:bi|hydrogen )carbonate\b/i, carbonate],
  [/\b(?:aspartame)\b/i, aspartame], [/\bsucralose\b/i, sucralose],
  [/\bfully hydrogenated\b/i, fullyHydrogenated], [/\bpartially hydrogenated\b/i, partlyHydrogenated], [/(?<!non[- ])\bhydrogenated\b/i, hydrogenated],
  [/\b(?:refined wheat flour|maida)\b/i, refined],
  [/^(?:sugar|cane sugar|added sugars?|sucrose|dextrose|glucose(?: syrup)?|corn syrup|invert sugar(?: syrup)?|fructose|honey|jaggery)(?:\s|\(|$)/i, addedSugar],
];
const classes: [RegExp, string, string][] = [
  [/\bglazing agents?\b/i, 'Glazing agent', purposes['Glazing agent']!],
  [/\bcolou?rs?\b/i, 'Colour', 'Adds or restores colour.'],
  [/\bpreservatives?\b/i, 'Preservative', 'Helps slow spoilage.'],
  [/\bsweeteners?\b/i, 'Sweetener', 'Adds sweetness.'],
  [/\bemulsifiers?\b/i, 'Emulsifier', 'Helps ingredients stay mixed.'],
  [/\bstabili[sz]ers?\b/i, 'Stabilizer', 'Helps maintain texture.'],
  [/\bflavou?r(?:ings?|s)\b/i, 'Flavouring agent', 'Adds or changes flavour.'],
];

function ingredientParts(value: string) {
  let depth = 0;
  let start = 0;
  const parts: string[] = [];
  for (let index = 0; index < value.length; index++) {
    const character = value.charAt(index);
    if (character === '(' || character === '[') depth++;
    if (character === ')' || character === ']') depth = Math.max(0, depth - 1);
    if (!depth && /[,;\n]/.test(character)) {
      parts.push(value.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(value.slice(start));
  return parts.map((entry) => entry.trim().replace(/^ingredients?\s*:\s*/i, '')).filter(Boolean);
}

export type IngredientInsight = {
  printed: string; code?: string; info?: Info; sources: { photo: number; evidence: string }[];
};

export function ingredientInsights(readings: Reading[]): IngredientInsight[] {
  const found = new Map<string, IngredientInsight>();
  for (const reading of readings) {
    if (reading.field !== 'ingredients' && reading.field !== 'additives') continue;
    const parts = ingredientParts(reading.value).map((printed) => ({ printed, name: printed }));
    for (let index = 0; index < parts.length && index < 200; index++) {
      const { printed, name } = parts[index]!;
      const opening = name.search(/[([]/);
      const group = opening >= 0 ? name.slice(opening + 1).replace(/[)\]]\s*[.)]?$/, '') : '';
      const split = /[,;]/.test(group) && /[a-z]{3}/i.test(group) && !classes.some(([pattern]) => pattern.test(name.slice(0, opening)))
        ? ingredientParts(group) : [];
      if (split.length > 1) {
        parts.splice(index + 1, 0, ...split.map((name) => ({ printed: name, name })));
        continue;
      }
      const category = classes.find(([pattern]) => pattern.test(printed));
      const tokens = [...printed.matchAll(/(?:^|[\s([,;:/&])((?:INS\s*[-:]?\s*|E\s*[-:]?\s*)?)(\d{3,4}[a-z]?(?:\s*\([ivx]+\)|[ivx]+)?)(?=\s*(?:[)\].,;:/&]|$|(?:and\s*|INS\s*|E\s*)?\d{3,4}))/gi)];
      const identified = tokens.flatMap((match) => {
        const token = match[2]!;
        const code = token.toLowerCase().replace(/[\s()]/g, '');
        const hasCodeContext = reading.field === 'additives' || category || /\b(?:additives?|ins)\b/i.test(printed)
          || /^(?:\s*[,;/()]?\s*\d{3,4}[a-z]?\s*)+$/i.test(printed);
        return match[1] || hasCodeContext ? [{ printed: `${match[1]}${token}`, code, info: codes[code] }] : [];
      });
      const clean = printed.replace(/\(?\s*\d+(?:[.,]\d+)?\s*%\s*\)?/g, " ").trim();
      const text = normalized(clean);
      const identity = additiveIdentities.find(([, name, , ...aliases]) => [name, ...aliases].some((term) =>
        ` ${text} `.includes(` ${normalized(term)} `)));
      const named = knownNames.find(([pattern]) => pattern.test(clean))?.[1] ?? (identity && codes[identity[0]]);
      const fallback: Info | undefined = named ?? (category ? {
        name: category[1], category: category[1], purpose: category[2], concern: 'Evidence uncertain',
        consideration: 'The label gives a category without identifying the specific ingredient or the amount.',
        caution: 'People avoiding a specific additive should check the original package for its name.',
        references: [fda], status: 'Ingredient class only',
      } : undefined);
      for (const entry of identified.length ? identified : [{ printed, code: identity?.[0], info: fallback }]) {
        const key = normalized(entry.info?.name ?? entry.printed);
        const item = found.get(key) ?? { ...entry, sources: [] };
        if (!item.code && entry.code) { item.code = entry.code; item.printed = entry.printed; }
        if (!item.sources.some(({ photo, evidence }) => photo === reading.photo && evidence === reading.evidence)) {
          item.sources.push({ photo: reading.photo, evidence: reading.evidence });
        }
        found.set(key, item);
      }
    }
  }
  return [...found.values()];
}

export function matchesIngredient(entry: IngredientInsight, query: string) {
  const term = normalized(query).replace(/[-–]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!term) return true;
  const code = term.match(/^(?:ins\s*|e\s*)?(\d{3,4}[a-z]?(?:\s*\([ivx]+\)|[ivx]+)?)$/i)?.[1];
  if (code) return entry.code === code.replace(/[\s()]/g, '');
  const aliases = additiveIdentities.find(([code]) => code === entry.code)?.slice(3) ?? [];
  const commonAliases = entry.info?.name === 'Glucose syrup' ? ['liquid glucose'] : entry.info?.name === 'Whey permeate powder'
    ? ['lactose-rich deproteinized whey permeate powder'] : [];
  return normalized([entry.printed, entry.info?.name, entry.info?.category, ...aliases, ...commonAliases].join(' ')).includes(term);
}
