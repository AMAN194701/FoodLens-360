import type { Reading } from './packaged-food.ts';

export type WarningCategory =
  | 'allergen'
  | 'consumption_age'
  | 'pregnancy_lactation'
  | 'preparation_storage'
  | 'commercial_export'
  | 'administrative'
  | 'unclassified';

export type ClassifiedWarning = {
  category: WarningCategory;
  label: string;
  blocksRecommendation: boolean;
  blocksOptimization: boolean;
  reading: Reading;
};

const safetyCue = /\b(?:allerg(?:en|y|ic)|may contain|traces?|consume|consumption|children|child|infant|bab(?:y|ies)|pregnant|pregnancy|lactat\w*|breastfeed\w*|medicinal|medical|therapeutic|physician|doctor|consult|dosage|dose|exceed|daily usage|laxative|phenylketonur\w*|pku|diabet\w*|hypertens\w*|kidney|renal|not suitable|not recommended|caution|hazard|chok(?:e|ing)|seal is broken|tamper|boil|dilut\w*|reconstitut\w*|contaminat\w*|do not eat|do not drink|inedible|toxic|poison)\b/i;

const allergenCue = /\b(?:allerg(?:en|y|ic)|may contain|traces? of|cross[- ]?contact|phenylketonur\w*|pku)\b/i;
const pregnancyCue = /\b(?:pregnant|pregnancy|lactat\w*|nursing mothers?|breastfeed\w*)\b/i;
const consumptionAgeCue = /\b(?:not recommended for children|not for (?:medicinal|medical|therapeutic) use|children|infant|bab(?:y|ies)|consult (?:a |your )?(?:doctor|physician|healthcare)|medical supervision|daily usage|exceed|dosage|dose|not suitable for|laxative|polyols)\b/i;
const prepStorageCue = /\b(?:seal is broken|tamper|consume immediately|once opened|boil|reconstitut\w*|store in|refrigerat\w*|keep out of reach)\b/i;
const commercialExportCue = /\b(?:commercial export|export (?:of this pack|prohibited|restricted)|not for (?:export|resale|retail sale)|for export only|liable for prosecution|prosecution|institutional supply|not for individual sale|not to be sold loose|free sample|promotional pack|only for sale in)\b/i;
const administrativeCue = /\b(?:images? (?:are|is) for (?:illustration|representation)|creative visualization|trademark|copyright|licensed user|marketed by|manufactured by|mfd\.?\s*by|fssai lic|customer care|toll free|feedback|recycle|dispose of)\b/i;

const categoryLabels: Record<WarningCategory, string> = {
  allergen: 'Allergen warning',
  consumption_age: 'Consumption / age restriction',
  pregnancy_lactation: 'Pregnancy / lactation notice',
  preparation_storage: 'Preparation / storage warning',
  commercial_export: 'Commercial / export notice',
  administrative: 'Administrative package notice',
  unclassified: 'Manufacturer warning (review required)',
};

export function classifyWarning(reading: Reading): ClassifiedWarning {
  const text = `${reading.value} ${reading.evidence}`;
  if (allergenCue.test(text)) {
    return { category: 'allergen', label: categoryLabels.allergen, blocksRecommendation: true, blocksOptimization: true, reading };
  }
  if (pregnancyCue.test(text)) {
    return { category: 'pregnancy_lactation', label: categoryLabels.pregnancy_lactation, blocksRecommendation: true, blocksOptimization: true, reading };
  }
  if (consumptionAgeCue.test(text)) {
    return { category: 'consumption_age', label: categoryLabels.consumption_age, blocksRecommendation: true, blocksOptimization: true, reading };
  }
  if (prepStorageCue.test(text)) {
    return { category: 'preparation_storage', label: categoryLabels.preparation_storage, blocksRecommendation: true, blocksOptimization: true, reading };
  }
  if (commercialExportCue.test(text) && !safetyCue.test(text)) {
    return { category: 'commercial_export', label: categoryLabels.commercial_export, blocksRecommendation: false, blocksOptimization: false, reading };
  }
  if (administrativeCue.test(text) && !safetyCue.test(text)) {
    return { category: 'administrative', label: categoryLabels.administrative, blocksRecommendation: false, blocksOptimization: false, reading };
  }
  return { category: 'unclassified', label: categoryLabels.unclassified, blocksRecommendation: true, blocksOptimization: true, reading };
}

export function partitionWarnings(readings: Reading[]) {
  const classified = readings.filter(({ field }) => field === 'warnings').map(classifyWarning);
  return {
    all: classified,
    safety: classified.filter((item) => item.blocksOptimization),
    commercial: classified.filter((item) => !item.blocksOptimization),
  };
}

export function hasBlockingManufacturerWarning(
  readings: Reading[],
  conflicts: readonly { field: Reading['field'] }[],
) {
  if (conflicts.some(({ field }) => field === 'warnings')) return true;
  return partitionWarnings(readings).safety.length > 0;
}
