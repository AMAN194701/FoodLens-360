import { deduplicateReadings } from '../../../shared/result-view.ts';
import { identityText, barcodeDigits, isBarcode } from '../../../shared/product-match.ts';
import { ingredientInsights } from '../../../shared/ingredient-intelligence.ts';
import { hasBlockingManufacturerWarning } from '../../../shared/warnings.ts';
import { comparisonBases, comparisonRows, productIdentity } from '../comparison/compare.ts';
import { matchProfileAllergens } from '../profiles/allergen-match.ts';
import { foodLensMatchOnBasis, scoreRules } from '../profiles/match-score.ts';
import type { Goal, NutritionProfile } from '../profiles/profiles.ts';
import type { ComparisonProduct, SuccessfulScan } from '../comparison/store.ts';
import type { CatalogueItem } from '../../../shared/catalogue.ts';

export type Candidate = ComparisonProduct | CatalogueItem;
type Profile = Pick<NutritionProfile,'goals'|'allergies'>;
export const recommendationRules = { minimumScoreGain:5, minimumRelativeChange:0.1, minimumReferenceShare:0.01 };
const categories: Record<string,string> = {
  'Biscuits and crackers':'en:biscuits','Breakfast cereal':'en:breakfast-cereals','Juice':'en:fruit-juices','Yogurt':'en:yogurts',
  'Instant noodles':'en:instant-noodles','Confectionery':'en:chocolates','Nutrition powder':'en:protein-powders',
};
export function inferredCategory(result: SuccessfulScan) {
  const id = productIdentity(result);
  if (id.category === 'Nutrition powder' && !/\bprotein powder\b/i.test([id.name,id.variant].join(' '))) return '';
  if (id.category === 'Confectionery' && !/\bchocolate\b/i.test([id.name,id.variant].join(' '))) return '';
  return id.category ? categories[id.category] ?? '' : '';
}
function barcode(result: SuccessfulScan) {
  const readings = deduplicateReadings(result.readings.filter(({field})=>field==='barcode'));
  return readings.length === 1 && readings[0] ? barcodeDigits(readings[0].value).padStart(14,'0') : '';
}
export const lookupBarcode = (result: SuccessfulScan) => {
  const values = deduplicateReadings(result.readings.filter(({field})=>field==='barcode'));
  const code = values.length===1 && values[0] ? barcodeDigits(values[0].value) : '';
  return code && isBarcode(code) ? code : '';
};
function identity(result: SuccessfulScan) {
  const {name,brand,variant} = productIdentity(result);
  const words = identityText(name.replace(/\b\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l)\b/ig,''));
  return {name:words, brand:identityText(brand ?? ''), variant:identityText(variant ?? '')};
}
function sameNamedForm(left: ReturnType<typeof identity>, right: ReturnType<typeof identity>) {
  if (!left.name || left.name !== right.name || left.name === 'unnamed product' || left.variant !== right.variant) return false;
  if (left.brand === right.brand) return true;
  if (!left.brand || !right.brand) return false;
  const contains = (a: string,b: string) => ` ${a} `.includes(` ${b} `);
  return contains(left.brand,right.brand) || contains(right.brand,left.brand);
}
function matchesCatalogueCategory(product: Candidate, category: string) {
  const tags = product.source?.categories ?? [];
  const inferred = inferredCategory(product.result);
  if (!tags.includes(category)) return false;
  // Reject known taxonomy collisions seen in overlapping community tags.
  if (category === 'en:fruit-juices' && tags.some((tag)=>/soft-drink|sodas|carbonated-drinks/.test(tag))) return false;
  if (category === 'en:breakfast-cereals' && (inferred === 'en:biscuits' || tags.includes('en:snacks'))) return false;
  return true;
}
const target: Partial<Record<Goal,string[]>> = {
  high_protein:['protein'],fitness:['protein'],lower_sugar:['added_sugars'],lower_sodium:['sodium'],higher_fibre:['fibre'],
  weight_management:['energy'],micronutrients:['calcium','magnesium','iron','potassium','vitamin_d'],
};
function ingredientRisks(result: SuccessfulScan) {
  return new Set(ingredientInsights(result.readings).filter(({info})=>info?.highlight && ['Limit intake','Possible sensitivity concern'].includes(info.concern))
    .map(({info})=>info!.name));
}
function preparation(result: SuccessfulScan) {
  return result.readings.some(({field})=>field==='preparation_instructions') || result.nutrients.some(({basis})=>/\b(?:prepared|with milk|reconstitut\w*|as consumed)\b/i.test(basis));
}
function safety(result: SuccessfulScan, profile: Profile, catalogue: boolean) {
  if (hasBlockingManufacturerWarning(result.readings, result.conflicts)) return 'Manufacturer warning';
  if (!profile.allergies.length) return;
  const applied = matchProfileAllergens(profile.allergies,result.readings);
  if (applied.declared.length || applied.ingredients.length) return 'Confirmed allergy conflict';
  if (applied.precautionary.length) return 'Possible cross-contact';
  if (catalogue || applied.missing.length || applied.incomplete || applied.uncertain.length || result.issues.length
    || result.conflicts.some(({field})=>['declared_allergens','precautionary_allergens','ingredients'].includes(field))) return 'Allergy information is unknown or incomplete';
}
const exact = (score: ReturnType<typeof foodLensMatchOnBasis>) => score.criteria.filter((item)=>item.impact!=='unavailable').filter((item)=>item.amountRange[0]===item.amountRange[1]);
export function rankAlternatives(source: SuccessfulScan, candidates: Candidate[], category: string, profile: Profile,
  rules = recommendationRules) {
  const rejected: Record<string,number> = {};
  const reject = (reason: string) => { rejected[reason]=(rejected[reason]??0)+1; return []; };
  const sourceCode = barcode(source);
  const sourceForm = identity(source);
  const risks = ingredientRisks(source);
  const goals = profile.goals.length ? profile.goals : ['balanced'] as Goal[];
  const requested = goals.flatMap((goal)=>target[goal] ?? []);
  const ranked = candidates.flatMap((product) => {
    const candidate = product.result;
    const code = barcode(candidate);
    const form = identity(candidate);
    if (candidate === source || (code && code===sourceCode) || sameNamedForm(form,sourceForm)) return reject('Current product');
    if (product.source ? !product.source.india || !matchesCatalogueCategory(product,category)
      : inferredCategory(candidate)!==category) return reject('Different or uncertain category or market');
    if (product.source?.quality.length || preparation(source)!==preparation(candidate) || (product.source && preparation(source))) {
      return reject('Catalogue inconsistency or incompatible preparation');
    }
    const warning = safety(candidate,profile,!!product.source);
    if (warning) return reject(warning);
    if (goals.includes('vegetarian') && !candidate.readings.some(({field,value})=>field==='marketing_claims' && /^(?:vegetarian|vegan)$/i.test(value))) return reject('Vegetarian preference could not be confirmed');
    const base = {id:'source',photoCount:1,result:source};
    const item = {id:product.id,photoCount:1,result:candidate};
    const bases = comparisonBases([base,item]);
    for (const basis of bases) {
      const a = foodLensMatchOnBasis(source,goals,basis);
      const b = foodLensMatchOnBasis(candidate,goals,basis);
      if (a.status!=='scored' || b.status!=='scored') continue;
      const left = exact(a);
      const right = exact(b);
      // Equal, exact scoring inputs and weights. Missing values may never improve placement.
      if (left.length < 3 || left.length !== a.completeness.count || right.length !== b.completeness.count
        || a.completeness.total !== b.completeness.total || left.map(({id,weight})=>`${id}:${weight}`).join() !== right.map(({id,weight})=>`${id}:${weight}`).join()
        || a.criteria.map(({id,weight})=>`${id}:${weight}`).join() !== b.criteria.map(({id,weight})=>`${id}:${weight}`).join()
        || a.unassessedGoals.length || b.unassessedGoals.length || b.score-a.score < rules.minimumScoreGain) continue;
      const differences = left.flatMap((before,index)=>{
        const after = right[index]!;
        const delta = after.amountRange[0]-before.amountRange[0];
        const threshold = Math.max(before.amountRange[0]*rules.minimumRelativeChange,scoreRules[before.id].reference*rules.minimumReferenceShare);
        if (Math.abs(delta)<threshold) return [];
        return [{id:before.id, label:before.label, unit:before.unit, delta, percent:before.amountRange[0]>0 ? Math.abs(delta/before.amountRange[0]*100) : undefined,
          improved:scoreRules[before.id].direction==='more' ? delta>0 : delta<0, goal:requested.includes(before.id)}];
      });
      const improvements = differences.filter(({improved,goal})=>improved && (!requested.length || goal));
      if (!improvements.length) continue;
      const totalSugar = comparisonRows([base,item],basis).find(({id})=>id==='sugars');
      const [beforeSugar,afterSugar] = totalSugar?.cells ?? [];
      const sugarTradeoff = totalSugar && beforeSugar?.operator==='=' && afterSugar?.operator==='='
        && afterSugar.amount-beforeSugar.amount >= Math.max(beforeSugar.amount*rules.minimumRelativeChange,1)
        ? [{id:'total_sugars',label:'Total sugars',unit:totalSugar.unit,delta:afterSugar.amount-beforeSugar.amount}] : [];
      const ingredientTradeoffs = [...ingredientRisks(candidate)].filter((name)=>!risks.has(name));
      return [{product,score:b.score,completeness:b.completeness.percent,gain:b.score-a.score,basis,improvements,
        tradeoffs:[...differences.filter(({improved})=>!improved),...sugarTradeoff],ingredientTradeoffs,form}];
    }
    return reject('Insufficient comparable evidence or meaningful improvement');
  }).sort((a,b)=>b.gain-a.gain || b.completeness-a.completeness || a.ingredientTradeoffs.length-b.ingredientTradeoffs.length
    || Number(!!a.product.source)-Number(!!b.product.source) || a.product.id.localeCompare(b.product.id));
  const seen = new Set<string>();
  const forms: ReturnType<typeof identity>[] = [];
  return {items:ranked.filter(({form,product})=>{
    const code = barcode(product.result);
    if (forms.some((other)=>sameNamedForm(other,form)) || (code && seen.has(code))) { reject('Duplicate formulation'); return false; }
    forms.push(form); if (code) seen.add(code);
    return true;
  }),rejected};
}
