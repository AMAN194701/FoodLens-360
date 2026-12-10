import { diaryKey, parseDiary } from '../nutrition/store.ts';
import {asRecord} from '../../../shared/label-text.ts';
import {parseProfileStore,storageKey} from '../profiles/profiles.ts';
import {parseComparison,comparisonKey} from '../comparison/store.ts';
import {productIdentity} from '../comparison/compare.ts';
import {basketKey,parseBasket} from '../basket/store.ts';
import {historyKey,parseHistory} from './history.ts';
import {stripImages,workspaceKey} from './policy.ts';

export const groups={profiles:'Household profiles and allergies',history:'Saved scans and history',comparisons:'Saved comparison',
  baskets:'Active and named grocery baskets',preferences:'Theme and sidebar preferences', nutrition:'Private nutrition logs and targets'} as const;
export type Group=keyof typeof groups;
export const groupKeys=Object.keys(groups) as Group[];
const comparisonMeta='foodlens.comparison.cloud-meta.v1';
const themeKey='foodlens.theme';
const sidebarKey='foodlens.sidebar';
export const comparisonBasisKey='foodlens.comparison.basis.v1';
type Dataset=Record<string,unknown>;
export type LocalData={getItem:(key:string)=>string|null;setItem:(key:string,value:string)=>void;removeItem:(key:string)=>void};
const enc=(value:unknown)=>JSON.stringify(value);
const basis=(value:unknown)=>value==='hundred_g'||value==='hundred_ml'||value==='serving'?value:undefined;

function json(raw:string|null):unknown {
  try {return raw===null?undefined:JSON.parse(raw);} catch {return;}
}
function named(value:unknown) {return typeof value==='string'&&value.trim()?value.trim().slice(0,80):'My comparison';}

function comparisonSnapshot(value:unknown) {
  const data=asRecord(value);
  return {title:named(data?.title),...(basis(data?.basis)&&{basis:basis(data?.basis)}),products:parseComparison(enc({version:1,products:data?.products}))};
}
export function normalizeDataset(kind:Group,value:unknown):Dataset {
  const data=asRecord(stripImages(value));
  switch(kind) {
    case 'nutrition': return parseDiary(enc(data??{}));
    case 'profiles': return parseProfileStore(enc(data??{}));
    case 'history': return {version:1,entries:parseHistory(enc(data??{})).map((entry)=>{
      const identity=productIdentity(entry.product.result);
      return {...entry,name:identity.name,...(identity.brand&&{brand:identity.brand}),...(identity.category&&{category:identity.category})};
    })};
    case 'comparisons': {
      const snapshots=Array.isArray(data?.savedComparisons)?data.savedComparisons.slice(0,8).map(comparisonSnapshot):[];
      const savedComparisons=[...new Map(snapshots.map((entry)=>[entry.title,entry])).values()];
      return {version:1,...comparisonSnapshot(data),savedComparisons};
    }
    case 'baskets': {
      const {library:_library,undo:_undo,savedPlans,budget,...plan}=parseBasket(enc(data??{}));
      return {...plan,...(budget!==undefined&&{budget}),savedPlans:savedPlans??[]};
    }
    case 'preferences': return {version:1,...(['light','dark','system'].includes(String(data?.theme))&&{theme:data?.theme}),
      ...(['expanded','collapsed'].includes(String(data?.sidebar))&&{sidebar:data?.sidebar})};
  }
}
export const emptyDataset=(kind:Group)=>normalizeDataset(kind,undefined);

export function readDataset(kind:Group,owner:string,storage:LocalData):Dataset {
  const get=(key:string)=>storage.getItem(workspaceKey(key,owner));
  switch(kind) {
    case 'nutrition':return normalizeDataset(kind,json(get(diaryKey)));
    case 'profiles':return normalizeDataset(kind,json(get(storageKey)));
    case 'history':return normalizeDataset(kind,json(get(historyKey)));
    case 'comparisons':return normalizeDataset(kind,{...asRecord(json(get(comparisonKey))),...asRecord(json(get(comparisonMeta))),
      basis:get(comparisonBasisKey)??undefined});
    case 'baskets':return normalizeDataset(kind,json(get(basketKey)));
    case 'preferences':return normalizeDataset(kind,{theme:get(themeKey),sidebar:get(sidebarKey)});
  }
}

export function writeDataset(kind:Group,owner:string,payload:unknown,storage:LocalData,notify:(key:string,value:string|null)=>void=()=>{}) {
  const checked=normalizeDataset(kind,payload);
  const set=(base:string,value:string|null)=>{
    const key=workspaceKey(base,owner);
    if (value===null) storage.removeItem(key); else storage.setItem(key,value);
    notify(key,value);
  };
  switch(kind) {
    case 'profiles': {
      const local=parseProfileStore(storage.getItem(workspaceKey(storageKey,owner)));
      const cloud=parseProfileStore(enc(checked));
      const profiles=cloud.profiles.map((profile)=>{
        const picture=local.profiles.find(({id})=>id===profile.id)?.picture;
        return picture?{...profile,picture}:profile;
      });
      set(storageKey,enc({...cloud,profiles}));
      break;
    }
    case 'nutrition':set(diaryKey,enc(checked));break;
    case 'history':set(historyKey,enc(checked));break;
    case 'comparisons': {
      const keep=parseComparison(storage.getItem(workspaceKey(comparisonKey,owner)));
      const products=parseComparison(enc(checked)).map((product)=>{
        const same=keep.find((entry)=>entry.id===product.id&&sameDataset(entry.result,product.result));
        return same?.thumbnail?{...product,thumbnail:same.thumbnail}:product;
      });
      set(comparisonMeta,enc({title:checked.title,savedComparisons:checked.savedComparisons}));
      set(comparisonKey,enc({version:1,products}));
      set(comparisonBasisKey,basis(checked.basis)??null);
      break;
    }
    case 'baskets': {
      const local=parseBasket(storage.getItem(workspaceKey(basketKey,owner)));
      set(basketKey,enc({...checked,library:local.library}));
      break;
    }
    case 'preferences':set(themeKey,typeof checked.theme==='string'?checked.theme:null);set(sidebarKey,typeof checked.sidebar==='string'?checked.sidebar:null);break;
  }
}

function canonical(value:unknown):unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value!=='object') return value;
  return Object.fromEntries(Object.entries(value).filter(([,field])=>field!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0)
    .map(([name,field])=>[name,canonical(field)]));
}
export const sameDataset=(a:unknown,b:unknown)=>enc(canonical(a))===enc(canonical(b));
export async function digest(value:unknown) {
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(enc(canonical(value))));
  return [...new Uint8Array(hash)].map((b)=>b.toString(16).padStart(2,'0')).join('');
}
export function mergeGuest(kind:Group,local:Dataset,guestData:Dataset):Dataset|undefined {
  if (sameDataset(local,guestData) || sameDataset(guestData,emptyDataset(kind))) return local;
  if (sameDataset(local,emptyDataset(kind))) return guestData;
  if (kind!=='profiles' && kind!=='history') return;
  const field=kind==='profiles'?'profiles':'entries';
  const original=local[field];
  const incoming=guestData[field];
  if (!Array.isArray(original)||!Array.isArray(incoming)) return;
  const result=new Map(original.map((item)=>[item.id,item]));
  for (const item of incoming) {
    const found=result.get(item.id);
    if (found && !sameDataset(found,item)) return;
    result.set(item.id,item);
  }
  if (result.size>(kind==='history'?50:100)) return;
  return {...local,[field]:[...result.values()]};
}

export function describeDataset(kind:Group,data:Dataset) {
  switch(kind) {
    case 'nutrition':return `${Array.isArray(data.entries)?data.entries.length:0} consumption entries, with dates, portions, notes, saved evidence and profile targets. May reveal sensitive health information.`;
    case 'profiles':return `${Array.isArray(data.profiles)?data.profiles.length:0} profiles, including names, goals and allergies. Photos stay on this device.`;
    case 'history':return `${Array.isArray(data.entries)?data.entries.length:0} saved analyses with label text and source references.`;
    case 'comparisons':return `${Array.isArray(data.products)?data.products.length:0} comparison products and ${Array.isArray(data.savedComparisons)?data.savedComparisons.length:0} named comparisons with label evidence, bases and prices.`;
    case 'baskets':return `${Array.isArray(data.items)?data.items.length:0} active basket lines and ${Array.isArray(data.savedPlans)?data.savedPlans.length:0} named plans. Includes budgets, prices and assigned household IDs.`;
    case 'preferences':return 'Theme and sidebar settings.';
  }
}
