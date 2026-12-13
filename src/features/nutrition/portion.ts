import {normalized} from '../../../shared/label-text.ts';
import {nutrientView,servingBasis,unitScale} from '../../../shared/result-view.ts';
import {packageMeasure} from '../comparison/compare.ts';
import type {ComparisonProduct} from '../comparison/store.ts';
import {cleanNutrientName} from '../../../shared/nutrients.ts';
import type {Nutrient} from '../../../shared/nutrients.ts';

export const portionLabels={g:'Grams',mL:'Millilitres',serving:'Declared servings',package:'Packages (whole or fractional)',piece:'Pieces'} as const;
export type PortionUnit=keyof typeof portionLabels;
export type Portion={unit:PortionUnit;quantity:number};
export type PortionAmount={id:string;name:string;category:Nutrient['category'];unit:string;amount:number;
  operator:'='|'<'|'>'|'≤'|'≥';sources:Nutrient[]};

function pieceWeight(product:ComparisonProduct) {
  const {readings,conflicts}=product.result;
  if (conflicts.some(({field})=>field==='serving_size')) return;
  const sizes=readings.filter(({field})=>field==='serving_size').flatMap(({value,unit,evidence})=>{
    const match=/\b(\d+(?:[.,]\d+)?)\s*(?:pieces?|pcs?\.?)\s*(?:\(|=|weighs?|is)\s*(\d+(?:[.,]\d+)?)\s*(g|grams?|kg|mg)\b/i.exec(evidence);
    if (!match || /\b(?:prepared|mixed|with milk|with water)\b/i.test(evidence)) return [];
    const per=Number(match[1]?.replace(',','.'));
    const mass=Number(match[2]?.replace(',','.'))*unitScale(match[3]!).scale;
    const declared=unitScale(unit);
    return per>0 && mass>0 && declared.dimension==='mass' && mass===Number(value.replace(',','.'))*declared.scale ? [mass/per]:[];
  });
  return sizes[0] && sizes.every((value)=>value===sizes[0])?sizes[0]:undefined;
}

export function portionMeasure(product:ComparisonProduct,portion:Portion) {
  const {unit,quantity}=portion;
  if (!(quantity>0) || quantity>1_000_000 || !Number.isFinite(quantity)) return;
  if (unit==='serving') return {basis:'serving',factor:quantity} as const;
  if (unit==='piece') {
    const weight=pieceWeight(product);
    if (weight) return {basis:'hundred_g',factor:quantity*weight/100,evidence:'Declared piece weight'} as const;
    return;
  }
  const pack=unit==='package'?packageMeasure(product):undefined;
  if (unit==='package'&&!pack) return;
  return {basis:(pack?.unit??unit)==='mL'?'hundred_ml':'hundred_g',
    factor:quantity*(pack?.amount??1)/100,evidence:pack?'Declared net package quantity':undefined} as const;
}

function normalizedUnit(id:string,unit:string) {
  const lower=normalized(unit);
  if (id==='energy' && (lower==='kcal'||lower==='kj')) return {unit:'kcal',scale:lower==='kj'?1/4.184:1};
  const spec=unitScale(unit);
  if (spec.dimension!=='mass') return {unit:lower,scale:1};
  return ['sodium','cholesterol','calcium','iron','magnesium','potassium','zinc'].includes(id)
    ? {unit:'mg',scale:spec.scale*1000} : {unit:'g',scale:spec.scale};
}

export function nutrientIdentity(entry:Nutrient) {
  return {id:entry.id,name:entry.normalizedName??cleanNutrientName(entry.originalName),unit:normalizedUnit(entry.id,entry.unit??'').unit};
}

export type LabelCache=WeakMap<ComparisonProduct,Map<string,PortionAmount[]>>;
export function calculatePortion(product:ComparisonProduct,portion:Portion,cache?:LabelCache):{nutrients:PortionAmount[];reason?:string} {
  const measure=portionMeasure(product,portion);
  if (!measure) return {nutrients:[],reason:'This portion needs a readable package quantity or declared piece weight.'};
  const {nutrients,readings,conflicts,nutrientConflicts}=product.result;
  if (measure.basis==='serving' && conflicts.some(({field})=>field==='serving_size')) {
    return {nutrients:[],reason:'Serving sizes conflict on the saved label.'};
  }
  const serving=servingBasis(readings,conflicts);
  if (measure.basis==='serving' && !serving && readings.some(({field})=>field==='preparation_instructions')) {
    return {nutrients:[],reason:'The label does not establish an unprepared serving. Use a compatible dry weight or record ingredients separately.'};
  }
  let saved=cache?.get(product);
  if (cache&&!saved) {saved=new Map();cache.set(product,saved);}
  let base=saved?.get(measure.basis);
  if (!base) {
    const key=(entry:Nutrient)=>`${entry.id}:${normalizedUnit(entry.id,entry.unit??'').unit}`;
    const disputed=new Set(nutrientView(nutrientConflicts.flatMap(({sources})=>sources),measure.basis,serving).map(key));
    const groups=new Map<string,ReturnType<typeof nutrientView>>();
    for (const entry of nutrientView(nutrients,measure.basis,serving)) {
      if (entry.value===null || entry.unit==='%' || disputed.has(key(entry))) continue;
      const items=groups.get(key(entry))??[];
      items.push(entry);groups.set(key(entry),items);
    }
    base=[...groups.values()].flatMap((items):PortionAmount[]=>{
      const preferred=items[0]?.id==='energy'&&items.some((item)=>normalized(item.unit??'')==='kcal')
        ?items.filter((item)=>normalized(item.unit??'')==='kcal'):items;
      const chosen=preferred[0];
      if (!chosen || chosen.value===null || chosen.operator==='≈') return [];
      const spec=normalizedUnit(chosen.id,chosen.unit);
      const amount=chosen.value*spec.scale;
      if ((amount===0&&chosen.operator==='<')||!preferred.every((item)=>item.value!==null&&item.operator===chosen.operator
        && Math.abs(item.value*normalizedUnit(item.id,item.unit).scale-amount)<=Math.abs(amount)*1e-10)) return [];
      const result=amount;
      if (!Number.isFinite(result)) return [];
      return [{id:chosen.id,name:nutrientIdentity(chosen).name,category:chosen.category,unit:spec.unit,amount:result,
        operator:chosen.operator,sources:items.flatMap(({sources})=>sources)}];
    });
    saved?.set(measure.basis,base);
  }
  const results=base.flatMap((entry)=>{
    const amount=Number((entry.amount*measure.factor).toPrecision(12));
    return Number.isFinite(amount)?[{...entry,amount}]:[];
  });
  return {nutrients:results,...(!results.length&&{reason:'No readable, compatible amounts on this portion basis. Prepared or conflicting readings are excluded.'})};
}
