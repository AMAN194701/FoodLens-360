import {asRecord} from '../../../shared/label-text.ts';
import {normalizeDataset} from './datasets.ts';
import type {Group} from './datasets.ts';
import type {SupabaseClient} from '@supabase/supabase-js';

function validCollections(kind:Group,raw:unknown,normalized:Record<string,unknown>) {
  const data=asRecord(raw);
  const sameCount=(a:unknown,b:unknown)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length;
  if (kind==='nutrition') {
    const covers=(a:unknown,b:unknown)=>Object.keys(asRecord(a)??{}).every((key)=>Object.hasOwn(asRecord(b)??{},key));
    return sameCount(data?.entries,normalized.entries) && covers(data?.snapshots,normalized.snapshots)
      && covers(data?.targets,normalized.targets) && Object.entries(asRecord(data?.targets)??{})
        .every(([key,value])=>sameCount(value,asRecord(normalized.targets)?.[key]));
  }
  if (kind==='profiles') return sameCount(data?.profiles,normalized.profiles);
  if (kind==='history') return sameCount(data?.entries,normalized.entries);
  const group=kind==='comparisons'?'savedComparisons':'savedPlans';
  const items=kind==='comparisons'?'products':'items';
  if (kind==='preferences') return true;
  const incoming=data?.[group];
  const parsed=normalized[group];
  return sameCount(data?.[items],normalized[items]) && sameCount(incoming,parsed)
    && Array.isArray(incoming)&&Array.isArray(parsed) && incoming.every((entry,index)=>{
      const checked=parsed[index];
      return kind==='comparisons'?sameCount(entry?.products,checked?.products):sameCount(entry?.plan?.items,checked?.plan?.items);
    });
}

function readRevision(value:unknown) {
  if (typeof value!=='number' || !Number.isSafeInteger(value)||value<0) throw new Error('Invalid cloud revision');
  return value;
}
export function cloudRepository(client:SupabaseClient,owner:string) {
  return {
    async read(kind:Group,signal:AbortSignal) {
      const {data,error}=await client.rpc('read_foodlens_dataset',{expected_owner:owner,dataset:kind}).abortSignal(signal);
      signal.throwIfAborted();
      if (error) throw error;
      const result=asRecord(data);
      const revision=readRevision(result?.revision);
      if (revision && asRecord(result?.data)?.version!==1) throw new Error('Unsupported cloud dataset');
      const normalized=normalizeDataset(kind,result?.data);
      if (revision && !validCollections(kind,result?.data,normalized)) throw new Error('Cloud records failed validation');
      return {revision,data:normalized,updatedAt:typeof result?.updatedAt==='string'?result.updatedAt:undefined};
    },
    async save(kind:Group,revision:number,payload:unknown,signal:AbortSignal) {
      const {data,error}=await client.rpc('save_foodlens_dataset',{expected_owner:owner,dataset:kind,expected_revision:revision,payload}).abortSignal(signal);
      signal.throwIfAborted();
      if (error) throw error;
      const result=asRecord(data);
      return {revision:readRevision(result?.revision),conflict:result?.conflict===true};
    },
    async requestDeletion(confirmation:string,signal:AbortSignal) {
      const {data,error}=await client.rpc('request_foodlens_deletion',{expected_owner:owner,confirmation}).abortSignal(signal);
      signal.throwIfAborted();
      if (error) throw error;
      if (typeof data!=='string') throw new Error('Account request unavailable');
      return data;
    },
  };
}
