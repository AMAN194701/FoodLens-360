import { asRecord } from '../../../shared/label-text.ts';
import { currencies, parseComparison } from '../comparison/store.ts';
import type { ComparisonProduct, Currency, Purchase } from '../comparison/store.ts';
import { modeLabels } from './solver.ts';
import type { Mode } from './solver.ts';

export const basketKey='foodlens.basket.v1';
export const maxLines=24;
const maxLibrary=48;
export const maxPackages=99;
export const periods = {trip:'Shopping trip',week:'Week',month:'Month'} as const;
export const priorities = {profile:'Use profile goals', balanced:'Balanced nutrition', lower_sugar:'Lower added sugar',high_protein:'Higher protein',
  higher_fibre:'Higher fibre',lower_sodium:'Lower sodium',lower_saturated:'Lower saturated fat',savings:'Lower spending'} as const;
export type Priority=keyof typeof priorities;
export type BasketItem = {
  id:string; product:ComparisonProduct; quantity:number; minimum:number; maximum:number;
  locked:boolean; substitute:boolean; resize:boolean; preferBrand:boolean; members:string[]; requiredCategory?:string;
  packOverride?: { amount: number; unit: 'g' | 'mL' };
};
type BasketPlan = {
  version:1; currency:Currency; period:keyof typeof periods; budget?:number; caps:Record<string, number>;
  shopping:'individual'|'household'; members:string[]; mode:Mode; priority:Priority;
  items:BasketItem[];
};
export type Basket = BasketPlan & {library:ComparisonProduct[]; undo?:BasketItem[];
  savedPlans?: {title:string;plan:BasketPlan}[]};
function planOf(basket:Basket): BasketPlan {
  const {version,currency,period,budget,caps,shopping,members,mode,priority,items}=basket;
  return {version,currency,period,budget,caps,shopping,members,mode,priority,items};
}
export function emptyBasket(): Basket {
  return {version:1,currency:'INR',period:'trip',caps:{},shopping:'individual',members:[],mode:'balanced',priority:'profile',items:[],library:[]};
}

const validId=(value:unknown): value is string => typeof value==='string' && /^[\w-]{1,80}$/.test(value);
const ids=(value:unknown)=>Array.isArray(value)?[...new Set(value.filter(validId))].slice(0,24):[];
const money=(value:unknown): value is number=>typeof value==='number' && Number.isSafeInteger(value) && value>=0 && value<=1e12;
export function toMinor(value:unknown) {
  if (typeof value!=='number' || !Number.isFinite(value) || value<0) return;
  const rounded=Math.round(value*100);
  return money(rounded) && Math.abs(value*100-rounded)<0.00001 ? rounded : undefined;
}
export const validCap=(value:string)=>/^(?:en:[a-z0-9]+(?:-[a-z0-9]+)*|uncategorized)$/.test(value) && value.length<=90;
const count=(value:unknown,fallback:number)=>typeof value==='number' && Number.isInteger(value) && value>=1 && value<=maxPackages ? value : fallback;

function savedProduct(value:unknown) {
  if (!value) return;
  const result=parseComparison(JSON.stringify({version:1,products:[value]}))[0];
  if (result?.purchase && toMinor(result.purchase.amount)===undefined) return {...result,purchase:undefined};
  return result;
}
function savedItem(value:unknown): BasketItem | undefined {
  const item=asRecord(value);
  const product=savedProduct(item?.product);
  if (!product || !item || !validId(item.id)) return;
  const quantity=count(item.quantity,1);
  const requiredCategory=typeof item.requiredCategory==='string' && validCap(item.requiredCategory)?item.requiredCategory:undefined;
  const rawPack=asRecord(item.packOverride);
  const packOverride=rawPack && typeof rawPack.amount==='number' && Number.isFinite(rawPack.amount) && rawPack.amount>0 && rawPack.amount<=100000
    && (rawPack.unit==='g' || rawPack.unit==='mL') ? { amount: rawPack.amount, unit: rawPack.unit } as const : undefined;
  return {id:item.id,product,quantity,minimum:Math.min(quantity,count(item.minimum,quantity)),maximum:count(item.maximum,maxPackages),
    locked:item.locked===true,substitute:item.substitute!==false,resize:item.resize===true,preferBrand:item.preferBrand===true,members:ids(item.members),
    ...(requiredCategory && {requiredCategory}), ...(packOverride && {packOverride})};
}
function unique<T extends {id:string}>(items:T[]) {
  return [...new Map(items.map((item)=>[item.id,item])).values()];
}
export function parseBasket(raw:string|null): Basket {
  const initial=emptyBasket();
  if (!raw) return initial;
  try {
    const item=asRecord(JSON.parse(raw));
    if (item?.version!==1) return initial;
    const config=asRecord(item.caps);
    const caps=Object.fromEntries(Object.entries(config??{}).slice(0,maxLines).filter(([key,value])=>validCap(key)&&money(value))) as Record<string,number>;
    const lines=(value:unknown)=>unique(Array.isArray(value)?value.slice(0,maxLines).flatMap((item)=>savedItem(item)??[]):[]);
    return {...initial,caps,currency:currencies.find((currency)=>currency===item.currency)??initial.currency,
      period:Object.keys(periods).find((key)=>key===item.period) as Basket['period'] || initial.period,
      budget:money(item.budget)?item.budget:undefined,members:ids(item.members),
      shopping:item.shopping==='household'?'household':'individual',
      mode:Object.keys(modeLabels).find((key)=>key===item.mode) as Mode || initial.mode,
      priority:Object.keys(priorities).find((key)=>key===item.priority) as Priority || initial.priority,
      items:lines(item.items),undo:Array.isArray(item.undo)?lines(item.undo):undefined,
      ...(Array.isArray(item.savedPlans) && {savedPlans:item.savedPlans.slice(0,4).flatMap((value)=>{
        const saved=asRecord(value);
        const plan=asRecord(saved?.plan);
        const title=typeof saved?.title==='string'?saved.title.trim().slice(0,60):'';
        return title && plan?.version===1 ? [{title,plan:planOf(parseBasket(JSON.stringify({...plan,savedPlans:undefined,library:[]})))}] : [];
      })}),
      library:unique(Array.isArray(item.library)?item.library.slice(0,maxLibrary).flatMap((entry)=>savedProduct(entry)??[]):[]),
    };
  } catch { return initial; }
}

type Settings=Partial<Omit<Basket,'version'|'items'|'library'|'undo'|'savedPlans'>>;
type Change = {type:'add'|'save';product:ComparisonProduct}
  | {type:'update';id:string;patch?:Partial<Omit<BasketItem,'id'|'product'>>;purchase?:Purchase|null}
  | {type:'settings';patch:Settings} | {type:'remove';id:string}
  | {type:'apply';items:BasketItem[]} | {type:'restore'|'clear'}
  | {type:'save-plan';title:string} | {type:'load-plan'|'delete-plan';title:string};

export function changeBasket(state:Basket, action:Change):Basket {
  switch(action.type) {
    case 'save-plan': {
      const title=action.title.trim().slice(0,60);
      return title ? {...state,savedPlans:[{title,plan:planOf(state)},...(state.savedPlans??[]).filter((entry)=>entry.title!==title)].slice(0,4)} : state;
    }
    case 'load-plan': {
      const plan=state.savedPlans?.find((item)=>item.title===action.title)?.plan;
      return plan?{...state,...plan,undo:undefined}:state;
    }
    case 'delete-plan': return {...state,savedPlans:state.savedPlans?.filter(({title})=>title!==action.title)};
    case 'settings': return {...state,...action.patch};
    case 'add':
    case 'save': {
      const {product}=action;
      if (action.type==='add' && (state.items.length>=maxLines || state.items.some(({product:item})=>item.id===product.id))) return state;
      const library=[product,...state.library.filter(({id})=>id!==product.id)].slice(0,maxLibrary);
      if (action.type==='save') return {...state,library};
      return {...state,library,items:[...state.items,{id:product.id,product,quantity:1,minimum:1,maximum:maxPackages,
        locked:false,substitute:true,resize:false,preferBrand:false,members:[]}]};
    }
    case 'update': {
      const items=state.items.map((line)=>{
        if (line.id!==action.id) return line;
        const next={...line,...action.patch};
        next.quantity=count(next.quantity,line.quantity);
        const follows=action.patch?.quantity!==undefined && line.minimum===line.quantity;
        next.minimum=Math.min(next.quantity,count(follows?next.quantity:next.minimum,line.minimum));
        next.maximum=count(next.maximum,maxPackages);
        if (action.purchase!==undefined) next.product={...next.product,purchase:action.purchase??undefined};
        return next;
      });
      const product=items.find(({id})=>id===action.id)?.product;
      return {...state,items,library:product && action.purchase!==undefined?[product,...state.library.filter(({id})=>id!==product.id)].slice(0,maxLibrary):state.library};
    }
    case 'remove': return {...state,items:state.items.filter(({id})=>id!==action.id)};
    case 'clear': return {...state,undo:state.items,items:[]};
    case 'apply': return {...state,undo:state.items,items:action.items,
      library:unique([...state.library.filter(({id})=>!action.items.some(({product})=>product.id===id)),...action.items.map(({product})=>product)]).slice(-maxLibrary)};
    case 'restore': return state.undo ? {...state,items:state.undo,undo:undefined}:state;
  }
}
