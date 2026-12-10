import { catalogueLifetime,rememberCatalogue,savedCatalogue } from './catalogue-cache.ts';
import { connected } from '../offline/connectivity.ts';
import { asRecord } from '../../../shared/label-text.ts';
import { cataloguePath, isCatalogueItem } from '../../../shared/catalogue.ts';
import type { CatalogueItem } from '../../../shared/catalogue.ts';

export type CatalogueLookup = { candidates:CatalogueItem[]; identified?:CatalogueItem; error?:string; retryAfter?:number };
const cache = new Map<string,{result:CatalogueLookup;time:number}>();
let pausedUntil=0;

/** Read existing results without initiating a new catalogue request. */
export function cachedCatalogue(category: string) {
  if (!category) return [];
  return [...cache.values()].filter(({time})=>Date.now()-time<20*60_000)
    .flatMap(({result})=>result.candidates).filter(({source})=>source.categories.includes(category)).slice(0,18);
}

export function clearCatalogueMemory() { cache.clear(); }

export async function lookupCatalogue(category:string,code:string,signal:AbortSignal,send:typeof fetch=fetch):Promise<CatalogueLookup> {
  const params=new URLSearchParams();
  if (category) params.set('category',category);
  if (code) params.set('barcode',code);
  const key=params.toString();
  signal.throwIfAborted();
  const cached=cache.get(key);
  if (cached && Date.now()-cached.time < (connected()?20*60_000:catalogueLifetime)) return cached.result;
  if (!connected()) {
    const local=await savedCatalogue(category,key);
    signal.throwIfAborted();
    return { candidates:local?.candidates ?? [], identified:local?.identified, error:local
      ? 'Showing saved catalogue records. Retrieval dates appear with each product.'
      : 'Catalogue search needs internet. FoodLens can still check saved products.' };
  }
  if (pausedUntil>Date.now()) return {candidates:[],retryAfter:Math.ceil((pausedUntil-Date.now())/1000),
    error:'Open Food Facts is rate limited. Saved scans can still be used.'};
  const response=await send(`${cataloguePath}?${key}`,{signal,credentials:'omit'});
  if (response.status===429) {
    const header=Number(response.headers.get('Retry-After'));
    const retryAfter=Number.isFinite(header)&&header>0?Math.min(header,86400):60;
    pausedUntil=Date.now()+retryAfter*1000;
    return {candidates:[],retryAfter,error:'Open Food Facts is rate limited. Saved scans can still be used.'};
  }
  const payload=asRecord(await response.json());
  signal.throwIfAborted();
  if (!response.ok || !Array.isArray(payload?.candidates)) throw new Error('Catalogue response unavailable');
  const result={candidates:payload.candidates.slice(0,18).filter(isCatalogueItem),
    identified:isCatalogueItem(payload.identified)?payload.identified:undefined,
    error:typeof payload.error==='string'?payload.error.slice(0,200):undefined};
  if (!result.error) {
    if (cache.size>=16) cache.delete(cache.keys().next().value!);
    const time=Date.now();
    cache.set(key,{result,time});
    if (category) void rememberCatalogue(new URLSearchParams({category}).toString(),{candidates:result.candidates},time);
  }
  return result;
}
