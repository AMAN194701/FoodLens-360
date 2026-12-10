import {isCatalogueItem} from '../../../shared/catalogue.ts';
import {catalogueStore,transaction} from '../offline/db.ts';
import type {CatalogueLookup} from './catalogue-client.ts';

export const catalogueLifetime=24*60*60_000;
const maxRecords=12;
type Entry={key:string;time:number;result:CatalogueLookup};

function validEntry(value:Entry,now:number) {
  return typeof value?.key==='string' && value.key.length<180 && Number.isFinite(value.time)
    && now-value.time>=0 && now-value.time<catalogueLifetime && Array.isArray(value.result?.candidates)
    && value.result.candidates.length<=18 && value.result.candidates.every(isCatalogueItem);
}
export async function savedCatalogue(category:string,key:string,now=Date.now()):Promise<CatalogueLookup|undefined> {
  if (typeof indexedDB==='undefined') return;
  try {
    return await transaction<CatalogueLookup|undefined>('readonly',(store,done)=>{
      const request=store.getAll();
      request.onsuccess=()=>{
        const entries=(request.result as Entry[]).filter((value)=>validEntry(value,now)).sort((a,b)=>b.time-a.time);
        const exact=entries.find((value)=>value.key===key);
        if (exact) {done({candidates:exact.result.candidates,identified:isCatalogueItem(exact.result.identified)?exact.result.identified:undefined});return;}
        const candidates=[...new Map(entries.flatMap(({result})=>result.candidates).filter(({source})=>category && source.categories.includes(category))
          .reverse().map((item)=>[item.id,item])).values()].slice(0,18);
        done(candidates.length?{candidates}:undefined);
      };
    },catalogueStore);
  } catch {return;}
}
export async function rememberCatalogue(key:string,result:CatalogueLookup,now=Date.now()) {
  if (typeof indexedDB==='undefined' || !result.candidates.length) return;
  const entry={key,time:now,result:{candidates:result.candidates,identified:result.identified}};
  if (!validEntry(entry,now)) return;
  try {
    await transaction<void>('readwrite',(store,done)=>{
      const request=store.getAll();
      request.onsuccess=()=>{
        const old=(request.result as Entry[]).filter((value)=>value.key!==key).sort((a,b)=>b.time-a.time);
        old.forEach((value,index)=>{
          if(index>=maxRecords-1 || !validEntry(value,now))store.delete(value.key);
        });
        store.put(entry);
        done();
      };
    },catalogueStore);
  } catch { /* Optional public catalogue storage must never block recommendations. */ }
}
export function clearCatalogue() {
  return transaction<void>('readwrite',(store,done)=>{store.clear();done();},catalogueStore);
}
export async function catalogueSize() {
  return transaction<number>('readonly',(store,done)=>{const request=store.count();request.onsuccess=()=>done(request.result);},catalogueStore);
}
