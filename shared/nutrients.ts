import { canonicalMeasureUnit, comparableBasis, enteredDecimal, nutritionBasisKey as basisKey, splitConcentrationUnit, unitScale } from './nutrition-basis.ts';
import { asRecord, containsToken, normalized, readText } from './label-text.ts';
import { includesLabelText, isDashPlaceholder, isLabelEvidence, refersToPhoto, sameLabelText, sameLabelTextWithOptionalDashes } from './label-evidence.ts';

export const nutrientCategories = {
  energy: 'Energy',
  macronutrients: 'Macronutrients',
  vitamins: 'Vitamins',
  minerals: 'Minerals & electrolytes',
  amino_acids: 'Amino acids',
  fatty_acids: 'Fatty acids',
  other: 'Other nutrients',
} as const;
type Category = keyof typeof nutrientCategories;
type Operator = '=' | '<' | '>' | '≤' | '≥' | '≈';
type Amount = { value: number; operator: Operator; printedValue: string };
type Percentage = Amount & { heading: string };

export type Nutrient = {
  id: string;
  originalName: string;
  normalizedName: string | null;
  category: Category;
  basis: string;
  photo?: number;
  evidence: string;
  derivedFrom?: 'entered_salt';
  capture?: 'nutrition_recovery';
  rda?: Percentage;
} & ({ value: number; operator: Operator; printedValue: string; unit: string }
  | { value: null; operator: null; printedValue: null; unit: null; rda: Percentage });

export type NutrientConflict = { sources: Nutrient[] };

const aliases: Record<string, [string, string, Category]> = {
  calories: ['energy', 'Energy', 'energy'],
  'calorific value': ['energy', 'Energy', 'energy'],
  'energy value': ['energy', 'Energy', 'energy'],
  'total energy': ['energy', 'Energy', 'energy'],
  'ऊर्जा': ['energy', 'Energy', 'energy'],
  'कैलोरी': ['energy', 'Energy', 'energy'],
  'ઊર્જા': ['energy', 'Energy', 'energy'],
  'કૅલરી': ['energy', 'Energy', 'energy'],
  proteins: ['protein', 'Protein', 'macronutrients'],
  'crude protein': ['protein', 'Protein', 'macronutrients'],
  'प्रोटीन': ['protein', 'Protein', 'macronutrients'],
  'પ્રોટીન': ['protein', 'Protein', 'macronutrients'],
  'total carb': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'total carbs': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  carb: ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  carbs: ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'available carbohydrate': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'available carbohydrates': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'कार्बोहाइड्रेट': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'કાર્બોહાઇડ્રેટ': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'sat fat': ['saturated_fat', 'Saturated fat', 'fatty_acids'],
  'saturated fats': ['saturated_fat', 'Saturated fat', 'fatty_acids'],
  saturates: ['saturated_fat', 'Saturated fat', 'fatty_acids'],
  'of which saturates': ['saturated_fat', 'Saturated fat', 'fatty_acids'],
  sfa: ['saturated_fat', 'Saturated fat', 'fatty_acids'],
  'संतृप्त वसा': ['saturated_fat', 'Saturated fat', 'fatty_acids'],
  'સંતૃપ્ત ચરબી': ['saturated_fat', 'Saturated fat', 'fatty_acids'],
  'diet fibre': ['fibre', 'Fibre', 'macronutrients'],
  'diet fiber': ['fibre', 'Fibre', 'macronutrients'],
  carbohydrate: ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'total carbohydrate': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'total carbohydrates': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'total fat': ['fat', 'Fat', 'macronutrients'],
  fats: ['fat', 'Fat', 'macronutrients'],
  'total fats': ['fat', 'Fat', 'macronutrients'],
  'वसा': ['fat', 'Fat', 'macronutrients'],
  'ચરબી': ['fat', 'Fat', 'macronutrients'],
  'total sugar': ['sugars', 'Total sugars', 'macronutrients'],
  'total sugars': ['sugars', 'Total sugars', 'macronutrients'],
  sugar: ['sugars', 'Total sugars', 'macronutrients'],
  'of which sugars': ['sugars', 'Total sugars', 'macronutrients'],
  'चीनी': ['sugars', 'Total sugars', 'macronutrients'],
  'शर्करा': ['sugars', 'Total sugars', 'macronutrients'],
  'ખાંડ': ['sugars', 'Total sugars', 'macronutrients'],
  'added sugar': ['added_sugars', 'Added sugars', 'macronutrients'],
  'of which added sugars': ['added_sugars', 'Added sugars', 'macronutrients'],
  'sugar added': ['added_sugars', 'Added sugars', 'macronutrients'],
  'मिलाई गई शर्करा': ['added_sugars', 'Added sugars', 'macronutrients'],
  'अतिरिक्त चीनी': ['added_sugars', 'Added sugars', 'macronutrients'],
  'ઉમેરેલી ખાંડ': ['added_sugars', 'Added sugars', 'macronutrients'],
  fiber: ['fibre', 'Fibre', 'macronutrients'],
  'dietary fiber': ['fibre', 'Fibre', 'macronutrients'],
  'dietary fibre': ['fibre', 'Fibre', 'macronutrients'],
  'total dietary fiber': ['fibre', 'Fibre', 'macronutrients'],
  'total dietary fibre': ['fibre', 'Fibre', 'macronutrients'],
  'फाइबर': ['fibre', 'Fibre', 'macronutrients'],
  'ફાઇબર': ['fibre', 'Fibre', 'macronutrients'],
  'saturated fatty acids': ['saturated_fat', 'Saturated fat', 'fatty_acids'],
  'trans fatty acids': ['trans_fat', 'Trans fat', 'fatty_acids'],
  'trans fats': ['trans_fat', 'Trans fat', 'fatty_acids'],
  tfa: ['trans_fat', 'Trans fat', 'fatty_acids'],
  'ट्रांस वसा': ['trans_fat', 'Trans fat', 'fatty_acids'],
  'ટ્રાન્સ ચરબી': ['trans_fat', 'Trans fat', 'fatty_acids'],
  mufa: ['monounsaturated_fat', 'Monounsaturated fat', 'fatty_acids'],
  'monounsaturated fat': ['monounsaturated_fat', 'Monounsaturated fat', 'fatty_acids'],
  'monounsaturated fatty acids': ['monounsaturated_fat', 'Monounsaturated fat', 'fatty_acids'],
  pufa: ['polyunsaturated_fat', 'Polyunsaturated fat', 'fatty_acids'],
  'polyunsaturated fat': ['polyunsaturated_fat', 'Polyunsaturated fat', 'fatty_acids'],
  'polyunsaturated fatty acids': ['polyunsaturated_fat', 'Polyunsaturated fat', 'fatty_acids'],
  'सोडियम': ['sodium', 'Sodium', 'minerals'],
  'સોડિયમ': ['sodium', 'Sodium', 'minerals'],
  'ascorbic acid': ['vitamin_c', 'Vitamin C', 'vitamins'],
  'vit c': ['vitamin_c', 'Vitamin C', 'vitamins'],
  cholecalciferol: ['vitamin_d3', 'Vitamin D3', 'vitamins'],
  ergocalciferol: ['vitamin_d2', 'Vitamin D2', 'vitamins'],
  'folic acid': ['folate', 'Folate', 'vitamins'],
  cobalamin: ['vitamin_b12', 'Vitamin B12', 'vitamins'],
  cyanocobalamin: ['vitamin_b12', 'Vitamin B12', 'vitamins'],
  pyridoxine: ['vitamin_b6', 'Vitamin B6', 'vitamins'],
  'pantothenic acid': ['vitamin_b5', 'Vitamin B5', 'vitamins'],
};
const knownNames: Record<string, Category> = {
  energy: 'energy',
  protein: 'macronutrients', carbohydrates: 'macronutrients', fat: 'macronutrients',
  sugars: 'macronutrients', 'added sugars': 'macronutrients', fibre: 'macronutrients',
  calcium: 'minerals', iron: 'minerals', magnesium: 'minerals', potassium: 'minerals',
  sodium: 'minerals', zinc: 'minerals', iodine: 'minerals', selenium: 'minerals', phosphorus: 'minerals',
  copper: 'minerals', manganese: 'minerals', chromium: 'minerals', molybdenum: 'minerals', chloride: 'minerals',
  'saturated fat': 'fatty_acids', 'trans fat': 'fatty_acids', cholesterol: 'other',
  biotin: 'vitamins', folate: 'vitamins', riboflavin: 'vitamins', niacin: 'vitamins', thiamine: 'vitamins',
};

const percentHeading = /%|\b(?:r\.?\s*d\.?\s*a|d\.?\s*v|daily value|reference intake|recommended (?:dietary|daily) allowance|percent(?:age)?)\b/i;
const isReferencePercentage = (heading: string) => percentHeading.test(heading) && !/\b(?:concentration|by weight|w\/w)\b/i.test(heading);
const unitPattern = /^(?:%|[\p{L}µμ][\p{L}\p{N}µμ./%-]*(?:\s+[\p{L}µμ][\p{L}\p{N}µμ./%-]*){0,3})$/u;
const rowUnitToken = '(?:[kµμu]?g|gms?\\.?|grams?|mg|mcg|kj|kcal|cal|iu|cfu|mmol|mol|meq|re|rae|dfe|ne|mg ne|µg re|μg re)';
const rowUnitPattern = new RegExp(`^${rowUnitToken}$`, 'iu');
const attachedUnit = /\s*(?:\((?:in\s+)?([^()]+)\)|\[(?:in\s+)?([^\[\]]+)\]|,\s*(?:in\s+)?([a-zµμ]+(?:\s*\/\s*100\s*[a-z]+)?)|-\s*(?:in\s+)?([a-zµμ]+)|\/\s*([a-zµμ]+(?:\s*\/\s*100\s*[a-z]+)?))\s*$/iu;
const dualEnergyUnit = /^(?:kcal|kj)\s*\/\s*(?:kcal|kj)$/iu;
const amountStart = /^(<=|>=|[<>=≤≥~≈])?\s*((?:\d+(?:[.,]\d+)*|\.\d+)(?:e[+-]?\d+)?)(.*)$/iu;
const operators: Record<string, Operator> = { '<=': '≤', '>=': '≥', '~': '≈', '=': '=', '<': '<', '>': '>', '≤': '≤', '≥': '≥', '≈': '≈' };

function category(value: unknown): Category | undefined {
  return typeof value === 'string' && Object.hasOwn(nutrientCategories, value) ? value as Category : undefined;
}

function printedRowUnit(label: string): { unit: string; basis?: string; offset: number } | undefined {
  const match = attachedUnit.exec(label);
  const raw = (match?.[1] ?? match?.[2] ?? match?.[3] ?? match?.[4] ?? match?.[5])?.trim();
  if (!match || !raw) return;
  if (rowUnitPattern.test(raw)) return { unit: raw, offset: match.index };
  if (dualEnergyUnit.test(raw)) return { unit: raw.split('/')[0]!.trim(), offset: match.index };
  const ratio = splitConcentrationUnit(raw);
  if (ratio && rowUnitPattern.test(ratio.unit)) return { unit: ratio.unit, basis: ratio.basis, offset: match.index };
}

const quantityText = '((?:<=|>=|[<>=≤≥~≈])?\\s*(?:\\d+(?:[.,]\\d+)*|\\.\\d+)\\s*(?:kcal|kj|mcg|mg|kg|[µμu]g|g|iu|cfu|mmol|meq))';
const trailingQuantity = new RegExp(`^(.+?)\\s+${quantityText}$`, 'iu');
const includedQuantity = new RegExp(`^(?:incl(?:udes?)?\\.?\\s+)${quantityText}\\s+(added\\s+sugars?)$`, 'iu');

function embeddedQuantity(name: string) {
  const included = includedQuantity.exec(name);
  if (included?.[1] && included[2]) return { name: included[2], amount: included[1] };
  const trailing = trailingQuantity.exec(name);
  return trailing?.[1] && trailing[2] ? { name: trailing[1], amount: trailing[2] } : undefined;
}

export function cleanNutrientName(name: string) {
  const suffix = printedRowUnit(name);
  const bare = suffix ? name.slice(0, suffix.offset).trim() : name;
  return (embeddedQuantity(bare)?.name ?? bare).replace(/^[*†‡\s-]+/u, '').trim();
}

function withoutFootnoteMarker(text: string) {
  return text.replace(/[*#†‡^]+$/u, '').trimEnd();
}

function nutrientIdentity(name: string, suggested: unknown, fromProvider = false) {
  const bare = fromProvider ? withoutFootnoteMarker(cleanNutrientName(withoutFootnoteMarker(name))) : cleanNutrientName(name);
  const key = normalized(bare).replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
  const slug = key.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '');
  if (!slug || !/\p{L}/u.test(slug)) return;
  const alias = Object.hasOwn(aliases, key) ? aliases[key] : undefined;
  if (alias) return { id: alias[0], normalizedName: alias[1], category: alias[2] };
  const known = Object.hasOwn(knownNames, key) ? knownNames[key]
    : /^vitamin\s+[a-z]\d{0,2}\b/i.test(key) ? 'vitamins' : undefined;
  return { id: known ? slug : `label:${slug}`, normalizedName: known ? bare : null, category: known ?? category(suggested) ?? 'other' };
}

function parseAmount(text: string) {
  const cleaned = text.trim().replace(/[*†‡]+$/g, '').trim();
  const match = amountStart.exec(cleaned);
  if (!match?.[2]) return;
  const [, sign, written, tail] = match;
  const decimal = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(written) && !written.startsWith('0,')
    ? written.replaceAll(',', '') : written.replace(',', '.');
  const value = Number(decimal);
  const operator = operators[sign ?? '='];
  if (!operator || !Number.isFinite(value) || value < 0 || (value === 0 && /[1-9]/.test(decimal.split(/e/i)[0]!))) return;
  let rest = (tail ?? '').trim().replace(/[*†‡]+$/g, '').trim();
  // Strip secondary dual-energy or inline percentage details (e.g. "452 kcal / 1891 kJ" or "7.2 g (14%)").
  const dual = /^([a-zµμ]+)?\s*(?:\/\s*\d+(?:[.,]\d+)?\s*(?:kj|kcal)|\(\s*\d+(?:[.,]\d+)?\s*(?:%|kj|kcal)\s*\))$/i.exec(rest);
  if (dual) rest = (dual[1] ?? '').trim();
  return { value, operator, rest, written: `${sign ?? ''}${written}` };
}

function parseReferencePercentage(text: string) {
  const amount = parseAmount(withoutFootnoteMarker(text));
  if (amount && (!amount.rest || amount.rest === '%')) return amount;
}

function parseQuantity(cell: string, rowUnit: string, columnUnit = '') {
  const amount = parseAmount(cell);
  if (!amount) return;
  const unitCandidate = amount.rest || rowUnit || columnUnit;
  const ratio = splitConcentrationUnit(unitCandidate);
  const unit = ratio ? ratio.unit : unitCandidate;
  if (!unit || !unitPattern.test(unit) || /^(?:unknown|none|n\/a)$/i.test(unit)) return;
  // Reject only when the cell explicitly states a unit that disagrees with an explicit row-level unit.
  if (amount.rest && rowUnit && canonicalMeasureUnit(unit) !== canonicalMeasureUnit(rowUnit)) return;
  const printedValue = amount.rest ? amount.written : cell.trim().replace(/[*†‡]+$/g, '').trim();
  return { value: amount.value, operator: amount.operator, printedValue, unit, basisHint: ratio?.basis };
}

const providerUnits = /^(?:kg|g|mg|mcg|kcal|kj|cal|calories|ml|l|iu|(?:million |billion )?cfu|ufc|mmol|mol|[µμu]mol|meq|u|re|rae|dfe|ne|mg (?:ne|gae|qe)|(?:mcg|[µμu]g) (?:re|rae|dfe)|%)$/iu;
const massNutrients = new Set(['protein', 'carbohydrates', 'sugars', 'added_sugars', 'fibre', 'fat', 'saturated_fat', 'trans_fat', 'sodium', 'salt']);

function equivalentEnergyUnits(kcal: number, kj: number) {
  // Allow the rounding of a displayed whole kcal and whole kJ. Keep both printed values intact.
  return Math.abs(kcal * 4.184 - kj) <= 2.592;
}

function consistentDualEnergy(text: string) {
  const amounts = new Map<string, number>();
  for (const [, written, unit] of normalized(text).matchAll(/(\d+(?:[.,]\d+)*)\s*(kcal|kj)\b/g)) {
    const amount = written && parseAmount(written);
    if (amount && unit) amounts.set(unit, amount.value);
  }
  const kcal = amounts.get('kcal'), kj = amounts.get('kj');
  return kcal === undefined || kj === undefined || equivalentEnergyUnits(kcal, kj);
}

function compatibleBasisHint(basis: string, hint: string | undefined) {
  if (!hint) return true;
  const expected = comparableBasis(basis);
  const supplied = comparableBasis(hint);
  return !expected || !supplied || expected === supplied;
}

function plausibleProviderAmount(id: string, amount: NonNullable<ReturnType<typeof parseQuantity>>, basis: string) {
  const unit = canonicalMeasureUnit(amount.unit);
  if (!providerUnits.test(unit)) return false;
  const { dimension, scale } = unitScale(unit);
  if (id === 'energy' && !['kcal', 'kj', 'cal', 'calories'].includes(unit)) return false;
  if (massNutrients.has(id) && dimension !== 'mass') return false;
  if (dimension === 'mass' && comparableBasis(basis) === 'hundred_g') {
    const grams = amount.value * scale;
    if (amount.operator === '=' && grams > 100 || amount.operator === '>' && grams >= 100
      || amount.operator === '≥' && grams > 100) return false;
  }
  return !(amount.operator === '<' && amount.value === 0);
}

export function enteredNutrient(originalName: string, text: string, rawUnit: string, basis: string): Nutrient | undefined {
  const identity = nutrientIdentity(originalName, undefined);
  const match = /^(<=|>=|[<>=≤≥~≈])?\s*(.+)$/u.exec(text.trim());
  const decimal = match?.[2] && enteredDecimal(match[2]);
  const unit = canonicalMeasureUnit(rawUnit);
  const amount = decimal && parseQuantity(`${match?.[1] ?? ''}${decimal}`, unit);
  if (!identity || !amount || amount.unit === '%' || amount.basisHint
      || (amount.value === 0 && amount.operator === '<')) return;
  return { ...identity, originalName, basis, value: amount.value, operator: amount.operator,
    unit: amount.unit, printedValue: amount.printedValue, evidence: `${originalName}: ${text} ${rawUnit} · ${basis}` };
}

function basisKind(text: string) {
  if (comparableBasis(text)) return comparableBasis(text) === 'serving' ? 'serving' : 'hundred';
  if (/\b100\s*(?:g|gms?\.?|grams?|m[lℓ]|millilit(?:er|re)s?|ग्राम|ગ્રામ|मिली|મિલી)\b/u.test(text)) return 'hundred';
  if (/\b(?:serv(?:e|ing)|portion|pack(?:et)?|biscuit|piece)\b|(?:सर्विंग|સર્વિંગ)/iu.test(text)) return 'serving';
}

function attachedPercentage(heading: string, quantities: Nutrient[]) {
  const context = normalized(heading).match(/\b(?:per|each)\b.*/)?.[0];
  if (!context) return;
  const exact = quantities.filter(({ basis }) => basisKey(basis) === basisKey(context));
  if (exact.length === 1) return exact[0];
  const mode = comparableBasis(context);
  if (!mode) return;
  const key = basisKey(context);
  const candidates = quantities.filter(({ basis }) => {
    const printed = basisKey(basis);
    // A quantity in parentheses can specify the serving size, but preparation
    // qualifiers (e.g. powder or with milk) must not be silently dropped.
    return mode === 'serving' ? basisKey(printed.replace(/\s*\(\d+(?:[.,]\d+)?\s*(?:g|ml)\)$/, '')) === key : printed === key;
  });
  return candidates.length === 1 ? candidates[0] : undefined;
}

const labelColumnHeading = /^(?:nutrients?|nutritional\s+(?:information|facts|value)|nutrition\s+(?:facts|information|values?)|particulars|parameters|components|पोषक\s*तत्व|પોષક\s*તત્વો)$/iu;
const nutritionCaption = /^nutrition(?:al)?\s+(?:information|facts|values?)[*#†‡^]*(?:\s*\(\s*approx(?:imate)?\.?\s+values?\s*\))?(?:\s*[:|]\s*|\s+|$)/iu;
const servingPreamble = /^(?:serve|serving|portion)\s+size\s*:\s*\d+(?:[.,]\d+)?\s*(?:gms?|grams?|g|ml|millilit(?:er|re)s?)\b\.?(?:[ \t]+per[ \t]+(?:serve|serving|portion)\b(?=\s*[|;,\n]\s*servings\s+per\b))?(?:\s*[|;,\n]\s*servings\s+per\s+(?:pack|package|container)\s*:\s*\d+(?:[.,]\d+)?)?(?:\s*[|;]\s*|\s+)/iu;

function matchesNutritionHeadings(quote: string, headings: string[]) {
  if (sameLabelText(quote, headings)) return true;
  // The printed serving declaration can sit beside or above the columns.
  // Its numbers are context only. The remaining headings must match exactly.
  const columns = quote.normalize('NFKC').replace(nutritionCaption, '').replace(servingPreamble, '');
  return sameLabelText(columns, headings);
}

function tableRows(raw: unknown, photo: number, fromProvider: boolean): Nutrient[] {
  const table = asRecord(raw);
  if (!table || !Array.isArray(table.headings) || !Array.isArray(table.rows)
      || table.headings.length > 16 || table.rows.length > 150) return [];
  let headings = table.headings.map((value) => readText(value, 200));
  const headingEvidence = fromProvider ? readText(table.headingEvidence, 3200) : undefined;
  if (fromProvider && (!refersToPhoto(table, photo) || !headings.length || headings.some((heading) => heading === undefined)
      || !headingEvidence || !isLabelEvidence(headingEvidence) || !matchesNutritionHeadings(headingEvidence, headings.map((heading) => heading ?? '')))) return [];
  if (headings.length >= 2 && headings[0] && labelColumnHeading.test(headings[0])
      && !table.rows.some((entry) => {
        const cells = asRecord(entry)?.cells;
        return Array.isArray(cells) && cells.length >= headings.length;
      })
      && table.rows.some((entry) => {
        const cells = asRecord(entry)?.cells;
        return Array.isArray(cells) && cells.length > 0 && cells.length <= headings.length - 1;
      })) {
    headings = headings.slice(1);
  }

  return table.rows.flatMap((entry): Nutrient[] => {
    const row = asRecord(entry);
    const originalName = readText(row?.label, 200);
    const rawSeparateUnit = readText(row?.unit, 40);
    if (!originalName || rawSeparateUnit === undefined || !Array.isArray(row?.cells)) return [];
    const amountColumns = headings.filter((heading) => heading !== undefined && !percentHeading.test(heading)).length;
    let cells = row.cells;
    if (cells.length < headings.length && amountColumns === 1
        && headings.slice(cells.length).every((heading) => heading !== undefined && percentHeading.test(heading))) {
      cells = [...cells, ...Array(headings.length - cells.length).fill('')];
    }
    if (cells.length !== headings.length) return [];
    const nameForParsing = fromProvider ? withoutFootnoteMarker(originalName) : originalName;
    const inline = embeddedQuantity(nameForParsing);
    const rowUnitMeta = printedRowUnit(nameForParsing);
    const sepRatio = rawSeparateUnit ? splitConcentrationUnit(rawSeparateUnit) : undefined;
    const separateUnit = sepRatio ? sepRatio.unit : rawSeparateUnit;
    const nameUnit = rowUnitMeta?.unit ?? (inline ? parseQuantity(inline.amount, '')?.unit : undefined) ?? '';
    if (nameUnit && separateUnit && canonicalMeasureUnit(nameUnit) !== canonicalMeasureUnit(separateUnit)) return [];

    const rowEvidence = fromProvider ? readText(row.evidence, 1800) : undefined;
    if (fromProvider) {
      const printedCells = cells.map((value) => readText(value, 80));
      if (!refersToPhoto(row, photo) || !rowEvidence || !isLabelEvidence(rowEvidence)
        || printedCells.some((value) => value === undefined)
        || (amountColumns > 1 && headings.some((heading, index) => heading !== undefined
          && !percentHeading.test(heading) && !printedCells[index]))) return [];
      const entries = printedCells.map((value, index) => {
        const heading = headings[index];
        if (heading && isReferencePercentage(heading) && (!value || isDashPlaceholder(value))) return null;
        return value ?? '';
      });
      const withSeparateUnit = sameLabelTextWithOptionalDashes(rowEvidence, [originalName, rawSeparateUnit, ...entries]);
      // The model can repeat a unit in its structured fields even when the label prints it once.
      const unitAlreadyInName = sameLabelText(nameUnit, [rawSeparateUnit]);
      if (!withSeparateUnit && !(unitAlreadyInName && sameLabelTextWithOptionalDashes(rowEvidence, [originalName, ...entries]))) {
        // A separate structured unit can follow its only amount in the printed row.
        const amountIndex = amountColumns === 1
          ? headings.findIndex((heading) => heading !== undefined && !percentHeading.test(heading)) : -1;
        const cell = entries[amountIndex];
        const amount = cell && parseAmount(cell);
        if (!rawSeparateUnit || !cell || !amount || amount.rest || !sameLabelText(cell, [amount.written])) return [];
        const quotedCells = entries.map((entry, index) => index === amountIndex ? `${cell} ${rawSeparateUnit}` : entry);
        if (!sameLabelTextWithOptionalDashes(rowEvidence, [originalName, ...quotedCells])) return [];
      }
    }

    const identity = nutrientIdentity(originalName, row.category, fromProvider);
    if (!identity) return [];
    const shared = { ...identity, originalName, photo };
    const quantities: Nutrient[] = [];
    const percentages: { rda: Percentage; evidence: string }[] = [];

    for (const [index, rawBasis] of headings.entries()) {
      const written = readText(cells[index], 80);
      const inlineAmount = amountColumns === 1 && rawBasis !== undefined && !percentHeading.test(rawBasis) ? inline?.amount : undefined;
      const cell = written || inlineAmount;
      if (rawBasis === undefined || !cell) continue;
      const basis = (!rawBasis || /^(?:amount|quantity|value|values)$/i.test(rawBasis)) && (rowUnitMeta?.basis || sepRatio?.basis)
        ? (rowUnitMeta?.basis ?? sepRatio!.basis!) : rawBasis;
      const evidence = (rowEvidence ? [basis, rowEvidence] : [basis, originalName, rawSeparateUnit && !rowUnitMeta && rawSeparateUnit, written])
        .filter(Boolean).join('\n');
      if (isReferencePercentage(rawBasis)) {
        const amount = parseReferencePercentage(cell);
        if (amount) {
          percentages.push({ rda: { heading: rawBasis, value: amount.value, operator: amount.operator, printedValue: cell }, evidence: [rawBasis, originalName, cell].join('\n') });
        }
      } else if (!basis || basisKind(normalized(basis))
          || /\bper\s+[\p{L}\p{N}]|^(?:amount|quantity|value|values)(?:\s*\(.*\))?$/iu.test(basis)
          || /(?:प्रति|પ્રતિ)\s+[\p{L}\p{N}]/u.test(basis)) {
        const columnUnitMeta = printedRowUnit(rawBasis);
        const columnUnit = columnUnitMeta?.unit ?? '';
        const rowUnit = nameUnit || separateUnit;
        const amount = parseQuantity(cell, rowUnit, columnUnit);
        if (fromProvider && amount && (
          !compatibleBasisHint(basis, rowUnitMeta?.basis) || !compatibleBasisHint(basis, sepRatio?.basis)
          || !compatibleBasisHint(basis, amount.basisHint) || (columnUnit
            && canonicalMeasureUnit(amount.unit) !== canonicalMeasureUnit(columnUnit))
          || (identity.id === 'energy' && !consistentDualEnergy(cell))
        )) continue;
        const hinted = inlineAmount && parseQuantity(inlineAmount, '');
        if (hinted && amount && (hinted.value !== amount.value || hinted.operator !== amount.operator)) continue;
        const resolvedBasis = (!basis && amount?.basisHint) ? amount.basisHint : basis;
        const finalEvidence = resolvedBasis !== basis ? [resolvedBasis, evidence].filter(Boolean).join('\n') : evidence;
        if (amount && (!fromProvider || plausibleProviderAmount(identity.id, amount, resolvedBasis)) && (amount.unit !== '%' || /\b(?:concentration|by weight|w\/w)\b/i.test(resolvedBasis))) {
          quantities.push({ ...shared, value: amount.value, operator: amount.operator, printedValue: amount.printedValue, unit: amount.unit, basis: resolvedBasis, evidence: finalEvidence });
        }
      }
    }

    for (const { rda, evidence } of percentages) {
      const target = attachedPercentage(rda.heading, quantities.filter(({ value }) => value !== null));
      if (target && !target.rda) {
        target.rda = rda;
        target.evidence += '\n' + evidence;
      } else {
        quantities.push({ ...shared, value: null, operator: null, printedValue: null, unit: null, rda, basis: rda.heading, evidence });
      }
    }
    return quantities;
  });
}

function statement(raw: unknown, photo: number, fromProvider: boolean): Nutrient | undefined {
  const item = asRecord(raw);
  const originalName = readText(item?.name, 200);
  const inline = originalName ? embeddedQuantity(fromProvider ? withoutFootnoteMarker(originalName) : originalName) : undefined;
  const value = readText(item?.amount, 80) || inline?.amount;
  const rawUnit = readText(item?.unit, 40) || (inline ? parseQuantity(inline.amount, '')?.unit : undefined);
  const rawBasis = readText(item?.basis, 200);
  const evidence = readText(item?.evidence, 4000);
  if (!item || !originalName || !value || !rawUnit || rawBasis === undefined || !evidence) return;
  if (fromProvider) {
    const amountText = parseAmount(value);
    if (!refersToPhoto(item, photo) || !isLabelEvidence(evidence) || !amountText
      || ![
        [originalName, value, amountText.rest ? '' : rawUnit, rawBasis],
        [originalName, rawUnit, value, rawBasis],
        [rawBasis, originalName, value, amountText.rest ? '' : rawUnit],
        [originalName, rawBasis, value, amountText.rest ? '' : rawUnit],
        ...(inline ? [[originalName, rawBasis]] : []),
      ].some((fields) => sameLabelText(evidence, fields))) return;
    const inlineAmount = inline && parseQuantity(inline.amount, '');
    if (inlineAmount && (inlineAmount.value !== amountText.value || inlineAmount.operator !== amountText.operator
      || canonicalMeasureUnit(inlineAmount.unit) !== canonicalMeasureUnit(rawUnit))) return;
  }
  if (percentHeading.test(evidence) && !/\b(?:concentration|by weight|w\/w)\b/i.test(evidence)) return;
  const identity = nutrientIdentity(originalName, item?.category, fromProvider);
  const unitMeta = splitConcentrationUnit(rawUnit);
  const unit = unitMeta ? unitMeta.unit : rawUnit;
  const basis = rawBasis || unitMeta?.basis || '';
  const amount = parseQuantity(value, unit);
  if (!identity || !amount || (fromProvider && (!compatibleBasisHint(basis, unitMeta?.basis) || !compatibleBasisHint(basis, amount.basisHint)
        || (identity.id === 'energy' && !consistentDualEnergy(value))
        || !plausibleProviderAmount(identity.id, amount, basis))) || (amount.unit === '%' && !/\b(?:concentration|by weight|w\/w)\b/i.test(evidence))
      || (rawBasis && !normalized(evidence).includes(normalized(rawBasis)))) return;
  const quote = rawBasis ? normalized(evidence).replaceAll(normalized(rawBasis), ' ') : normalized(evidence);
  if (!containsToken(quote, normalized(originalName), '\\p{L}\\p{N}')
      || !containsToken(quote, normalized(amount.printedValue), '\\d.,<>≤≥') || !containsToken(quote, normalized(unit), '\\p{L}')) return;
  const finalEvidence = basis !== rawBasis && !normalized(evidence).includes(normalized(basis)) ? `${basis}\n${evidence}` : evidence;
  return { ...identity, value: amount.value, operator: amount.operator, printedValue: amount.printedValue, unit: amount.unit, originalName, basis, photo, evidence: finalEvidence };
}

export function extractNutrients(raw: Record<string, unknown>, photo: number, fromProvider = false) {
  const tables = Array.isArray(raw.nutritionTables) ? raw.nutritionTables.slice(0, 12) : [];
  const statements = Array.isArray(raw.nutrientStatements) ? raw.nutrientStatements.slice(0, 150) : [];
  return tables.flatMap((table) => tableRows(table, photo, fromProvider)).concat(statements.flatMap((entry) => statement(entry, photo, fromProvider) ?? []));
}

function conflictDimension(entry: Nutrient) {
  if (entry.value === null) return '%';
  const unit = canonicalMeasureUnit(entry.unit);
  return entry.id === 'energy' && (unit === 'kj' || unit === 'kcal') ? 'energy' : unitScale(unit).dimension;
}

function compatibleEnergyReadings(group: Nutrient[]) {
  if (group[0]?.id !== 'energy') return false;
  const kcal = new Set<number>(), kj = new Set<number>();
  for (const entry of group) {
    if (entry.value === null || entry.operator !== '=') return false;
    const unit = canonicalMeasureUnit(entry.unit);
    if (unit === 'kcal') kcal.add(entry.value);
    else if (unit === 'kj') kj.add(entry.value);
    else return false;
  }
  return kcal.size === 1 && kj.size === 1 && equivalentEnergyUnits([...kcal][0]!, [...kj][0]!);
}

export function resolveNutrientConflicts(entries: Nutrient[]) {
  const keyed = entries.map((entry) => ({
    entry,
    // Without a printed basis, compare only within the same photo.
    key: JSON.stringify([entry.id, basisKey(entry.basis) || entry.photo, conflictDimension(entry)]),
  }));
  const energyGroups = new Map<string, Nutrient[]>();
  for (const { entry, key } of keyed) {
    if (conflictDimension(entry) !== 'energy') continue;
    const group = energyGroups.get(key) ?? [];
    group.push(entry);
    energyGroups.set(key, group);
  }
  const crossUnitDisputes = new Set<string>();
  for (const [key, readings] of energyGroups) {
    const units = new Set(readings.flatMap(({ unit }) => unit === null ? [] : [canonicalMeasureUnit(unit)]));
    // A disagreement in either unit puts every equivalent-unit reading on this basis in dispute.
    if (units.size > 1 && !compatibleEnergyReadings(readings)) crossUnitDisputes.add(key);
  }
  const groups = new Map<string, Nutrient[]>();
  for (const { entry, key } of keyed) {
    const id = conflictDimension(entry) === 'energy' && entry.unit && !crossUnitDisputes.has(key)
      ? JSON.stringify([key, canonicalMeasureUnit(entry.unit)]) : key;
    const group = groups.get(id) ?? [];
    group.push(entry);
    groups.set(id, group);
  }

  const nutrients: Nutrient[] = [];
  const nutrientConflicts: NutrientConflict[] = [];
  for (const group of groups.values()) {
    const distinct = new Set(group.map((entry) => entry.value === null ? [entry.rda.operator, entry.rda.value].join(':')
      : [entry.operator, conflictDimension(entry) === 'energy' ? canonicalMeasureUnit(entry.unit) : '',
        Number((entry.value * unitScale(entry.unit).scale).toPrecision(12))].join(':')));
    if (distinct.size > 1) nutrientConflicts.push({ sources: group });
    else nutrients.push(...group);
  }
  return { nutrients, nutrientConflicts };
}

export function isNutrient(value: unknown, validPhoto: (photo: unknown) => boolean): value is Nutrient {
  const item = asRecord(value);
  const name = readText(item?.originalName, 200);
  const evidence = readText(item?.evidence, 4000);
  const basis = readText(item?.basis, 200);
  if (!item || !name || !evidence || basis === undefined || !validPhoto(item.photo)
      || (item.capture !== undefined && item.capture !== 'nutrition_recovery')
      || !includesLabelText(evidence, [name]) || (basis && !includesLabelText(evidence, [basis]))) return false;
  const matchesIdentity = (identity: ReturnType<typeof nutrientIdentity>) => identity && (
    identity.id === item.id && identity.category === item.category && identity.normalizedName === item.normalizedName);
  // Previously saved photos can still carry the identity derived with the marker in the name.
  if (!matchesIdentity(nutrientIdentity(name, item.category, true)) && !matchesIdentity(nutrientIdentity(name, item.category))) return false;
  const rda = asRecord(item.rda);
  if (item.rda !== undefined) {
    const heading = readText(rda?.heading, 200);
    const printed = readText(rda?.printedValue, 80);
    const amount = printed && parseReferencePercentage(printed);
    if (!heading || !percentHeading.test(heading) || !amount
        || !normalized(evidence).includes(normalized(heading)) || rda?.value !== amount.value || rda.operator !== amount.operator) return false;
  }
  if (item.value === null) return !!rda && item.operator === null && item.printedValue === null && item.unit === null;
  const printed = readText(item.printedValue, 80);
  const unit = readText(item.unit, 40);
  const amount = printed && unit && parseQuantity(printed, unit);
  return !!amount && amount.value === item.value && amount.operator === item.operator;
}
