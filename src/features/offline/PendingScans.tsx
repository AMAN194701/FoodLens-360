import { catalogueSize,clearCatalogue } from '../alternatives/catalogue-cache';
import { clearCatalogueMemory } from '../alternatives/catalogue-client';
import {useEffect,useState} from 'react';
import {useLanguage} from '../i18n/LanguageProvider';
import {useConnectivity} from './connectivity';
import {deleteDraft,draftsFor,draftState,saveDraft,validateDraftPhotos,watchDrafts} from './drafts';
import type {ScanDraft} from './drafts';

const statuses = {offline:'Waiting for internet access',pending:'Ready for manual analysis',waiting:'Retry later',running:'Analysis in progress'};
export function PendingScans({owner,files,opened,onOpen,refresh,compactSave=false}:{owner:string;files:File[];opened?:ScanDraft;
  onOpen:(draft?:ScanDraft)=>void;refresh:number;compactSave?:boolean}) {
  const {t,format}=useLanguage();
  const online=useConnectivity();
  const [drafts,setDrafts]=useState<ScanDraft[]>([]);
  const [message,setMessage]=useState('');
  const [failed,setFailed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [catalogue,setCatalogue]=useState<number>();
  const [confirmation,setConfirmation]=useState('');
  const [tick,setTick]=useState(0);
  useEffect(()=>watchDrafts(owner,()=>setTick((value)=>value+1)),[owner]);
  useEffect(()=>{
    let mounted=true;
    void draftsFor(owner).then((items)=>{if(mounted){setDrafts(items);setFailed(false);}}).catch(()=>{if(mounted)setFailed(true);});
    return ()=>{mounted=false;};
  },[owner,refresh,tick]);
  useEffect(()=>{
    const now=Date.now();
    const next=Math.min(...drafts.flatMap(({job})=>[job?.retryAt ?? 0,job?.leasedUntil ?? 0]).filter((time)=>time>now));
    if (!Number.isFinite(next)) return;
    const timer=window.setTimeout(()=>setTick((value)=>value+1),next-now+25);
    return ()=>window.clearTimeout(timer);
  },[drafts]);
  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      const draft=await saveDraft(owner,files,opened && !opened.result ? opened : undefined);
      onOpen(draft);
      setTick((value)=>value+1);
      setMessage('Draft saved on this device.');
    } catch (failure) {
      setMessage(failure instanceof Error && failure.message==='The draft changed in another tab. Reopen the saved draft.'
        ? failure.message
        : 'Pending draft storage is unavailable or full. Keep your current photos open and try freeing storage.');
    } finally {setBusy(false);}
  }
  async function remove(id:string) {
    setBusy(true);
    try {
      await deleteDraft(owner,id);
      if(opened?.id===id) onOpen();
      setTick((value)=>value+1);
      setMessage('Draft deleted.');
      setConfirmation('');
    } catch {setMessage('Pending draft storage is unavailable or full. Keep your current photos open and try freeing storage.');}
    finally {setBusy(false);}
  }
  const statusText = message || (failed ? 'Pending draft storage is unavailable or full. Keep your current photos open and try freeing storage.' : '');
  if (compactSave) return <div className="scanner-save-later">
    <button className="button secondary" type="button" disabled={busy||!validateDraftPhotos(files)||!!opened?.result}
      onClick={()=>void save()}>{t(opened?'Update draft':'Save for later')}</button>
    {!!statusText && <p role="status" className="muted mt-2 scanner-pending-status">{t(statusText)}</p>}
  </div>;
  return <><details className="scanner-pending-details">
    <summary className="scanner-pending-summary">{t('Saved drafts & storage')}{drafts.length ? ` (${format.number(drafts.length)})` : ''}</summary>
    <div className="scanner-pending-body">
    <p className="muted mt-1">{t('Save photos on this device only when you choose Save draft. They are sent only when you choose Analyze Product.')}</p>
    <div className="flex flex-wrap items-center gap-2 mt-2">
      <button className="button secondary" type="button" disabled={busy||!validateDraftPhotos(files)||!!opened?.result}
        onClick={()=>void save()}>{t(opened?'Update draft':'Save draft')}</button>
      {opened && <button className="button secondary" type="button" disabled={busy} onClick={()=>onOpen()}>{t('Close draft')}</button>}
    </div>
    {!statusText && !drafts.length && <p role="status" className="muted mt-2">{t('No saved drafts.')}</p>}
    <details className="mt-3" onToggle={(event)=>{
      if (event.currentTarget.open) void catalogueSize().then(setCatalogue).catch(()=>setCatalogue(undefined));
    }}>
      <summary className="text-link">{t('Device storage')}</summary>
      <p className="muted">{t('Saved catalogue searches')}: {catalogue===undefined?'—':format.number(catalogue)}</p>
      <button type="button" className="button secondary" disabled={!catalogue} onClick={()=>void clearCatalogue().then(()=>{
        clearCatalogueMemory();setCatalogue(0);
      }).catch(()=>setMessage('Pending draft storage is unavailable or full. Keep your current photos open and try freeing storage.'))}>{t('Clear saved catalogue searches')}</button>
    </details>
    {!!drafts.length && <ul className="row-list mt-2">{drafts.map((draft)=><li key={draft.id}>
      <div><strong>{format.date(new Date(draft.createdAt))} · {format.time(new Date(draft.createdAt))}</strong>
        <p>{t(draft.result?'Analysis complete':statuses[draftState(draft.job,online)])} · {t('Photos')}: {format.number(draft.photoCount)}</p></div>
      <div className="flex flex-wrap gap-2">
        {opened?.id!==draft.id && <button className="button secondary" type="button" disabled={busy} onClick={()=>onOpen(draft)}>
          {t(draft.result?'Reopen analysis':'Open draft')}
        </button>}
        <button className="text-link" type="button" disabled={busy} onClick={()=>setConfirmation(draft.id)}>{t('Delete draft')}</button>
        {confirmation===draft.id && <div className="flex flex-wrap gap-2" role="group" aria-label={t('Delete draft')}>
          <button type="button" className="button secondary" disabled={busy} onClick={()=>void remove(draft.id)}>{t('Confirm deletion')}</button>
          <button type="button" className="button secondary" onClick={()=>setConfirmation('')}>{t('Cancel')}</button>
        </div>}
      </div>
    </li>)}</ul>}
    </div>
  </details>
  {!!statusText && <p role="status" className="muted mt-2 scanner-pending-status">{t(statusText)}</p>}
  </>;
}
