import { normalized } from '../../../shared/label-text.ts';
import { hasBlockingManufacturerWarning } from '../../../shared/warnings.ts';
import { unitScale } from '../../../shared/result-view.ts';
import { inferredCategory, rankAlternatives } from '../alternatives/rank.ts';
import { comparisonPrice, comparisonRows, productIdentity } from '../comparison/compare.ts';
import type { ComparisonProduct, Currency } from '../comparison/store.ts';
import { matchProfileAllergens } from '../profiles/allergen-match.ts';
import { scoreRules } from '../profiles/match-score.ts';
import type { Criterion } from '../profiles/match-score.ts';
import type { Goal, NutritionProfile } from '../profiles/profiles.ts';
import { toMinor, validCap } from './store.ts';
import type { Basket, BasketItem } from './store.ts';
import type { Option, Problem } from './solver.ts';

export type HouseholdProfile = Pick<NutritionProfile,'id'|'name'|'allergies'|'goals'|'custom'>;
export function basketCategory(product: ComparisonProduct) {
  return inferredCategory(product.result)
    || product.source?.categories.filter(validCap).at(-1) || 'uncategorized';
}
export const lineCategory=(line:BasketItem)=>line.requiredCategory??basketCategory(line.product);
export const categoryName=(category:string)=>category.replace(/^en:/,'').replaceAll('-',' ');
export function packageMeasure(product: ComparisonProduct, override?: BasketItem['packOverride']) {
  const {pack}=comparisonPrice(product);
  if (pack && /^\d+(?:\.\d+)?$/.test(pack.value)) {
    const {dimension,scale}=unitScale(pack.unit);
    const amount=Number(pack.value)*(dimension==='l'?1000:scale);
    if (amount>0 && Number.isFinite(amount)) {
      if (dimension==='mass') return {amount,unit:'g'} as const;
      if (dimension==='l' || dimension==='ml') return {amount,unit:'mL'} as const;
    }
  }
  if (override && override.amount > 0 && Number.isFinite(override.amount)) {
    return { amount: override.amount, unit: override.unit } as const;
  }
}
export function lineCost(product:ComparisonProduct,currency:Currency,quantity:number) {
  const price=product.purchase;
  const amount=price?.currency===currency?toMinor(price.amount):undefined;
  return amount===undefined?undefined:amount*quantity;
}
export function basketCost(items:BasketItem[],currency:Currency) {
  let subtotal=0;
  let missing=0;
  let packages=0;
  const categories:Record<string,number>={};
  for (const line of items) {
    const {product,quantity}=line;
    packages+=quantity;
    const cost=lineCost(product,currency,quantity);
    if (cost===undefined) {missing++;continue;}
    const category=lineCategory(line);
    categories[category]=(categories[category]??0)+cost;
    subtotal+=cost;
  }
  return {subtotal,complete:missing===0,missing,packages,categories};
}

type Amount = { id:string; name:string; unit:string; minimum:number; maximum:number; openMin:boolean; openMax:boolean };
type Aggregate = Amount & {covered:number;total:number};
function lineNutrition(product:ComparisonProduct, quantity:number, override?: BasketItem['packOverride']) {
  const pack=packageMeasure(product, override);
  if (!pack) return [];
  const basis=pack.unit==='g'?'hundred_g':'hundred_ml';
  return comparisonRows([product],basis).flatMap(({id,name,unit,cells})=>{
    const cell=cells[0];
    if (!cell || cell.operator==='≈' || (cell.operator==='<' && cell.amount===0)) return [];
    const scale=unitScale(unit);
    if (scale.dimension==='%') return [];
    const value=Number((cell.amount*pack.amount*quantity/100*scale.scale).toPrecision(12));
    if (!Number.isFinite(value)) return [];
    const low=cell.operator==='<'||cell.operator==='≤';
    const high=cell.operator==='>'||cell.operator==='≥';
    return [{id,name,unit:scale.dimension==='mass'?'g':unit,minimum:low?0:value,maximum:high?Infinity:value,
      openMin:cell.operator==='>',openMax:high||cell.operator==='<'}];
  });
}
const key=(entry:Pick<Amount,'id'|'unit'>)=>JSON.stringify([entry.id,normalized(entry.unit)]);
export function basketNutrition(items:BasketItem[]) {
  const rows=new Map<string,Aggregate>();
  for (const {product,quantity,packOverride} of items) {
    for (const amount of lineNutrition(product,quantity,packOverride)) {
      const k=key(amount);
      const value=rows.get(k);
      if (value) {
        value.minimum+=amount.minimum;
        value.maximum+=amount.maximum;
        value.openMin ||= amount.openMin;
        value.openMax ||= amount.openMax;
        value.covered++;
      } else rows.set(k,{...amount,covered:1,total:items.length});
    }
  }
  return [...rows.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.unit.localeCompare(b.unit));
}
export function proposalChanges(before:BasketItem[],after:BasketItem[]) {
  const previous=basketNutrition(before);
  return basketNutrition(after).flatMap((item)=>{
    const old=previous.find((entry)=>key(entry)===key(item));
    if (!old || old.covered!==old.total || item.covered!==item.total
      || item.minimum!==item.maximum || old.minimum!==old.maximum) return [];
    const difference=Number((item.minimum-old.minimum).toPrecision(12));
    return difference ? [{id:item.id,name:item.name,unit:item.unit,original:old.minimum,proposed:item.minimum,difference,
      percent:old.minimum>0?100*difference/old.minimum:undefined}] : [];
  });
}
export function replacementQuantity(line:BasketItem, product:ComparisonProduct) {
  const original=packageMeasure(line.product, line.packOverride);
  const candidate=packageMeasure(product);
  if (!original || candidate?.unit!==original.unit || (!line.resize && candidate.amount!==original.amount)) return;
  const required=original.amount*line.minimum;
  const quantity=Math.max(1,Math.ceil(Number((required/candidate.amount).toPrecision(12))));
  // Floating arithmetic can report e.g. 2.99999999997 for exactly three packs.
  if (quantity<=line.maximum && candidate.amount*quantity>=required*(1-1e-12)) return quantity;
}
export function intendedProfiles(line:BasketItem,basket:Basket,profiles:HouseholdProfile[]) {
  const selected=basket.shopping==='individual'?basket.members.slice(0,1):basket.members;
  const ids=basket.shopping==='household' && line.members.length?line.members:selected;
  const consumers=ids.flatMap((id)=>selected.includes(id)?profiles.find((profile)=>profile.id===id)??[]:[]);
  const unresolved=consumers.length!==ids.length || (basket.shopping==='household' && !selected.length);
  return {consumers,unresolved};
}
const vegetarianEvidence=(product:ComparisonProduct)=>product.result.readings.some(({field,value})=>
  field==='marketing_claims' && /^(?:vegetarian|vegan)$/i.test(value));
export function safetyProblems(product:ComparisonProduct, consumers:HouseholdProfile[], substitute=false) {
  const issues:string[]=[];
  const {issues:scanIssues,readings,conflicts}=product.result;
  if (hasBlockingManufacturerWarning(readings, conflicts)) issues.push('Manufacturer warning needs review');
  for (const {name,allergies,goals,custom} of consumers) {
    if (goals.includes('vegetarian')) {
      const animal = matchProfileAllergens(['egg','fish','crustaceans','molluscs'],readings);
      const meat = readings.some(({field,value})=>field==='ingredients' && /(?:^|[,;(])\s*(?:chicken|beef|mutton|pork|bacon|lard|gelatine?|meat)(?=\b)/i.test(value));
      if (meat || animal.ingredients.length || animal.declared.length) issues.push(`${name}: ingredient conflicts with the vegetarian preference`);
      else if (!vegetarianEvidence(product)) issues.push(`${name}: vegetarian declaration unavailable`);
    }
    if (custom && substitute) issues.push(`${name}: custom dietary notes require manual review before substitution`);
    if (!allergies.length) continue;
    const result=matchProfileAllergens(allergies,readings);
    if (result.declared.length || result.ingredients.length) issues.push(`${name}: confirmed allergy conflict`);
    else if (result.precautionary.length) issues.push(`${name}: possible cross-contact`);
    else if (product.source || result.missing.length || result.uncertain.length || result.incomplete || scanIssues.length
      || conflicts.some(({field})=>field==='ingredients'||field==='declared_allergens'||field==='precautionary_allergens')) {
      issues.push(`${name}: allergy information is incomplete`);
    }
  }
  return issues;
}

const preferred: Partial<Record<Goal,Criterion[]>>={
  high_protein:['protein'],fitness:['protein'],lower_sugar:['added_sugars'],higher_fibre:['fibre'],lower_sodium:['sodium'],
  weight_management:['energy'],micronutrients:['calcium','magnesium','iron','potassium','vitamin_d'],
};
const baseline:Criterion[]=['protein','fibre','added_sugars','sodium','saturated_fat'];
export const basketRules={maxCandidates:6,savingsMaximumDeterioration:0.10,normalizationFloor:0.05};

function preferences(basket:Basket,consumers:HouseholdProfile[]) {
  const personal=consumers.flatMap(({goals})=>goals);
  const chosen=basket.priority==='profile'||basket.priority==='balanced'||basket.priority==='savings'||basket.priority==='lower_saturated'
    ? undefined:basket.priority;
  const goals=[...new Set([...personal,...(chosen?[chosen]:[])])];
  const preferredCriteria=basket.priority==='balanced'||basket.priority==='savings'?[]:personal.flatMap((goal)=>preferred[goal]??[]);
  const requested=[...new Set([...(chosen?preferred[chosen]??[]:[]),...preferredCriteria,...(basket.priority==='lower_saturated'?['saturated_fat' as const]:[])])];
  const active=[...new Set([...baseline,...requested])];
  return {goals,requested,active};
}

function preparationKey(product:ComparisonProduct) {
  return [...new Set(product.result.readings.filter(({field})=>field==='preparation_instructions')
    .map(({value})=>normalized(value)))].sort().join('|');
}

export type BasketOption = Option & {product:ComparisonProduct;quantity:number;reason:string;changes:ReturnType<typeof proposalChanges>;
  ingredientTradeoffs?:string[]; goals?:Criterion[]};
type Discovery = {eligible:BasketOption[];unpriced:ComparisonProduct[];reason:string};
export function lineOptions(basket:Basket,line:BasketItem,profiles:HouseholdProfile[],candidates:ComparisonProduct[]):Discovery {
  const {consumers,unresolved}=intendedProfiles(line,basket,profiles);
  const name=productIdentity(line.product.result).name;
  if (unresolved) return {eligible:[],unpriced:[],reason:`${name}: select available household profiles and reassign any deleted members.`};
  const safety=safetyProblems(line.product,consumers);
  const original=lineCost(line.product,basket.currency,line.quantity);
  const eligible:BasketOption[]=!safety.length && original!==undefined?[{id:line.product.id,product:line.product,quantity:line.quantity,
    cost:original,quality:0,substitution:false,brandChange:false,reason:'Keep the selected packs.',changes:[]}]:[];
  const unpriced:ComparisonProduct[]=[];
  const category=lineCategory(line);
  if (!line.locked && line.substitute && category!=='uncategorized') {
    const {goals,active,requested}=preferences(basket,consumers);
    const unique=[...new Map(candidates.filter(({id})=>id!==line.product.id).map((item)=>[item.id,item])).values()];
    const preparation=preparationKey(line.product);
    const safe=unique.filter((item)=>preparationKey(item)===preparation && !safetyProblems(item,consumers,true).length);
    const ranked=rankAlternatives(line.product.result,safe,category,{goals,allergies:[...new Set(consumers.flatMap(({allergies})=>allergies))]});
    for (const candidate of ranked.items) {
      const product=safe.find(({id})=>id===candidate.product.id);
      if (!product) continue;
      const quantity=replacementQuantity(line,product);
      if (!quantity) continue;
      const changed={...line,product,quantity};
      const changes=proposalChanges([line],[changed]);
      const before=lineNutrition(line.product,line.quantity,line.packOverride);
      const after=lineNutrition(product,quantity);
      const terms=active.flatMap((id)=>{
        const rule=scoreRules[id];
        const first=before.find((entry)=>entry.id===id && entry.maximum===entry.minimum && (entry.unit==='g' || entry.unit===rule.unit));
        const next=first && after.find((entry)=>key(first)===key(entry) && entry.maximum===entry.minimum);
        if (!first || !next) return [];
        const scale=first.unit==='g' && rule.unit!=='g' ? unitScale(rule.unit).scale : 1;
        if (first.unit==='g' && unitScale(rule.unit).dimension!=='mass') return [];
        const denominator=Math.max(first.minimum,rule.reference*scale*basketRules.normalizationFloor);
        const change=(next.minimum-first.minimum)*(rule.direction==='more'?1:-1)/denominator;
        return [{id,change,weight:requested.includes(id)?3:1}];
      });
      if (terms.length<3 || requested.some((id)=>!terms.some((term)=>term.id===id))
        || !terms.some(({id,change})=>change>0 && (!requested.length || requested.includes(id)))) continue;
      const quality=terms.reduce((sum,{change,weight})=>sum+Math.max(-1,Math.min(1,change))*weight,0)/terms.reduce((sum,{weight})=>sum+weight,0);
      if (basket.mode==='savings' && (quality<0 || terms.some(({change})=>change < -basketRules.savingsMaximumDeterioration))) continue;
      const cost=lineCost(product,basket.currency,quantity);
      if (cost===undefined) {if (unpriced.length<basketRules.maxCandidates) unpriced.push(product);continue;}
      const brand=productIdentity(line.product.result).brand;
      const brandChange=!!brand && line.preferBrand && normalized(brand)!==normalized(productIdentity(product.result).brand??'');
      if (eligible.filter(({substitution})=>substitution).length>=basketRules.maxCandidates) continue;
      eligible.push({id:product.id,product,quantity,cost,quality,substitution:true,brandChange,
        reason:'Comparable category, package quantity and label evidence. Eligible for the selected consumers and purchase constraints.',
        changes,ingredientTradeoffs:candidate.ingredientTradeoffs,goals:requested});
    }
  }
  const reason=safety.length ? safety.join('. ') : original===undefined ? 'Purchase price is missing in the basket currency' : 'No eligible comparable replacement';
  return {eligible,unpriced,reason:`${name}${line.locked?' (locked)':''}: ${reason}.`};
}

export type BasketReadiness = { ready: boolean; blockers: string[]; notices: string[] };
export function basketReadiness(basket: Basket, profiles: HouseholdProfile[], candidates: ComparisonProduct[]): BasketReadiness {
  const blockers: string[] = [];
  const notices: string[] = [];
  let knownMinCost = 0;
  let allMinPriced = true;
  let anySubstitution = false;
  for (const line of basket.items) {
    const name = productIdentity(line.product.result).name;
    const { eligible, unpriced, reason } = lineOptions(basket, line, profiles, candidates);
    const { consumers, unresolved } = intendedProfiles(line, basket, profiles);
    const safety = safetyProblems(line.product, consumers);
    const originalCost = lineCost(line.product, basket.currency, line.quantity);
    const pack = packageMeasure(line.product);
    if (unresolved) {
      blockers.push(`${name}: select available household profiles and reassign any deleted members.`);
    } else if (safety.length && !eligible.length) {
      blockers.push(`${name}: conflicts with active allergy or label restrictions${unpriced.length ? ' — enter a price for an eligible alternative or reassign household consumers.' : '.'}`);
    } else if (originalCost === undefined && !eligible.length) {
      blockers.push(`Enter the missing price (${basket.currency}) for ${name}.`);
    } else if (!eligible.length) {
      blockers.push(reason);
    }
    if (!pack && !line.locked && line.substitute) {
      notices.push(`Confirm the package size for ${name} to enable size-matched substitutions.`);
    }
    if (lineCategory(line) === 'uncategorized' && !line.locked && line.substitute) {
      notices.push(`${name}: product category is unclear; no comparable category match is available.`);
    } else if (eligible.length === 1 && !line.locked && line.substitute && !unpriced.length) {
      notices.push(`${name}: no eligible replacement with better supported nutrition is available.`);
    } else if (eligible.some((option) => option.substitution)) {
      anySubstitution = true;
    }
    if (eligible.length) {
      knownMinCost += Math.min(...eligible.map((option) => option.cost));
    } else if (originalCost !== undefined) {
      knownMinCost += originalCost;
    } else {
      allMinPriced = false;
    }
  }
  if (basket.budget !== undefined && allMinPriced && knownMinCost > basket.budget && basket.items.length > 0) {
    blockers.push(`Entered budget (${(basket.budget / 100).toFixed(2)} ${basket.currency}) is below the minimum feasible basket cost (${(knownMinCost / 100).toFixed(2)} ${basket.currency}).`);
  }
  if (!blockers.length && basket.items.length > 0 && !anySubstitution) {
    notices.push('Your current basket already satisfies active constraints and no eligible substitutions were needed.');
  }
  return { ready: blockers.length === 0 && basket.items.length > 0, blockers: [...new Set(blockers)], notices: [...new Set(notices)] };
}

export function buildProblem(basket:Basket,profiles:HouseholdProfile[],candidates:ComparisonProduct[]):Problem<BasketOption> {
  return { budget:basket.budget??-1,caps:basket.caps,mode:basket.mode,requirements:basket.items.map((line)=>{
    const {eligible,reason}=lineOptions(basket,line,profiles,candidates);
    return {id:line.id,category:lineCategory(line),options:eligible,reason,locked:line.locked};
  })};
}
export function proposedLines(original:BasketItem[], selected:BasketOption[]):BasketItem[] {
  return original.map((line,index)=>{
    const option=selected[index];
    if (!option || !option.substitution) return line;
    return {...line,product:option.product,quantity:option.quantity,minimum:option.quantity,requiredCategory:lineCategory(line)};
  });
}
