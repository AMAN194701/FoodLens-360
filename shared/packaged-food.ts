import { declarationHeading, ingredientHeading, isPrecautionaryLabel, labelWord } from './allergen-language.ts';
import { barcodeDigits, isBarcode, matchProducts } from './product-match.ts';
import type { PhotoIdentity } from './product-match.ts';
import { asRecord, containsToken, normalized, readText } from './label-text.ts';
import { extractNutrients, isNutrient, resolveNutrientConflicts } from './nutrients.ts';
import type { Nutrient, NutrientConflict } from './nutrients.ts';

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
  photo: number;
  allergenContext?: 'unassessed';
  claimContext?: { qualifiers: string[]; uncertain: boolean };
};

type Issue = { photo: number; quality: Exclude<(typeof qualities)[number], 'readable'> };
type Conflict = Pick<Reading, 'field' | 'basis' | 'unit'> & { sources: Reading[] };
type Readings = { readings: Reading[]; conflicts: Conflict[]; nutrients: Nutrient[]; nutrientConflicts: NutrientConflict[] };

export type Analysis =
  | ({ status: 'success'; issues: Issue[]; summaryOrder?: string[]; userConfirmed?: boolean; photoSources?: { photo: number; readingCount: number; nutrientCount: number }[] } & Readings)
  | { status: 'uncertain'; sources: ({ photo: number } & Readings)[]; issues: Issue[] }
  | { status: 'different_products' | 'unreadable'; issues: Issue[] };

const quantitativeFields = new Set<Field>(['mrp', 'package_weight', 'serving_size']);
const maxObservations = 150;

function isField(value: unknown): value is Field {
  return typeof value === 'string' && Object.hasOwn(fieldLabels, value);
}

function ingredientReading(raw: unknown, photo: number) {
  const block = readText(raw, 3500);
  if (!block) return;
  const lines = block.split(/\n/);
  const section = lines.findIndex((line, index) => index > 0
    && (isPrecautionaryLabel(line) || (declarationHeading.test(line) && !/^contains\s+permitted/i.test(line.trim()))
      || /^\s*(?:nutrition(?:al)?\b|storage\b|पोषण|भंडारण|પોષણ|સંગ્રહ)/iu.test(line)));
  const value = (section < 0 ? block : lines.slice(0, section).join('\n')).replace(ingredientHeading, '').trim();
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

function parseReading(raw: unknown, photo: number, stored = false): Reading | undefined {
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
  if (quantitative && (!/\d/.test(value) || !unit)) return;
  if (field === 'mrp' && !/\bm\.?\s*r\.?\s*p\b|max(?:imum)?\.?\s*retail\s*price|अधिकतम खुदरा मूल्य|મહત્તમ છૂટક કિંમત/i.test(evidence)) return;
  if (field === 'expiry_date' && !/\b(?:exp(?:iry|iration|ires)?|best[\s-]+before|use[\s-]+by|b\.?\s*b\.?)\b/i.test(evidence)) return;
  if (field === 'mfg_date' && !/\b(?:mfg|mfd|pkd|manufactured|packed|date of (?:manufacture|packing))\b/i.test(evidence)) return;
  if (field === 'declared_allergens' && !stored && isPrecautionaryLabel(evidence)) return;
  const unassessedDeclaration = field === 'declared_allergens' && !declarationHeading.test(evidence);

  if (field === 'marketing_claims' && /\b(?:not for (?:medicinal|medical|therapeutic) use|not intended to|not recommended for|not suitable for|not (?:a|to be used as a) substitute|warning|caution|may contain|allergen(?:s| information)?|keep out of reach|do not|consult (?:a |your )|store (?:in|at)|(?:serve|serving) suggestion|image (?:is )?for (?:representation|illustration)|for illustrative purposes)\b/i.test(value)) return;

  const context = asRecord(item.claimContext);
  const qualifiers = Array.isArray(context?.qualifiers) ? context.qualifiers.slice(0, 6)
    .map((item: unknown) => readText(item, 350))
    .filter((item): item is string => !!item && containsToken(quote, normalized(item), '\\p{L}\\p{N}')) : [];
  const claimContext = field === 'marketing_claims' && context
    ? { qualifiers: [...new Set(qualifiers)], uncertain: context.uncertain !== false }
    : undefined;
  return { field, value, unit, basis, evidence, photo, ...(unassessedDeclaration && {allergenContext:'unassessed'}), ...(claimContext && { claimContext }) };
}

/** Withhold mismatches. Keep unconfirmed photos separate even after user confirmation. */
export function normalizeAnalysis(raw: unknown, photoCount: number): Analysis {
  const batch = asRecord(raw);
  if (!batch || !Array.isArray(batch.photos) || batch.photos.length !== photoCount
      || !relationships.some((status) => status === batch.relationship)) {
    throw new Error('Invalid analysis envelope');
  }

  const issues: Issue[] = [];
  const photos: (PhotoIdentity & { nutrients: Nutrient[] })[] = [];
  const seen = new Set<number>();
  let multipleInFrame = false;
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
            && link.photo <= photoCount && link.photo !== item.photo && evidence) {
          links.push({ photo: link.photo, evidence });
        }
      }
    }
    if (quality !== 'readable') issues.push({ photo: item.photo, quality });
    const nutrients = extractNutrients(item, item.photo);
    const ingredients = ingredientReading(item.ingredientsEvidence, item.photo);
    for (const observation of item.observations) {
      const entry = asRecord(observation);
      const reading = parseReading(entry?.field === 'declared_allergens' && typeof entry.evidence === 'string' && isPrecautionaryLabel(entry.evidence)
        ? { ...entry, field: 'precautionary_allergens' } : observation, item.photo);
      if (reading && !(ingredients && reading.field === 'ingredients')) readings.push(reading);
    }
    if (ingredients) readings.push(ingredients, ...explicitAdditives(ingredients, readings));
    photos.push({ photo: item.photo, readings, links, nutrients });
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

export function isAnalysis(value: unknown): value is Analysis {
  const result = asRecord(value);
  if (!result || !Array.isArray(result.issues) || !result.issues.every((entry: unknown) => {
    const issue = asRecord(entry);
    return validPhoto(issue?.photo) && qualities.slice(1).some((quality) => quality === issue?.quality);
  })) return false;
  if (result.status === 'different_products' || result.status === 'unreadable') return true;
  if (result.status === 'success') return validReadings(result)
    && (result.userConfirmed === undefined || typeof result.userConfirmed === 'boolean')
    && (result.photoSources === undefined || (Array.isArray(result.photoSources) && result.photoSources.every((entry: unknown) => {
      const source = asRecord(entry);
      return validPhoto(source?.photo) && typeof source?.readingCount === 'number' && typeof source?.nutrientCount === 'number';
    })))
    && (result.summaryOrder === undefined || (Array.isArray(result.summaryOrder) && result.summaryOrder.length <= 12
      && result.summaryOrder.every((id) => typeof id === 'string' && /^amount-\d{1,5}$/.test(id))));
  if (result.status !== 'uncertain' || !Array.isArray(result.sources) || !result.sources.length || result.sources.length > maxPhotos) return false;
  const seen = new Set<number>();
  return result.sources.every((entry: unknown) => {
    const source = asRecord(entry);
    if (!validPhoto(source?.photo) || seen.has(source.photo)) return false;
    seen.add(source.photo);
    return validReadings(source, source.photo);
  });
}

function validPhoto(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= maxPhotos;
}

function validReadings(result: Record<string, unknown>, photo?: number) {
  const validReading = (entry: unknown) => {
    const reading = asRecord(entry);
    return reading && validPhoto(reading.photo) && (photo === undefined || reading.photo === photo)
      && (() => {
        const parsed = parseReading(reading, reading.photo, true);
        if (!parsed || (reading.allergenContext!==undefined && reading.allergenContext!==parsed.allergenContext)) return false;
        const context = asRecord(reading.claimContext);
        return reading.claimContext === undefined || (!!parsed.claimContext && !!context
          && typeof context.uncertain === 'boolean' && context.uncertain === parsed.claimContext.uncertain
          && Array.isArray(context.qualifiers) && context.qualifiers.length === parsed.claimContext.qualifiers.length
          && context.qualifiers.every((text, index) => text === parsed.claimContext?.qualifiers[index]));
      })();
  };
  const validNutrient = (entry: unknown) => isNutrient(entry, (source) => validPhoto(source) && (photo === undefined || source === photo));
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
