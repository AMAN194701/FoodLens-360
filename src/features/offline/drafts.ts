import { isAnalysis, maxPhotos } from '../../../shared/packaged-food.ts';
import type { Analysis } from '../../../shared/packaged-food.ts';
import { transaction } from './db.ts';

const photoBytes = 10 * 1024 * 1024;
export const workspaceDraftLimit = 8;
export const workspaceByteLimit = 50 * 1024 * 1024;
const leaseMs = 60_000;
type Attempts = { attempts: number; retryAt: number; approvedAt: number; leasedUntil?: number; lease?: string };
type Result = Extract<Analysis,{status:'success'}>;

export type ScanDraft = {
  version: 1; owner: string; id: string; createdAt: number; updatedAt: number; files: File[];
  job?: Attempts; result?: Result; photoCount: number;
};
type DraftState = 'offline'|'pending'|'waiting'|'running';
export function draftState(job: Attempts | undefined,online: boolean,now=Date.now()):DraftState {
  if ((job?.leasedUntil ?? 0)>now) return 'running';
  if (!online) return 'offline';
  if ((job?.retryAt ?? 0)>now) return 'waiting';
  return 'pending';
}
export function validateDraftPhotos(files: File[]) {
  return Array.isArray(files) && files.length>0 && files.length<=maxPhotos
    && files.every((file)=>file instanceof File && /^image\/(?:jpeg|png|webp)$/.test(file.type) && file.size>0 && file.size<=photoBytes);
}
const validKey=(value:string)=>/^[\w-]{1,100}$/.test(value);
function validDraft(item:ScanDraft,owner:string) {
  return item?.version===1 && item.owner===owner && validKey(item.id) && Number.isFinite(item.createdAt)
    && Array.isArray(item.files) && Number.isInteger(item.photoCount) && item.photoCount>0 && item.photoCount<=maxPhotos
    && (item.result ? item.files.length===0 && isAnalysis(item.result) && item.result.status==='success' : validateDraftPhotos(item.files));
}
export function draftsFor(owner:string) {
  return transaction<ScanDraft[]>('readonly',(store,done)=>{
    const request=store.index('workspace').getAll(owner);
    request.onsuccess=()=>done((request.result as ScanDraft[]).filter((item)=>validDraft(item,owner)).sort((a,b)=>b.updatedAt-a.updatedAt));
  });
}
export function saveDraft(owner:string,files:File[],existing?:ScanDraft,now=Date.now()) {
  if (!validKey(owner) || !validateDraftPhotos(files) || (existing && existing.owner!==owner)) return Promise.reject(new Error('Invalid draft'));
  const id=existing?.id ?? crypto.randomUUID();
  return transaction<ScanDraft>('readwrite',(store,done,fail)=>{
    const request=store.index('workspace').getAll(owner);
    request.onsuccess=()=>{
      const all=(request.result as ScanDraft[]).filter((item)=>validDraft(item,owner));
      const original=all.find((item)=>item.id===id);
      const siblings=all.filter((item)=>item.id!==id);
      if ((existing && existing.updatedAt!==original?.updatedAt) || (original?.job?.leasedUntil ?? 0)>now) {
        fail(new Error('The draft changed in another tab. Reopen the saved draft.'));return;
      }
      const bytes=[...siblings.flatMap((item)=>item.files),...files].reduce((sum,file)=>sum+file.size,0);
      if (siblings.length>=workspaceDraftLimit || bytes>workspaceByteLimit) {fail(new Error('Draft storage limit reached'));return;}
      const item:ScanDraft={version:1,owner,id,createdAt:original?.createdAt ?? now,updatedAt:Math.max(now,(original?.updatedAt ?? 0)+1),
        files,photoCount:files.length};
      store.put(item);
      done(item);
    };
  });
}
export function deleteDraft(owner:string,id:string) {
  return transaction<void>('readwrite',(store,done)=>{store.delete([owner,id]);done();});
}

/** Acquires an atomic, expiring lease only after the scanner's explicit Analyze action. */
export function approveDraft(owner:string,draft:ScanDraft,now=Date.now()) {
  return transaction<ScanDraft | undefined>('readwrite',(store,done)=>{
    const request=store.get([owner,draft.id]);
    request.onsuccess=()=>{
      const current=request.result as ScanDraft|undefined;
      if (!current || !validDraft(current,owner) || current.result || current.updatedAt!==draft.updatedAt || draftState(current.job,true,now)!=='pending') {
        done(undefined);return;
      }
      const item={...current,job:{attempts:(current.job?.attempts ?? 0)+1,retryAt:0,approvedAt:now,leasedUntil:now+leaseMs,lease:crypto.randomUUID()}};
      store.put(item);
      done(item);
    };
  });
}

export function settleDraft(approved:ScanDraft, result?:Result, retrySeconds?:number, cancelled=false, now=Date.now()) {
  return transaction<void>('readwrite',(store,done)=>{
    const request=store.get([approved.owner,approved.id]);
    request.onsuccess=()=>{
      const current=request.result as ScanDraft|undefined;
      const lease=approved.job?.lease;
      if (current?.job && lease && current.job.lease===lease) {
        const retryAt=cancelled || result ? 0 : now + Math.min(retrySeconds ? retrySeconds*1000 : 1000 * 2**Math.min(current.job.attempts,8),86_400_000);
        store.put({...current,...(result ? {result,files:[]} : {}),job:{attempts:current.job.attempts,approvedAt:current.job.approvedAt,retryAt}});
      }
      done();
    };
  });
}

export function deleteWorkspaceDrafts(owner:string) {
  return transaction<void>('readwrite',(store,done)=>{
    const request=store.index('workspace').getAllKeys(owner);
    request.onsuccess=()=>{for(const key of request.result)store.delete(key);done();};
  });
}
