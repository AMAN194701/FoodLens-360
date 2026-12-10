import { asRecord } from '../shared/label-text.ts';
import { catalogueFields, categoryPattern, readCatalogueItem } from '../shared/catalogue.ts';
import type { CatalogueItem } from '../shared/catalogue.ts';
import { isBarcode } from '../shared/product-match.ts';

type Query = { category: string; barcode: string };
export type CatalogueResponse = { candidates: CatalogueItem[]; identified?: CatalogueItem; retrieved: number; returned: number; error?: string; retryAfter?: number };
export interface CatalogueProvider {
  search(query: Query, send: typeof fetch): Promise<CatalogueResponse>;
}
const host = 'https://world.openfoodfacts.org';
const maxBytes = 350_000;
const maxResults = 18;
class CatalogueError extends Error {
  readonly wait?: number;
  constructor(_status: number, wait?: number) { super('Catalogue request failed'); this.wait = wait; }
}
async function responseBody(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new CatalogueError(502);
  const decoder = new TextDecoder();
  let output = '';
  let count = 0;
  try {
    while (true) {
      const { done,value } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > maxBytes) throw new CatalogueError(502);
      output += decoder.decode(value,{stream:true});
    }
    return asRecord(JSON.parse(output + decoder.decode()));
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
async function fetchRecord(url: URL, send: typeof fetch) {
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    try {
      response = await send(url, { redirect:'manual', signal:AbortSignal.timeout(4000),
        headers:{'User-Agent':'FoodLens360/0.1 (https://github.com/AMAN194701/FoodLens-360)','Accept':'application/json'} });
    } catch {
      if (attempt === 0) continue;
      throw new CatalogueError(503);
    }
    if (response.status === 429) {
      const header = response.headers.get('Retry-After') ?? '';
      const time = /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header)-Date.now())/1000);
      await response.body?.cancel();
      throw new CatalogueError(429, Math.min(86400,Math.max(1,Number.isFinite(time) ? time : 60)));
    }
    if (response.status === 404) { await response.body?.cancel(); return; }
    if (!response.ok) {
      await response.body?.cancel();
      if (attempt === 0 && response.status >= 500) continue;
      throw new CatalogueError(503);
    }
    const json = await responseBody(response);
    if (!json) throw new CatalogueError(502);
    return json;
  }
}

const openFoodFacts: CatalogueProvider = {
  async search({category,barcode},send) {
    const retrieved = Date.now();
    let identified;
    let error: string | undefined;
    let retryAfter: number | undefined;
    const candidates: CatalogueItem[] = [];
    let returned = 0;
    if (barcode) {
      const url = new URL(`/api/v2/product/${barcode}.json`,host);
      url.searchParams.set('fields',catalogueFields);
      try {
        const body = await fetchRecord(url,send);
        const match = readCatalogueItem(body?.product,retrieved);
        if (match?.source.barcode.padStart(14,'0') === barcode.padStart(14,'0')) identified = match;
      } catch (err) {
        error = 'Barcode lookup is temporarily unavailable.';
        if (err instanceof CatalogueError) retryAfter = err.wait;
      }
    }
    if (category && !retryAfter) {
      const url = new URL('/api/v2/search',host);
      url.search = new URLSearchParams({categories_tags:category,countries_tags:'en:india',page_size:String(maxResults),fields:catalogueFields}).toString();
      try {
        const response = await fetchRecord(url,send);
        if (!Array.isArray(response?.products)) throw new CatalogueError(502);
        returned = response.products.length;
        for (const raw of response.products.slice(0,maxResults)) {
          const item = readCatalogueItem(raw,retrieved);
          if (item?.source.india && item.source.categories.includes(category)) candidates.push(item);
        }
      } catch (err) {
        error = 'Open Food Facts search is temporarily unavailable. Saved scans can still be evaluated.';
        if (err instanceof CatalogueError) retryAfter = err.wait;
      }
    }
    return {candidates,identified,retrieved,returned,error,retryAfter};
  },
};

export function createCatalogueHandler(provider: CatalogueProvider = openFoodFacts) {
  const cache = new Map<string,CatalogueResponse>();
  const inflight = new Map<string,Promise<CatalogueResponse>>();
  let recent: number[] = [];
  let paused = 0;
  const respond = (body: unknown,status=200,seconds?:number) => Response.json(body,{
    status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff', ...(seconds ? {'Retry-After':String(seconds)} : {})},
  });
  return async (request: Request, send: typeof fetch) => {
    const url = new URL(request.url);
    if (request.method !== 'GET') return respond({error:'Use GET for catalogue lookups.'},405);
    if (request.headers.get('Sec-Fetch-Site') === 'cross-site' || (request.headers.has('Origin') && request.headers.get('Origin') !== url.origin)) return respond({error:'Use the FoodLens page.'},403);
    const category = url.searchParams.get('category') ?? '';
    const barcode = url.searchParams.get('barcode') ?? '';
    if ((!category && !barcode) || category.length > 90 || (category && !categoryPattern.test(category))
      || (barcode && (!/^\d{8,14}$/.test(barcode) || !isBarcode(barcode)))
      || [...url.searchParams.keys()].some((key)=>key !== 'category' && key !== 'barcode')) return respond({error:'Invalid category or barcode.'},400);
    const key = `${category}:${barcode}`;
    const now = Date.now();
    const saved = cache.get(key);
    if (saved && now - saved.retrieved < 20*60_000) return respond(saved);
    let pending = inflight.get(key);
    if (!pending) {
      recent = recent.filter((time)=>now-time<60_000);
      // Four new lookups per minute leave room for one retry per provider operation.
      if (now < paused || recent.length >= 4 || inflight.size >= 4) {
        const wait = Math.max(1,Math.ceil((paused-now)/1000),recent.length >=4 ? Math.ceil((recent[0]!+60_000-now)/1000) : 0);
        return respond({error:'Catalogue request limit reached. Try again later.'},429,wait);
      }
      recent.push(now);
      pending = provider.search({category,barcode},send).then((result) => {
        if (result.retryAfter) paused = Date.now()+result.retryAfter*1000;
        if (!result.error && !result.retryAfter) {
          if (cache.size >= 32) cache.delete(cache.keys().next().value!);
          cache.set(key,result);
        }
        return result;
      }).finally(()=>inflight.delete(key));
      inflight.set(key,pending);
    }
    try {
      const result = await pending;
      return respond(result,result.retryAfter ? 429 : 200,result.retryAfter);
    } catch { return respond({error:'Catalogue is temporarily unavailable.'},503); }
  };
}
export const handleCatalogue = createCatalogueHandler();
