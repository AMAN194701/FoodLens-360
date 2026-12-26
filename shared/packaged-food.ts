import { declarationHeading, ingredientHeading, isPrecautionaryLabel, isScopedAllergenDeclaration, labelWord } from './allergen-language.ts';
import { barcodeDigits, isBarcode, matchProducts } from './product-match.ts';
import type { PhotoIdentity } from './product-match.ts';
import { asRecord, containsToken, normalized, readText } from './label-text.ts';
import { evidenceTextKey, includesLabelText, isLabelEvidence, refersToPhoto } from './label-evidence.ts';
import { enteredNutrient, extractNutrients, isNutrient, resolveNutrientConflicts } from './nutrients.ts';
import type { Nutrient, NutrientConflict } from './nutrients.ts';
import { canonicalMeasureUnit, enteredDecimal, saltToSodiumMg } from './nutrition-basis.ts';

export { asRecord } from './label-text.ts';

export const analysisPath = '/api/packaged-food/analyze';
export const maxPhotos = 5;
export const maxPhotoBytes = 2 * 1024 * 1024;

export const fieldLabels = {
  product_name: 'Product name',
  brand: 'Brand',
  variant: 'Variant',
  product_category: 'Product category',
  barcode: 'Barcode',
  serving_size: 'Serving size',
  ingredients: 'Ingredients',
  declared_allergens: 'Declared allergens',
  precautionary_allergens: 'Precautionary allergen statements',
  additives: 'Additives',
  mrp: 'MRP',
  package_weight: 'Package weight / net quantity',
  mfg_date: 'Manufacturing / packed date',
  expiry_date: 'Expiry / best-before / use-by',
  marketing_claims: 'Marketing claims',
  warnings: 'Warnings',
  preparation_instructions: 'Preparation instructions',
} as const;

type Field = keyof typeof fieldLabels;
export const relationships = ['same_product', 'different_products', 'uncertain'] as const;
export const qualities = ['readable', 'blurry', 'glare', 'cropped', 'unreadable'] as const;

export type Reading = {
  field: Field;
  value: string;
  unit: string;
  basis: string;
  evidence: string;
  photo?: number;
  allergenContext?: 'unassessed';
  claimContext?: { qualifiers: string[]; uncertain: boolean };
};

type Issue = { photo: number; quality: Exclude<(typeof qualities)[number], 'readable'> };
type Conflict = Pick<Reading, 'field' | 'basis' | 'unit'> & { sources: Reading[] };
type Readings = { readings: Reading[]; conflicts: Conflict[]; nutrients: Nutrient[]; nutrientConflicts: NutrientConflict[] };

export const manualBases = { hundred_g: 'Per 100 g', hundred_ml: 'Per 100 mL', serving: 'Per serving' } as const;
export type ManualNutrient = { name: string; amount: string; unit: string; unsure: boolean };
export type ManualLabel = {
  name: string; category: string; basis: keyof typeof manualBases;
  serving?: { amount: string; unit: 'g' | 'mL' };
  nutrients: ManualNutrient[]; ingredients: string;
  contains: string[]; mayContain: string[]; statementRead: boolean | null;
};
export type ManualAnalysis = Readings & { status: 'success'; source: 'manual'; manual: ManualLabel; issues: [];
  summaryOrder?: never; userConfirmed?: never; photoSources?: never; nutritionEvidenceRejected?: never };

export type Analysis =
  | ({ status: 'success'; source?: never; manual?: never; issues: Issue[]; summaryOrder?: string[]; userConfirmed?: boolean;
    photoSources?: { photo: number; readingCount: number; nutrientCount: number }[]; nutritionEvidenceRejected?: true } & Readings)
  | ManualAnalysis
  | { status: 'uncertain'; sources: ({ photo: number } & Readings)[]; issues: Issue[] }
  | { status: 'different_products' | 'unreadable'; issues: Issue[] };

const quantitativeFields = new Set<Field>(['mrp', 'package_weight', 'serving_size']);
const maxObservations = 150;
const foodCategoryCaption = /^(?:[\p{L}\p{M}-]+[ \t]+){0,5}(?:confectionery|chocolate|cand(?:y|ies)|biscuits?|cookies?|crackers?|cereals?|snacks?|beverages?|juices?|yoghurts?|yogurts?)\.[ \t\r\n]+/iu;

function isField(value: unknown): value is Field {
  return typeof value === 'string' && Object.hasOwn(fieldLabels, value);
}

function ingredientReading(raw: unknown, photo: number, fromProvider: boolean) {
  const block = readText(raw, 3500);
  if (!block || (fromProvider && !isLabelEvidence(block))) return;
  // Some packages print a food category directly before the ingredient heading.
  // Keep the full quote as evidence and require a marked heading after the caption.
  const caption = fromProvider ? foodCategoryCaption.exec(block)?.[0] : undefined;
  const label = caption ? block.slice(caption.length) : block;
  const heading = ingredientHeading.exec(label)?.[0];
  if (fromProvider && (!heading || (caption && !/[:：–-]$/u.test(heading.trim())))) return;
  const lines = label.split(/\n/);
  const section = lines.findIndex((line, index) => index > 0
    && (isPrecautionaryLabel(line) || (declarationHeading.test(line) && !/^contains\s+permitted/i.test(line.trim()))
      || /^\s*(?:nutrition(?:al)?\b|storage\b|पोषण|भंडारण|પોષણ|સંગ્રહ)/iu.test(line)));
  const value = (section < 0 ? label : lines.slice(0, section).join('\n')).replace(ingredientHeading, '').trim();
  if (!value) return;
  // Keep context from the exact block even when an adjacent warning is already a separate observation.
  return parseReading({ field: 'ingredients', value, unit: '', basis: '', evidence: block }, photo);
}

const insCode = /\bINS[\s-]*\d{3,4}[a-z]?\b(?:\s*\([ivx]+\))?/gi;

function explicitAdditives(ingredients: Reading, readings: Reading[]) {
  const normalizeCode = (code: string) => normalized(code).replace(/[\s-]/g, '');
  const declared = new Set(readings.filter(({ field }) => field === 'additives')
    .flatMap(({ value }) => [...value.matchAll(insCode)].map(([code]) => normalizeCode(code))));
  const additives: Reading[] = [];
  for (const [code] of ingredients.value.matchAll(insCode)) {
    const key = normalizeCode(code);
    if (declared.has(key)) continue;
    const reading = parseReading({ field: 'additives', value: code, evidence: ingredients.evidence, unit: '', basis: '' }, ingredients.photo);
    if (reading) {
      additives.push(reading);
      declared.add(key);
    }
  }
  return additives;
}

function parseReading(raw: unknown, photo: number | undefined, stored = false, fromProvider = false): Reading | undefined {
  const item = asRecord(raw);
  if (!item || !isField(item.field)) return;
  const { field } = item;
  const value = readText(item.value, 3500);
  const evidence = readText(item.evidence, 4000);
  const unit = readText(item.unit, 60);
  const printedBasis = readText(item.basis, 160);
  // Gemini can use "label" as a placeholder on product details with no serving basis.
  const basis = printedBasis?.toLowerCase() === 'label' ? '' : printedBasis;

  if (!value || !evidence || unit === undefined || basis === undefined) return;
  if (fromProvider && (photo === undefined || !refersToPhoto(item, photo)
      || [value, evidence, unit, basis].some((text) => !isLabelEvidence(text))
      || (field === 'precautionary_allergens' && !isPrecautionaryLabel(evidence)))) return;
  const quote = normalized(evidence);
  const heading = normalized(basis);
  if (heading && !quote.includes(heading)) return;

  const quantitative = quantitativeFields.has(field);
  const valueEvidence = quantitative && heading ? quote.replaceAll(heading, ' ') : quote;
  if (field === 'barcode') {
    if (!isBarcode(value) || !containsToken(barcodeDigits(quote), barcodeDigits(value), '\\d')) return;
  } else if (!containsToken(valueEvidence, normalized(value), quantitative ? '\\d.,' : stored ? '\\p{L}\\p{N}' : labelWord)) return;
  const unitCheck = unit && field === 'mrp' && /^(?:rs\.?|inr|₹)$/i.test(unit)
    ? /(?:₹|rs\.?|inr)/i.test(valueEvidence)
    : (!unit || containsToken(valueEvidence, normalized(unit), '\\p{L}'));
  if (!unitCheck) return;
  if (fromProvider && quantitative) {
    const currency = unit.toLowerCase() === 'inr' || /^rs\.?$/i.test(unit) || unit === '₹';
    const units = currency ? ['inr', 'rs', '₹'] : [unit];
    if (!/^(?:\d+(?:[.,]\d+)*|\.\d+)$/.test(value)
      || !units.some((token) => includesLabelText(valueEvidence, [value, token])
        || (field === 'mrp' && includesLabelText(valueEvidence, [token, value])))) return;
  }
  if (fromProvider && field === 'additives'
    && !/\b(?:ins\s*-?\s*\d{3,4}|e\s*\d{3,4}|additives?|preservatives?|emulsifiers?|rais(?:er|ing) agents?|colou?r(?:s|ing)?|sweeteners?|stabili[sz]ers?)\b|(?:योजक|परिरक्षक|ઉમેરણ|પરિરક્ષક)/iu.test(evidence)) return;
  if (quantitative && (!/\d/.test(value) || !unit)) return;
  if (field === 'mrp' && !/\bm\.?\s*r\.?\s*p\b|max(?:imum)?\.?\s*retail\s*price|अधिकतम खुदरा मूल्य|મહત્તમ છૂટક કિંમત/i.test(evidence)) return;
  if (field === 'expiry_date' && !/\b(?:exp(?:iry|iration|ires)?|best[\s-]+before|use[\s-]+by|b\.?\s*b\.?)\b/i.test(evidence)) return;
  if (field === 'mfg_date' && !/\b(?:mfg|mfd|pkd|manufactured|packed|date of (?:manufacture|packing))\b/i.test(evidence)) return;
  if (field === 'declared_allergens' && !stored && isPrecautionaryLabel(evidence)) return;
  const unassessedDeclaration = field === 'declared_allergens'
    && !(fromProvider ? isScopedAllergenDeclaration(evidence) : declarationHeading.test(evidence));

  if (field === 'marketing_claims' && /\b(?:not for (?:medicinal|medical|therapeutic) use|not intended to|not recommended for|not suitable for|not (?:a|to be used as a) substitute|warning|caution|may contain|allergen(?:s| information)?|keep out of reach|do not|consult (?:a |your )|store (?:in|at)|(?:serve|serving) suggestion|image (?:is )?for (?:representation|illustration)|for illustrative purposes)\b/i.test(value)) return;

  const context = asRecord(item.claimContext);
  const qualifiers = Array.isArray(context?.qualifiers) ? context.qualifiers.slice(0, 6)
    .map((item: unknown) => readText(item, 350))
    .filter((item): item is string => !!item && containsToken(quote, normalized(item), '\\p{L}\\p{N}')) : [];
  const claimContext = field === 'marketing_claims' && context
    ? { qualifiers: [...new Set(qualifiers)], uncertain: context.uncertain !== false
      || (fromProvider && (!Array.isArray(context.qualifiers) || context.qualifiers.length !== qualifiers.length)) }
    : undefined;
  return { field, value, unit, basis, evidence, photo, ...(unassessedDeclaration && {allergenContext:'unassessed'}), ...(claimContext && { claimContext }) };
}

/** Withhold mismatches. Keep unconfirmed photos separate even after user confirmation. */
export function normalizeAnalysis(raw: unknown, photoCount: number, fromProvider = false): Analysis {
  const batch = asRecord(raw);
  if (!batch || !Array.isArray(batch.photos) || batch.photos.length !== photoCount
      || !relationships.some((status) => status === batch.relationship)) {
    throw new Error('Invalid analysis envelope');
  }

  const issues: Issue[] = [];
  const photos: (PhotoIdentity & { nutrients: Nutrient[] })[] = [];
  const seen = new Set<number>();
  let multipleInFrame = false;
  let rejectedNutrition = false;
  const different = batch.relationship === 'different_products';

  for (const rawPhoto of batch.photos) {
    const item = asRecord(rawPhoto);
    const quality = qualities.find((option) => option === item?.quality);
    const match = relationships.find((option) => option === item?.match);
    if (!item || typeof item.photo !== 'number' || !Number.isInteger(item.photo)
        || item.photo < 1 || item.photo > photoCount || seen.has(item.photo) || !quality || !match
        || typeof item.identityEvidence !== 'string'
        || !Array.isArray(item.observations) || item.observations.length > maxObservations) {
      throw new Error('Invalid photo analysis');
    }
    seen.add(item.photo);
    if (item.multipleProducts === true || (photoCount === 1 && match === 'different_products')) multipleInFrame = true;
    const readings: Reading[] = [];
    const links: PhotoIdentity['links'] = [];
    if (Array.isArray(item.identityLinks) && item.identityLinks.length < photoCount) {
      for (const entry of item.identityLinks) {
        const link = asRecord(entry);
        const evidence = readText(link?.evidence, 300);
        if (typeof link?.photo === 'number' && Number.isInteger(link.photo) && link.photo >= 1
            && link.photo <= photoCount && link.photo !== item.photo && evidence
            && (!fromProvider || (isLabelEvidence(evidence) && evidenceTextKey(evidence).split(' ').length >= 3))) {
          links.push({ photo: link.photo, evidence });
        }
      }
    }
    if (quality !== 'readable') issues.push({ photo: item.photo, quality });
    if (fromProvider && quality === 'unreadable') {
      photos.push({ photo: item.photo, readings, links: [], nutrients: [] });
      continue;
    }
    const nutrients = extractNutrients(item, item.photo, fromProvider);
    if (fromProvider && !rejectedNutrition && !nutrients.some(({ value }) => value !== null)) {
      // Check whether the structured transcription attempted any numeric amounts.
      // Use only this diagnostic; the pre-evidence results never become readings.
      rejectedNutrition = extractNutrients(item, item.photo).some(({ value }) => value !== null);
    }
    let ingredients = ingredientReading(item.ingredientsEvidence, item.photo, fromProvider);
    for (const observation of item.observations) {
      const entry = asRecord(observation);
      const reading = parseReading(entry?.field === 'declared_allergens' && typeof entry.evidence === 'string' && isPrecautionaryLabel(entry.evidence)
        ? { ...entry, field: 'precautionary_allergens' } : observation, item.photo, false, fromProvider);
      if (fromProvider && reading?.field === 'ingredients') {
        ingredients ??= ingredientReading(reading.evidence, item.photo, true);
        continue;
      }
      if (reading && !(ingredients && reading.field === 'ingredients')) readings.push(reading);
    }
    if (ingredients) readings.push(ingredients, ...explicitAdditives(ingredients, readings));
    photos.push({ photo: item.photo, readings, links, nutrients });
  }

  // A model-supplied one-sided link alone does not justify combining two photos.
  // Compare against a snapshot so filtering cannot change later reciprocity checks.
  if (fromProvider) {
    const linksByPhoto = new Map(photos.map(({ photo, links }) => [photo, links]));
    for (const image of photos) {
      image.links = image.links.filter((link) => linksByPhoto.get(link.photo)?.some((reverse) =>
        reverse.photo === image.photo && evidenceTextKey(reverse.evidence) === evidenceTextKey(link.evidence)));
    }
  }
  const relationship = matchProducts(photos);
  if (relationship === 'different_products' || multipleInFrame || (photoCount === 1 && different)) {
    return { status: 'different_products', issues };
  }
  if (!photos.some(({ readings, nutrients }) => readings.length || nutrients.length)) return { status: 'unreadable', issues };
  if (relationship === 'uncertain' || batch.relationship !== 'same_product') {
    return {
      status: 'uncertain', issues,
      sources: photos.sort((left, right) => left.photo - right.photo)
        .map(({ photo, readings, nutrients }) => ({ photo, ...resolveConflicts(readings), ...resolveNutrientConflicts(nutrients) })),
    };
  }
  const merged = mergePhotoReadings(photos);
  return {
    status: 'success', issues,
    ...merged,
    ...(rejectedNutrition && !merged.nutrientConflicts.length && !merged.nutrients.some(({ value }) => value !== null)
      && { nutritionEvidenceRejected: true as const }),
  };
}

/** Merge readings and nutrients from multiple photos of the same product. */
function mergePhotoReadings(photos: (PhotoIdentity & { nutrients: Nutrient[] })[]) {
  const allReadings = photos.flatMap(({ readings }) => readings);
  const allNutrients = photos.flatMap(({ nutrients }) => nutrients);
  return {
    ...resolveConflicts(allReadings),
    ...resolveNutrientConflicts(allNutrients),
    photoSources: photos.map(({ photo, readings, nutrients }) => ({
      photo,
      readingCount: readings.length,
      nutrientCount: nutrients.length,
    })),
  };
}

/**
 * Create one unified 'success' analysis from user-confirmed uncertain sources.
 * Photo-level evidence is preserved on every reading/nutrient; genuinely
 * conflicting package values and nutrients stay in the conflict lists.
 */
export function confirmSamePackage(
  sources: Extract<Analysis, { status: 'uncertain' }>['sources'],
  issues: Issue[],
): Extract<Analysis, { status: 'success' }> {
  if (!sources.length) throw new Error('No sources to confirm');
  const readings = sources.flatMap((source) => source.readings);
  const nutrients = sources.flatMap((source) => source.nutrients);
  const merged = {
    ...resolveConflicts(readings),
    ...resolveNutrientConflicts(nutrients),
    photoSources: sources.map((source) => ({
      photo: source.photo,
      readingCount: source.readings.length,
      nutrientCount: source.nutrients.length,
    })),
  };
  return { status: 'success', issues, userConfirmed: true, ...merged };
}

const packageFields: Field[] = ['mrp', 'expiry_date', 'serving_size'];

function resolveConflicts(readings: Reading[]) {
  const groups = new Map<string, Reading[]>();
  for (const reading of readings) {
    if (!packageFields.includes(reading.field)) continue;
    const key = reading.field;
    const group = groups.get(key) ?? [];
    group.push(reading);
    groups.set(key, group);
  }

  const conflicts: Conflict[] = [];
  const disputed = new Set<Reading>();
  for (const group of groups.values()) {
    const first = group[0];
    if (!first || new Set(group.map(({ value, unit }) => normalized(`${value} ${unit}`))).size < 2) continue;
    conflicts.push({ field: first.field, basis: first.basis, unit: '', sources: group });
    group.forEach((reading) => disputed.add(reading));
  }

  return { conflicts, readings: readings.filter((reading) => !disputed.has(reading)) };
}

function enteredSelection(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length > 14 || new Set(value).size !== value.length) return;
  if (value.every((item) => typeof item === 'string' && /^[A-Za-z]+(?: [A-Za-z]+)*$/.test(item) && item.length <= 60)) return value;
}

export function analyzeManualLabel(input: unknown): ManualAnalysis | undefined {
  const raw = asRecord(input);
  if (!raw || typeof raw.basis !== 'string' || !Object.hasOwn(manualBases, raw.basis)
      || !Array.isArray(raw.nutrients) || raw.nutrients.length > 150
      || (raw.statementRead !== null && typeof raw.statementRead !== 'boolean')) return;
  const basis = raw.basis as keyof typeof manualBases;
  const name = readText(raw.name, 120);
  const category = readText(raw.category, 120);
  const ingredients = readText(raw.ingredients, 3500);
  const contains = enteredSelection(raw.contains);
  const mayContain = enteredSelection(raw.mayContain);
  if (name === undefined || category === undefined || ingredients === undefined || !contains || !mayContain) return;
  const readings: Reading[] = [];
  function add(field: Field, value: string, unit = '', evidence = value) {
    if (value) {
      const reading = parseReading({ field, value, unit, basis: '', evidence }, undefined);
      if (reading) readings.push(reading);
    }
  }
  let serving: ManualLabel['serving'];
  if (basis === 'serving') {
    const choice = asRecord(raw.serving);
    const entered = readText(choice?.amount, 60);
    const amount = entered && enteredDecimal(entered);
    if (!entered || !amount || !(Number(amount) > 0) || !Number.isFinite(Number(amount))
        || (choice?.unit !== 'g' && choice?.unit !== 'mL')) return;
    serving = { amount: entered, unit: choice.unit };
    add('serving_size', amount, serving.unit, `Serving size: ${amount} ${serving.unit}`);
  } else if (raw.serving !== undefined) return;

  add('product_name', name);
  add('product_category', category);
  add('ingredients', ingredients);
  const ingredient = readings.find(({ field }) => field === 'ingredients');
  if (ingredient) readings.push(...explicitAdditives(ingredient, readings));
  if (contains.length) add('declared_allergens', contains.join(', '), '', `Contains: ${contains.join(', ')}`);
  if (mayContain.length) add('precautionary_allergens', mayContain.join(', '), '', `May contain: ${mayContain.join(', ')}`);

  const entered: ManualNutrient[] = [];
  const amounts: Nutrient[] = [];
  for (const item of raw.nutrients) {
    const row = asRecord(item);
    const nutrient = readText(row?.name, 200);
    const amount = readText(row?.amount, 80);
    const unit = readText(row?.unit, 40);
    if (!nutrient || amount === undefined || unit === undefined || typeof row?.unsure !== 'boolean') return;
    const quantity = amount ? enteredNutrient(nutrient, amount, unit, manualBases[basis]) : undefined;
    if (amount && !quantity || !amount && !row.unsure) return;
    entered.push({ name: nutrient, amount, unit, unsure: row.unsure });
    if (quantity && !row.unsure) amounts.push(quantity);
  }
  if (!entered.length && !ingredients && !contains.length && !mayContain.length) return;

  const usable = amounts.filter((item) => item.id !== 'energy' || canonicalMeasureUnit(item.unit ?? '') !== 'kj'
    || !amounts.some((other) => other.id === 'energy' && canonicalMeasureUnit(other.unit ?? '') === 'kcal'));
  const salt = usable.filter((item) => item.id === 'label:salt' && item.value !== null && item.unit === 'g');
  if (salt.length === 1 && !usable.some(({ id }) => id === 'sodium')) {
    const entry = salt[0];
    if (entry && entry.value !== null) {
      const sodium = saltToSodiumMg(entry.value);
      const bound = entry.operator === '=' ? '' : entry.operator;
      const amount = sodium.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 12 });
      const converted = enteredNutrient('Sodium', `${bound}${amount}`, 'mg', manualBases[basis]);
      if (converted) usable.push({ ...converted, evidence: entry.evidence, derivedFrom: 'entered_salt' });
    }
  }
  return { status: 'success', source: 'manual', issues: [], readings, conflicts: [], ...resolveNutrientConflicts(usable),
    manual: { name, category, basis, ...(serving && { serving }), nutrients: entered, ingredients, contains, mayContain, statementRead: raw.statementRead } };
}

// Compare a stored manual record with a fresh normalization of its original
// inputs. JSON storage may omit undefined fields or reorder object properties.
function sameJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) || Array.isArray(right)) return Array.isArray(left) && Array.isArray(right)
    && left.length === right.length && left.every((value, index) => sameJson(value, right[index]));
  const a = asRecord(left), b = asRecord(right);
  if (!a || !b) return false;
  const keys = Object.keys(a).filter((key) => a[key] !== undefined);
  return keys.length === Object.keys(b).filter((key) => b[key] !== undefined).length
    && keys.every((key) => Object.hasOwn(b, key) && sameJson(a[key], b[key]));
}

export function isAnalysis(value: unknown, photoCount = maxPhotos): value is Analysis {
  const photoRef = (entry: unknown): entry is number => validPhoto(entry) && entry <= photoCount;
  const result = asRecord(value);
  if (result?.source === 'manual') {
    const expected = analyzeManualLabel(result.manual);
    return !!expected && sameJson(result, expected);
  }
  if (result?.source !== undefined || result?.manual !== undefined) return false;
  if (!Number.isInteger(photoCount) || photoCount < 1 || photoCount > maxPhotos
    || !result || !Array.isArray(result.issues) || !result.issues.every((entry: unknown) => {
    const issue = asRecord(entry);
    return photoRef(issue?.photo) && qualities.slice(1).some((quality) => quality === issue?.quality);
  })) return false;
  if (result.status === 'different_products' || result.status === 'unreadable') return true;
  if (result.status === 'success') return validReadings(result, photoRef)
    && (result.nutritionEvidenceRejected === undefined || (result.nutritionEvidenceRejected === true
      && Array.isArray(result.nutrients) && result.nutrients.every((entry) => asRecord(entry)?.value === null)
      && Array.isArray(result.nutrientConflicts) && result.nutrientConflicts.length === 0))
    && (result.userConfirmed === undefined || typeof result.userConfirmed === 'boolean')
    && (result.photoSources === undefined || (Array.isArray(result.photoSources) && result.photoSources.every((entry: unknown) => {
      const source = asRecord(entry);
      return photoRef(source?.photo) && typeof source?.readingCount === 'number' && typeof source?.nutrientCount === 'number';
    })))
    && (result.summaryOrder === undefined || (Array.isArray(result.summaryOrder) && result.summaryOrder.length <= 12
      && result.summaryOrder.every((id) => typeof id === 'string' && /^amount-\d{1,5}$/.test(id))));
  if (result.status !== 'uncertain' || !Array.isArray(result.sources) || !result.sources.length || result.sources.length > maxPhotos) return false;
  const seen = new Set<number>();
  return result.sources.every((entry: unknown) => {
    const source = asRecord(entry);
    if (!photoRef(source?.photo) || seen.has(source.photo)) return false;
    seen.add(source.photo);
    return validReadings(source, photoRef, source.photo);
  });
}

function validPhoto(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= maxPhotos;
}

function validReadings(result: Record<string, unknown>, photoRef: (entry: unknown) => entry is number, photo?: number) {
  const validReading = (entry: unknown) => {
    const reading = asRecord(entry);
    return reading && photoRef(reading.photo) && (photo === undefined || reading.photo === photo)
      && (() => {
        const parsed = parseReading(reading, reading.photo, true);
        if (!parsed || (reading.allergenContext !== undefined && (reading.allergenContext !== 'unassessed'
          || parsed.field !== 'declared_allergens'))) return false;
        const context = asRecord(reading.claimContext);
        return reading.claimContext === undefined || (!!parsed.claimContext && !!context
          && typeof context.uncertain === 'boolean' && context.uncertain === parsed.claimContext.uncertain
          && Array.isArray(context.qualifiers) && context.qualifiers.length === parsed.claimContext.qualifiers.length
          && context.qualifiers.every((text, index) => text === parsed.claimContext?.qualifiers[index]));
      })();
  };
  const validNutrient = (entry: unknown) => isNutrient(entry, (source) => photoRef(source) && (photo === undefined || source === photo));
  return Array.isArray(result.nutrients) && result.nutrients.every(validNutrient)
    && Array.isArray(result.nutrientConflicts) && result.nutrientConflicts.every((entry: unknown) => {
      const conflict = asRecord(entry);
      return Array.isArray(conflict?.sources) && conflict.sources.length > 1 && conflict.sources.every(validNutrient);
    })
    && Array.isArray(result.readings) && result.readings.every(validReading)
    && Array.isArray(result.conflicts) && result.conflicts.every((entry: unknown) => {
      const conflict = asRecord(entry);
      return isField(conflict?.field) && typeof conflict?.basis === 'string' && typeof conflict.unit === 'string'
        && Array.isArray(conflict.sources) && conflict.sources.length > 1 && conflict.sources.every(validReading);
    });
}
