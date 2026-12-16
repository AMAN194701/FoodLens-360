import { readCatalogueSource } from '../../../shared/catalogue.ts';
import type { CatalogueSource } from '../../../shared/catalogue.ts';
import { asRecord, isAnalysis, maxPhotos } from '../../../shared/packaged-food.ts';
import type { Analysis } from '../../../shared/packaged-food.ts';

export const comparisonKey = 'foodlens.comparison.v1';
export const maxProducts = 4;
export const currencies = ['INR', 'USD', 'EUR', 'GBP'] as const;
export type Currency = typeof currencies[number];
export type Purchase = { amount: number; currency: Currency };
export type SuccessfulScan = Extract<Analysis, { status: 'success' }>;
export type ComparisonProduct = { id: string; photoCount: number; result: SuccessfulScan; thumbnail?: string; purchase?: Purchase; source?: CatalogueSource };
type Change = { type: 'save'; product: ComparisonProduct; replace?: string } | { type: 'remove'; id: string }
  | { type: 'price'; id: string; purchase?: Purchase } | { type: 'clear' };

export function isPurchase(value: unknown): value is Purchase {
  const data = asRecord(value);
  return typeof data?.amount === 'number' && Number.isFinite(data.amount) && data.amount >= 0
    && currencies.some((currency) => currency === data.currency);
}

export function parseComparison(raw: string | null): ComparisonProduct[] {
  if (!raw) return [];
  try {
    const data = asRecord(JSON.parse(raw));
    if (data?.version !== 1 || !Array.isArray(data.products)) return [];
    const ids = new Set<string>();
    return data.products.slice(0, maxProducts).flatMap((item: unknown) => {
      const product = asRecord(item);
      if (!product) return [];
      const { id, result, photoCount, thumbnail, purchase } = product;
      if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) || ids.has(id) || typeof photoCount !== 'number'
        || !Number.isInteger(photoCount) || photoCount < 0 || photoCount > maxPhotos
        || !isAnalysis(result) || result.status !== 'success') return [];
      if ((result.source === 'manual') !== (photoCount === 0)) return [];
      const sources = [...result.readings, ...result.nutrients, ...result.issues,
        ...result.conflicts.flatMap(({ sources }) => sources),
        ...result.nutrientConflicts.flatMap(({ sources }) => sources)];
      if (sources.some(({ photo }) => photo !== undefined && photo > photoCount)) return [];
      const source = readCatalogueSource(product.source);
      if ((product.source !== undefined && !source) || (source && (id !== `off-${source.barcode}` || result.source === 'manual'))
        || (result.source === 'manual' && thumbnail !== undefined)) return [];
      ids.add(id);
      return [{ id, photoCount, result, ...(source ? {source} : {}), ...(isPurchase(purchase) ? {purchase} : {}),
        ...(typeof thumbnail === 'string' && thumbnail.length <= 90000 && /^data:image\/jpeg;base64,\/9j\/[\w+/]+=*$/.test(thumbnail) ? {thumbnail} : {}) }];
    });
  } catch {
    return [];
  }
}

export function updateComparison(current: ComparisonProduct[], change: Change): ComparisonProduct[] {
  if (change.type === 'clear') return [];
  if (change.type === 'remove') return current.filter(({ id }) => id !== change.id);
  if (change.type === 'price') return current.map((product) => product.id === change.id ? { ...product, purchase: change.purchase } : product);
  if (current.some(({ id }) => id === change.product.id && id !== change.replace)) return current;
  if (change.replace) {
    if (!current.some(({ id }) => id === change.replace)) return current;
    return current.map((product) => product.id === change.replace ? change.product : product);
  }
  return current.length < maxProducts ? [...current, change.product] : current;
}
