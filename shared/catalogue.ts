import { asRecord, isAnalysis, normalizeAnalysis } from './packaged-food.ts';
import type { Analysis, Reading } from './packaged-food.ts';
import { isBarcode } from './product-match.ts';

export const cataloguePath = '/api/packaged-food/catalogue';
export const categoryPattern = /^en:[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const catalogueImageOrigin = 'https://images.openfoodfacts.org';
const host = 'https://world.openfoodfacts.org';
export type CatalogueSource = {
  provider: 'open-food-facts'; barcode: string; url: string; retrieved: number; modified?: number;
  categories: string[]; india: boolean; quality: string[]; image?: string;
};
export type CatalogueItem = { id: string; result: Extract<Analysis,{status:'success'}>; source: CatalogueSource };
export const catalogueFields = 'code,product_name,product_name_en,brands,quantity,serving_size,categories_tags,countries_tags,nutrition_data_per,nutriments,ingredients_text,ingredients_text_en,allergens_tags,traces_tags,additives_tags,last_modified_t,data_quality_errors_tags,image_front_small_url,labels_tags,preparation';

function text(value: unknown, limit = 300) {
  return typeof value === 'string' && value.length <= limit ? value.trim() : '';
}
function tags(value: unknown, limit = 80) {
  return Array.isArray(value) ? value.slice(0,limit).map((item)=>text(item,100)).filter(Boolean) : [];
}
function imageUrl(value: unknown) {
  try {
    const url = new URL(text(value,500));
    if (url.origin === catalogueImageOrigin && /^\/images\/products\/[0-9/]+\/[\w.-]+\.jpg$/.test(url.pathname)
      && !url.search && !url.hash && !url.username && !url.password) return url.href;
  } catch { /* Optional image. */ }
}
function time(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 8.64e15 ? value : undefined;
}
export function readCatalogueSource(value: unknown): CatalogueSource | undefined {
  const item = asRecord(value);
  const code = text(item?.barcode,14);
  const retrieved = time(item?.retrieved);
  if (item?.provider !== 'open-food-facts' || !/^\d+$/.test(code) || !isBarcode(code) || retrieved === undefined) return;
  return {provider:'open-food-facts',barcode:code,url:`${host}/product/${code}`,retrieved,modified:time(item.modified),
    categories:tags(item.categories).filter((tag)=>categoryPattern.test(tag)),india:item.india === true,quality:tags(item.quality),image:imageUrl(item.image)};
}
export function isCatalogueItem(value: unknown): value is CatalogueItem {
  const item = asRecord(value);
  const src = readCatalogueSource(item?.source);
  return !!src && JSON.stringify(src) === JSON.stringify(item?.source) && item?.id === `off-${src.barcode}`
    && isAnalysis(item.result) && item.result.status === 'success';
}

const names: Record<string,string> = {
  proteins:'Protein', fiber:'Fibre', sugars:'Total sugars', 'added-sugars':'Added sugars',
  'energy-kcal':'Energy', 'energy-kj':'Energy', energy:'Energy',
};
const standardMass = /^(?:proteins|fiber|sugars|added-sugars|fat|saturated-fat|trans-fat|monounsaturated-fat|polyunsaturated-fat|carbohydrates|starch|sodium|salt|cholesterol|calcium|iron|potassium|magnesium|zinc|phosphorus|iodine|selenium|copper|manganese|fluoride|vitamin-[a-z0-9]+|biotin|folates|pantothenic-acid|omega-[369]-fat)$/;
function measurement(input: unknown) {
  const match = /^(\d+(?:[.,]\d+)?)\s*(g|kg|ml|cl|l)$/i.exec(text(input));
  if (!match?.[1] || !match[2]) return;
  const value = match[1].replace(',','.');
  const unit = match[2].toLowerCase();
  if (!(Number(value)>0)) return;
  return {value,unit:unit === 'cl' ? 'ml' : unit,amount:unit === 'cl' ? String(Number(value)*10) : value,
    dimension:/^(?:g|kg)$/.test(unit) ? 'g' : 'mL'};
}

export function readCatalogueItem(input: unknown, retrieved: number): CatalogueItem | undefined {
  const item = asRecord(input);
  const code = text(item?.code,14);
  const name = text(item?.product_name_en) || text(item?.product_name);
  if (!item || !name || /^\d+$/.test(name) || !/^\d+$/.test(code) || !isBarcode(code)) return;
  const source = readCatalogueSource({provider:'open-food-facts',barcode:code,retrieved,
    modified: typeof item.last_modified_t === 'number' && item.last_modified_t > 0 ? item.last_modified_t*1000 : undefined,
    categories:item.categories_tags,india:tags(item.countries_tags).includes('en:india'),quality:item.data_quality_errors_tags,image:item.image_front_small_url});
  if (!source) return;
  const fields: Reading[] = [];
  const add = (field: Reading['field'],value:string, unit='', prefix = 'Open Food Facts') => {
    if (value) fields.push({field,value,unit,basis:'',photo:1,evidence:`${prefix}: ${value}${unit ? ' '+unit : ''}`});
  };
  add('product_name',name);
  add('brand',text(item.brands));
  add('barcode',code);
  const originalIngredients = text(item.ingredients_text,3500);
  const englishIngredients = text(item.ingredients_text_en,3500);
  add('ingredients', originalIngredients);
  if (englishIngredients !== originalIngredients) add('ingredients', englishIngredients, '', 'Open Food Facts English ingredients');
  const words = (values: unknown)=>tags(values,20).filter((tag)=>tag.startsWith('en:')).map((tag)=>tag.slice(3).replaceAll('-',' ')).join(', ');
  add('declared_allergens',words(item.allergens_tags),'','Open Food Facts allergens');
  add('precautionary_allergens',words(item.traces_tags),'','Open Food Facts possible traces of');
  const diet = tags(item.labels_tags).find((tag)=>tag === 'en:vegan' || tag === 'en:vegetarian');
  if (diet) add('marketing_claims',diet.slice(3));
  add('preparation_instructions',text(item.preparation,3500));
  add('additives',tags(item.additives_tags,20).join(', '));
  const pack = measurement(item.quantity);
  const portion = measurement(item.serving_size);
  if (pack) add('package_weight',pack.amount,pack.unit);
  if (portion) add('serving_size',portion.amount,portion.unit);
  const raw = asRecord(item.nutriments) ?? {};
  const nutrientStatements = [];
  const percentBasis = text(item.nutrition_data_per);
  // OFF uses the same suffix for 100 g and 100 mL. Require a unit-bearing quantity.
  const dimension = pack?.dimension ?? portion?.dimension;
  const reliable = !!dimension && (!pack || !portion || pack.dimension === portion.dimension) && ['100g','100ml','serving'].includes(percentBasis)
    && (percentBasis !== '100ml' || dimension === 'mL');
  for (const [key,value] of Object.entries(raw).slice(0,600)) {
    const match = /^([a-z0-9-]+)_(100g|serving)$/.exec(key);
    if (!match?.[1] || typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
    const id = match[1];
    const basis = match[2] === '100g' && reliable && (percentBasis !== 'serving' || portion) ? `Per 100 ${dimension}`
      : match[2] === 'serving' && percentBasis === 'serving' && portion && reliable ? 'Per serving' : '';
    const unit = id === 'energy-kcal' ? 'kcal' : /^(?:energy|energy-kj)$/.test(id) ? 'kJ' : standardMass.test(id) ? 'g' : '';
    if (!basis || !unit || (unit === 'g' && match[2] === '100g' && value > 100)) continue;
    const modifier = raw[`${id}_modifier`];
    if (modifier && !['<','>','<=','>=','≤','≥','='].includes(String(modifier))) continue;
    const amount = `${modifier === '=' ? '' : modifier || ''}${value}`;
    const name = names[id] ?? id.replaceAll('-', ' ');
    // New provider evidence is explicitly labelled and never shown as a photo.
    nutrientStatements.push({name,amount,unit,basis,evidence:`Open Food Facts · ${basis} · ${name}: ${amount} ${unit}`});
  }
  const result = normalizeAnalysis({relationship:'same_product',photos:[{photo:1,quality:'readable',match:'same_product',
    identityEvidence:'',observations:fields,nutrientStatements}]},1);
  return result.status === 'success' ? {id:`off-${code}`,result,source} : undefined;
}
