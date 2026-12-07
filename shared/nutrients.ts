import { canonicalMeasureUnit, comparableBasis, nutritionBasisKey as basisKey } from './nutrition-basis.ts';
import { asRecord, containsToken, normalized, readText } from './label-text.ts';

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
  photo: number;
  evidence: string;
  rda?: Percentage;
} & ({ value: number; operator: Operator; printedValue: string; unit: string }
  | { value: null; operator: null; printedValue: null; unit: null; rda: Percentage });

export type NutrientConflict = { sources: Nutrient[] };

const aliases: Record<string, [string, string, Category]> = {
  calories: ['energy', 'Energy', 'energy'],
  'energy value': ['energy', 'Energy', 'energy'],
  'total energy': ['energy', 'Energy', 'energy'],
  proteins: ['protein', 'Protein', 'macronutrients'],
  'total carb': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'total carbs': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  carb: ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  carbs: ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'sat fat': ['saturated_fat', 'Saturated fat', 'fatty_acids'],
  'diet fibre': ['fibre', 'Fibre', 'macronutrients'],
  'diet fiber': ['fibre', 'Fibre', 'macronutrients'],
  carbohydrate: ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'total carbohydrate': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'total carbohydrates': ['carbohydrates', 'Carbohydrates', 'macronutrients'],
  'total fat': ['fat', 'Fat', 'macronutrients'],
  'total sugar': ['sugars', 'Total sugars', 'macronutrients'],
  'total sugars': ['sugars', 'Total sugars', 'macronutrients'],
  sugar: ['sugars', 'Total sugars', 'macronutrients'],
  'added sugar': ['added_sugars', 'Added sugars', 'macronutrients'],
  fiber: ['fibre', 'Fibre', 'macronutrients'],
  'dietary fiber': ['fibre', 'Fibre', 'macronutrients'],
  'dietary fibre': ['fibre', 'Fibre', 'macronutrients'],
  'saturated fatty acids': ['saturated_fat', 'Saturated fat', 'fatty_acids'],
  'trans fatty acids': ['trans_fat', 'Trans fat', 'fatty_acids'],
};
const knownNames: Record<string, Category> = {
  energy: 'energy',
  protein: 'macronutrients', carbohydrates: 'macronutrients', fat: 'macronutrients',
  sugars: 'macronutrients', 'added sugars': 'macronutrients', fibre: 'macronutrients',
  calcium: 'minerals', iron: 'minerals', magnesium: 'minerals', potassium: 'minerals',
  sodium: 'minerals', zinc: 'minerals', iodine: 'minerals', selenium: 'minerals', phosphorus: 'minerals',
  'saturated fat': 'fatty_acids', 'trans fat': 'fatty_acids', cholesterol: 'other',
  biotin: 'vitamins', folate: 'vitamins', riboflavin: 'vitamins', niacin: 'vitamins', thiamine: 'vitamins',
};

const percentHeading = /%|\b(?:r\.?\s*d\.?\s*a|d\.?\s*v|daily value|reference intake|recommended (?:dietary|daily) allowance|percent(?:age)?)\b/i;
const unitPattern = /^(?:%|[\p{L}µμ][\p{L}\p{N}µμ./%-]*(?:\s+[\p{L}µμ][\p{L}\p{N}µμ./%-]*){0,3})$/u;
const attachedUnit = /\s*(?:\(([^()]+)\)|\[([^\[\]]+)\]|\/\s*([a-zµμ]+))\s*$/iu;
const rowUnitPattern = /^(?:[kµμu]?g|gms?\.?|grams?|mg|mcg|kj|kcal|cal|iu|cfu|mmol|mol|meq|re|rae|dfe|ne|mg ne|µg re|μg re)$/iu;
const amountStart = /^(<=|>=|[<>=≤≥~≈])?\s*((?:\d+(?:[.,]\d+)*|\.\d+)(?:e[+-]?\d+)?)(.*)$/iu;
const operators: Record<string, Operator> = { '<=': '≤', '>=': '≥', '~': '≈', '=': '=', '<': '<', '>': '>', '≤': '≤', '≥': '≥', '≈': '≈' };

function category(value: unknown): Category | undefined {
  return typeof value === 'string' && Object.hasOwn(nutrientCategories, value) ? value as Category : undefined;
}

function printedRowUnit(label: string) {
  const match = attachedUnit.exec(label);
  const unit = match?.[1] ?? match?.[2] ?? match?.[3];
  return match && unit && rowUnitPattern.test(unit) ? { unit, offset: match.index } : undefined;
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

function nutrientIdentity(name: string, suggested: unknown) {
  const bare = cleanNutrientName(name);
  const key = normalized(bare).replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
  const slug = key.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '');
  if (!slug || !/\p{L}/u.test(slug)) return;
  const alias = Object.hasOwn(aliases, key) ? aliases[key] : undefined;
  if (alias) return { id: alias[0], normalizedName: alias[1], category: alias[2] };
  const known = Object.hasOwn(knownNames, key) ? knownNames[key]
    : /^vitamin\s+[a-z]\d?\b/i.test(key) ? 'vitamins' : undefined;
  return { id: known ? slug : `label:${slug}`, normalizedName: known ? bare : null, category: known ?? category(suggested) ?? 'other' };
}

function parseAmount(text: string) {
  const match = amountStart.exec(text.trim());
  if (!match?.[2]) return;
  const [, sign, written, tail] = match;
  const decimal = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(written) && !written.startsWith('0,')
    ? written.replaceAll(',', '') : written.replace(',', '.');
  const value = Number(decimal);
  const operator = operators[sign ?? '='];
  if (!operator || !Number.isFinite(value) || value < 0) return;
  const rest = tail?.trim() ?? '';
  return { value, operator, rest };
}

function parseQuantity(cell: string, rowUnit: string) {
  const amount = parseAmount(cell);
  if (!amount) return;
  const unit = amount.rest ? cell.slice(-amount.rest.length) : rowUnit;
  if (!unitPattern.test(unit) || /^(?:unknown|none|n\/a)$/i.test(unit)
      || (amount.rest && rowUnit && canonicalMeasureUnit(unit) !== canonicalMeasureUnit(rowUnit))) return;
  const printedValue = amount.rest ? cell.slice(0, -amount.rest.length).trim() : cell;
  return { value: amount.value, operator: amount.operator, printedValue, unit };
}

function basisKind(text: string) {
  if (comparableBasis(text)) return comparableBasis(text) === 'serving' ? 'serving' : 'hundred';
  if (/\b100\s*(g|m[lℓ])\b/u.test(text)) return 'hundred';
  if (/\bserv(?:e|ing)\b|\bportion\b/u.test(text)) return 'serving';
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

function tableRows(raw: unknown, photo: number): Nutrient[] {
  const table = asRecord(raw);
  if (!table || !Array.isArray(table.headings) || !Array.isArray(table.rows)
      || table.headings.length > 16 || table.rows.length > 150) return [];
  const headings = table.headings.map((value) => readText(value, 200));

  return table.rows.flatMap((entry): Nutrient[] => {
    const row = asRecord(entry);
    const originalName = readText(row?.label, 200);
    const separateUnit = readText(row?.unit, 40);
    if (!originalName || separateUnit === undefined || !Array.isArray(row?.cells) || row.cells.length !== headings.length) return [];
    const cells = row.cells;
    const identity = nutrientIdentity(originalName, row.category);
    if (!identity) return [];
    const inline = embeddedQuantity(originalName);
    const nameUnit = printedRowUnit(originalName)?.unit ?? (inline ? parseQuantity(inline.amount, '')?.unit : undefined) ?? '';
    const amountColumns = headings.filter((heading) => heading !== undefined && !percentHeading.test(heading)).length;
    if (nameUnit && separateUnit && normalized(nameUnit) !== normalized(separateUnit)) return [];
    const shared = { ...identity, originalName, photo };
    const quantities: Nutrient[] = [];
    const percentages: { rda: Percentage; evidence: string }[] = [];

    for (const [index, basis] of headings.entries()) {
      const written = readText(cells[index], 80);
      const inlineAmount = amountColumns === 1 && basis !== undefined && !percentHeading.test(basis) ? inline?.amount : undefined;
      const cell = written || inlineAmount;
      if (basis === undefined || !cell) continue;
      const evidence = [basis, originalName, separateUnit && !printedRowUnit(originalName) && separateUnit, written].filter(Boolean).join('\n');
      if (percentHeading.test(basis)) {
        const amount = parseAmount(cell);
        if (amount && (!amount.rest || amount.rest === '%')) {
          percentages.push({ rda: { heading: basis, value: amount.value, operator: amount.operator, printedValue: cell }, evidence: [basis, originalName, cell].join('\n') });
        }
      } else if (!basis || basisKind(normalized(basis))
          || /\bper\s+[\p{L}\p{N}]|^(?:amount|quantity|value)(?:\s*\(.*\))?$/iu.test(basis)) {
        const columnUnit = printedRowUnit(basis)?.unit ?? '';
        const rowUnit = nameUnit || separateUnit;
        if (columnUnit && rowUnit && normalized(columnUnit) !== normalized(rowUnit)) continue;
        const amount = parseQuantity(cell, rowUnit || columnUnit);
        const hinted = inlineAmount && parseQuantity(inlineAmount, '');
        if (hinted && amount && (hinted.value !== amount.value || hinted.operator !== amount.operator)) continue;
        if (amount && (amount.unit !== '%' || /\b(?:concentration|by weight|w\/w)\b/i.test(basis))) quantities.push({ ...shared, ...amount, basis, evidence });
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

function statement(raw: unknown, photo: number): Nutrient | undefined {
  const item = asRecord(raw);
  const originalName = readText(item?.name, 200);
  const inline = originalName ? embeddedQuantity(originalName) : undefined;
  const value = readText(item?.amount, 80) || inline?.amount;
  const unit = readText(item?.unit, 40) || (inline ? parseQuantity(inline.amount, '')?.unit : undefined);
  const basis = readText(item?.basis, 200);
  const evidence = readText(item?.evidence, 4000);
  if (!originalName || !value || !unit || basis === undefined || !evidence || percentHeading.test(evidence)) return;
  const identity = nutrientIdentity(originalName, item?.category);
  const amount = parseQuantity(value, unit);
  if (!identity || !amount || amount.unit === '%' || (basis && !normalized(evidence).includes(normalized(basis)))) return;
  const quote = basis ? normalized(evidence).replaceAll(normalized(basis), ' ') : normalized(evidence);
  if (!containsToken(quote, normalized(originalName), '\\p{L}\\p{N}')
      || !containsToken(quote, normalized(amount.printedValue), '\\d.,<>≤≥') || !containsToken(quote, normalized(unit), '\\p{L}')) return;
  return { ...identity, ...amount, originalName, basis, photo, evidence };
}

export function extractNutrients(raw: Record<string, unknown>, photo: number) {
  const tables = Array.isArray(raw.nutritionTables) ? raw.nutritionTables.slice(0, 12) : [];
  const statements = Array.isArray(raw.nutrientStatements) ? raw.nutrientStatements.slice(0, 150) : [];
  return tables.flatMap((table) => tableRows(table, photo)).concat(statements.flatMap((entry) => statement(entry, photo) ?? []));
}

export function resolveNutrientConflicts(entries: Nutrient[]) {
  const groups = new Map<string, Nutrient[]>();
  for (const entry of entries) {
    // Without a printed amount basis, readings from separate photos aren't comparable.
    const key = JSON.stringify([entry.id, basisKey(entry.basis) || entry.photo,
      entry.unit === null ? '%' : canonicalMeasureUnit(entry.unit)]);
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }
  const nutrients: Nutrient[] = [];
  const nutrientConflicts: NutrientConflict[] = [];
  for (const group of groups.values()) {
    const distinct = new Set(group.map((entry) => entry.value === null ? [entry.rda.operator, entry.rda.value].join(':') : [entry.operator, entry.value].join(':')));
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
  const identity = name && nutrientIdentity(name, item?.category);
  if (!item || !identity || identity.id !== item.id || identity.category !== item.category
      || identity.normalizedName !== item.normalizedName || !name || !evidence || basis === undefined || !validPhoto(item.photo)
      || !normalized(evidence).includes(normalized(name)) || (basis && !normalized(evidence).includes(normalized(basis)))) return false;
  const rda = asRecord(item.rda);
  if (item.rda !== undefined) {
    const heading = readText(rda?.heading, 200);
    const printed = readText(rda?.printedValue, 80);
    const amount = printed && parseAmount(printed);
    if (!heading || !percentHeading.test(heading) || !amount || (amount.rest && amount.rest !== '%')
        || !normalized(evidence).includes(normalized(heading)) || rda?.value !== amount.value || rda.operator !== amount.operator) return false;
  }
  if (item.value === null) return !!rda && item.operator === null && item.printedValue === null && item.unit === null;
  const printed = readText(item.printedValue, 80);
  const unit = readText(item.unit, 40);
  const amount = printed && unit && parseQuantity(printed, unit);
  return !!amount && amount.value === item.value && amount.operator === item.operator;
}
