import { useConnectivity } from '../features/offline/connectivity';
import { deleteWorkspaceDrafts } from '../features/offline/drafts';
import { useLanguage } from '../features/i18n/LanguageProvider';
import {useEffect,useRef,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {PageHeading,Panel} from '../components/ui';
import {useAuth} from '../features/cloud/AuthProvider';
import {cloudConfigured} from '../features/cloud/client';
import {cloudRepository} from '../features/cloud/repository';
import {describeDataset,digest,emptyDataset,groupKeys,groups,mergeGuest,readDataset,sameDataset,writeDataset} from '../features/cloud/datasets';
import type {Group} from '../features/cloud/datasets';
import {chooseSync,guest,workspaceKey} from '../features/cloud/policy';
import type {Baseline} from '../features/cloud/policy';

type LocalMeta={enabled:Group[];bases:Partial<Record<Group,Baseline>>;pending:Group[]};
const blank:LocalMeta={enabled:[],bases:{},pending:[]};
function readMeta(key:string):LocalMeta {
  try {
    const value=JSON.parse(localStorage.getItem(key)??'null');
    if (!value) return blank;
    return {enabled:groupKeys.filter((group)=>Array.isArray(value.enabled)&&value.enabled.includes(group)),
      pending:groupKeys.filter((group)=>Array.isArray(value.pending)&&value.pending.includes(group)),
      bases:Object.fromEntries(groupKeys.flatMap((group)=>{
        const entry=value.bases?.[group];
        return entry && Number.isSafeInteger(entry.revision) && entry.revision>0 && /^[a-f0-9]{64}$/.test(entry.digest) ? [[group,entry]]:[];
      }))};
  } catch {return blank;}
}
const notify=(key:string,newValue:string|null)=>window.dispatchEvent(new StorageEvent('storage',{key,newValue}));
type Conflict={revision:number;local:Record<string,unknown>;remote:Record<string,unknown>};
type Job={controller:AbortController;timer:number};
type Choice='device'|'cloud'|'erase';

export function Account() {
  const {t:uiText}=useLanguage();
  const auth=useAuth();
  if (!auth.ready) return <p role="status">{uiText("Checking your account…")}</p>;
  if (!auth.session || !auth.client) return <div className="account-shell">
    <PageHeading title={uiText("Account Settings")}>{uiText("Manage optional cloud copies of your FoodLens data.")}</PageHeading>
    <Panel className="p-5"><p>{cloudConfigured?'Sign in to open your private workspace.':'Cloud accounts are unavailable in this build. Guest features remain available.'}</p>
      <div className="flex gap-3 mt-3">{cloudConfigured&&<Link to="/signin" className="button primary">{uiText("Sign In")}</Link>}<Link to="/" className="text-link">{uiText("Continue as Guest")}</Link></div></Panel>
  </div>;
  return <SignedAccount key={auth.owner}/>;
}

function SignedAccount() {
  const online=useConnectivity();
  const {t:uiText}=useLanguage();
  const {client,session,owner}=useAuth();
  const navigate=useNavigate();
  const key=workspaceKey('sync.v1',owner);
  const [meta,setMeta]=useState(()=>readMeta(key));
  const metaRef=useRef(meta);
  const [busy,setBusy]=useState(false);
  const [statuses,setStatuses]=useState<Partial<Record<Group,string>>>({});
  const [conflicts,setConflicts]=useState<Partial<Record<Group,Conflict>>>({});
  const [notice,setNotice]=useState('');
  const [guestChosen,setGuestChosen]=useState<Group[]>([]);
  const [confirm,setConfirm]=useState<{kind:Group;choice:Choice}|{choice:'purge'}>();
  const [deletion,setDeletion]=useState('');
  const [title,setTitle]=useState(()=>String(local('comparisons').title??'My comparison'));
  const [selectedComparison,setSelectedComparison]=useState('');
  const [removeOnSignOut,setRemoveOnSignOut]=useState(false);
  const current=useRef<Job>(undefined);
  const repository=cloudRepository(client!,owner);
  useEffect(()=>()=>{current.current?.controller.abort();window.clearTimeout(current.current?.timer);},[]);
  useEffect(()=>{
    function sync(event:StorageEvent) {
      if (event.key!==key && event.key!==null) return;
      const next=readMeta(key);metaRef.current=next;setMeta(next);
    }
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[key]);
  function local(group:Group,source=owner) {
    try {return readDataset(group,source,localStorage);} catch {return emptyDataset(group);}
  }
  function metadata(update:(previous:LocalMeta)=>LocalMeta) {
    const next=update(metaRef.current);
    localStorage.setItem(key,JSON.stringify(next));
    metaRef.current=next;
    setMeta(next);
  }
  function status(group:Group,text:string) {setStatuses((previous)=>({...previous,[group]:text}));}
  function record(group:Group,revision:number,hash:string) {
    metadata((previous)=>({...previous,pending:previous.pending.filter((item)=>item!==group),
      bases:{...previous.bases,...(revision?{[group]:{revision,digest:hash}}:{})}}));
    setConflicts((old)=>({...old,[group]:undefined}));
    status(group,revision?'Synced':'No cloud copy yet');
  }
  function start():Job|undefined {
    if (current.current) return;
    const controller=new AbortController();
    const job={controller,timer:window.setTimeout(()=>controller.abort('timeout'),15000)};
    current.current=job;setBusy(true);setNotice('');
    return job;
  }
  function finish(job:Job) {
    window.clearTimeout(job.timer);
    if (current.current===job) {current.current=undefined;setBusy(false);}
  }
  async function syncOne(group:Group,signal:AbortSignal) {
    if (!metaRef.current.enabled.includes(group)) return;
    try {
      metadata((old)=>({...old,pending:[...new Set([...old.pending,group])]}));
      if (!navigator.onLine) {status(group,'Synchronization pending · offline');return;}
      status(group,'Checking cloud copy…');
      const device=readDataset(group,owner,localStorage);
      const remote=await repository.read(group,signal);
      const [deviceHash,remoteHash]=await Promise.all([digest(device),digest(remote.data)]);
      signal.throwIfAborted();
      if (!metaRef.current.enabled.includes(group)) return;
      const choice=chooseSync(true,deviceHash,remoteHash,metaRef.current.bases[group],remote.revision);
      if (!sameDataset(device,local(group))) {status(group,'Device changed during synchronization. Retry to review the latest copy.');return;}
      if (choice==='synced') {record(group,remote.revision,remoteHash);return;}
      if (choice==='pull') {
        writeDataset(group,owner,remote.data,localStorage,notify);
        if (group==='comparisons') setTitle(String(remote.data.title));
        record(group,remote.revision,remoteHash);
        return;
      }
      if (choice==='push') {
        const result=await repository.save(group,remote.revision,device,signal);
        if (!result.conflict) {
          record(group,result.revision,deviceHash);
          if (!sameDataset(device,local(group))) status(group,'Cloud copy saved. New device edits are pending.');
          return;
        }
        const latest=await repository.read(group,signal);
        setConflicts((old)=>({...old,[group]:{revision:latest.revision,local:local(group),remote:latest.data}}));
      } else setConflicts((old)=>({...old,[group]:{revision:remote.revision,local:device,remote:remote.data}}));
      status(group,'Review conflicting changes');
    } catch {
      if (signal.reason==='timeout'||!signal.aborted) status(group,'Synchronization failed. Device data is still available. Retry when connected.');
    }
  }
  async function synchronize(selected:Group[]) {
    if(!online) return;
    const job=start();
    if (!job) return;
    try {for (const group of selected) {if (job.controller.signal.aborted) break;await syncOne(group,job.controller.signal);}}
    finally {finish(job);}
  }
  async function importGuest() {
    const job=start();
    if (!job) return;
    try {
      const selected:Group[]=[];
      const blocked:string[]=[];
      for (const group of guestChosen) {
        const device=readDataset(group,owner,localStorage);
        const data=mergeGuest(group,device,readDataset(group,guest,localStorage));
        if (!data) {blocked.push(groups[group]);continue;}
        writeDataset(group,owner,data,localStorage,notify);
        if (group==='comparisons') setTitle(String(data.title));
        selected.push(group);
      }
      metadata((old)=>({...old,enabled:[...new Set([...old.enabled,...selected])]}));
      for (const group of selected) await syncOne(group,job.controller.signal);
      if (!job.controller.signal.aborted) setNotice(blocked.length
        ? `Different device copies need review before import: ${blocked.join(', ')}. Your guest workspace was preserved.`
        : 'Selected guest data copied into this account workspace. Your guest workspace was preserved.');
    } catch {if (!job.controller.signal.aborted) setNotice('Import could not complete. Guest data has not been deleted.');}
    finally {finish(job);}
  }
  async function resolve(group:Group,choice:Choice) {
    const job=start();
    if (!job) return;
    const signal=job.controller.signal;
    setConfirm(undefined);
    try {
      const reviewed=conflicts[group];
      const latest=await repository.read(group,signal);
      if (choice!=='erase' && (!reviewed || latest.revision!==reviewed.revision)) {
        setConflicts((old)=>({...old,[group]:{revision:latest.revision,local:local(group),remote:latest.data}}));
        status(group,'Cloud data changed again. Review the latest copies.');
        return;
      }
      if (choice==='cloud') {
        if (!reviewed || !sameDataset(local(group),reviewed.local)) {
          setConflicts((old)=>({...old,[group]:{revision:latest.revision,local:local(group),remote:latest.data}}));
          status(group,'Device data changed. Review the latest copies.');
          return;
        }
        const hash=await digest(latest.data);
        signal.throwIfAborted();
        writeDataset(group,owner,latest.data,localStorage,notify);
        if (group==='comparisons') setTitle(String(latest.data.title));
        record(group,latest.revision,hash);
        return;
      }
      const proposed=choice==='erase'?emptyDataset(group):readDataset(group,owner,localStorage);
      if (choice==='device'&&reviewed&&!sameDataset(proposed,reviewed.local)) {
        setConflicts((old)=>({...old,[group]:{revision:latest.revision,local:proposed,remote:latest.data}}));
        status(group,'Device data changed. Review the latest copies.');
        return;
      }
      const result=await repository.save(group,latest.revision,proposed,signal);
      if (result.conflict) {status(group,'Cloud data changed. Retry and review the latest copy.');return;}
      const hash=await digest(proposed);
      signal.throwIfAborted();
      record(group,result.revision,hash);
      if (choice==='erase') {
        metadata((old)=>({...old,enabled:old.enabled.filter((item)=>item!==group)}));
        status(group,'Cloud data removed. Device copy retained and sync disabled.');
      }
    } catch {
      if (signal.reason==='timeout'||!signal.aborted) status(group,'Cloud operation failed. Device data was retained.');
    } finally {finish(job);}
  }
  async function purge() {
    if ('indexedDB' in window) await deleteWorkspaceDrafts(owner);
    const prefix=workspaceKey('',owner);
    for (const name of Object.keys(localStorage)) if (name.startsWith(prefix)) {
      localStorage.removeItem(name);notify(name,null);
    }
    metaRef.current=blank;setMeta(blank);setStatuses({});setConflicts({});setTitle('My comparison');
  }
  async function signOut() {
    const job=start();
    if (!job) return;
    try {
      const result=await client!.auth.signOut({scope:'local'});
      if (result.error) throw result.error;
      if (removeOnSignOut) await purge();
      navigate('/',{replace:true});
    } catch {setNotice('Could not sign out. Try again when connected.');}
    finally {finish(job);}
  }
  async function exportData() {
    const job=start();
    if (!job) return;
    const signal=job.controller.signal;
    try {
      const cloud=Object.fromEntries(await Promise.all(groupKeys.map(async (group)=>[group,(await repository.read(group,signal)).data])));
      const device=Object.fromEntries(groupKeys.map((group)=>[group,readDataset(group,owner,localStorage)]));
      signal.throwIfAborted();
      const file=new Blob([JSON.stringify({version:1,email:session?.user.email,device,cloud},null,2)],{type:'application/json'});
      const url=URL.createObjectURL(file);
      const link=document.createElement('a');link.href=url;link.download='foodlens-personal-data.json';link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setNotice('Exported synced and device data. The file may contain private household information.');
    } catch {if (signal.reason==='timeout'||!signal.aborted) setNotice('Cloud export could not finish. Reconnect and retry.');}
    finally {finish(job);}
  }
  async function requestDeletion() {
    const job=start();
    if (!job) return;
    try {
      await repository.requestDeletion(deletion,job.controller.signal);
      setDeletion('');setNotice('Deletion request recorded. An operator must process it. Device data and guest data are retained until you remove them.');
    } catch {if (job.controller.signal.reason==='timeout'||!job.controller.signal.aborted) setNotice('The deletion request could not be recorded. Retry when connected.');}
    finally {finish(job);}
  }

  function namedComparison(action:'save'|'restore'|'remove') {
    try {
      const device=readDataset('comparisons',owner,localStorage);
      const snapshots=Array.isArray(device.savedComparisons)?device.savedComparisons:[];
      const nextTitle=title.trim().slice(0,80);
      const selected=snapshots.find((entry)=>entry.title===selectedComparison);
      if (action==='save' && nextTitle && Array.isArray(device.products) && device.products.length) {
        if (snapshots.some((entry)=>entry.title===nextTitle) && !window.confirm('Replace the named comparison with this device copy?')) return;
        const snapshot={title:nextTitle,basis:device.basis,products:device.products};
        writeDataset('comparisons',owner,{...device,title:nextTitle,savedComparisons:[snapshot,...snapshots.filter(({title})=>title!==nextTitle)].slice(0,8)},localStorage,notify);
        setSelectedComparison(nextTitle);
      } else if (action==='restore' && selected) {
        writeDataset('comparisons',owner,{...device,...selected},localStorage,notify);
        setTitle(selected.title);
      } else if (action==='remove' && selected) {
        if (!window.confirm('Remove this named comparison from this device?')) return;
        writeDataset('comparisons',owner,{...device,savedComparisons:snapshots.filter((item)=>item!==selected)},localStorage,notify);
        setSelectedComparison('');
      } else {status('comparisons','Add products and enter a name first.');return;}
      status('comparisons','Saved on this device');
    } catch {status('comparisons','Browser storage is unavailable');}
  }
  const savedComparisons=local('comparisons').savedComparisons;
  const guestGroups=groupKeys.filter((group)=>!sameDataset(local(group,guest),emptyDataset(group)));
  return <>
    <PageHeading title={uiText("Account Settings")}>{uiText("Manage authentication and choose which FoodLens information to keep in your account.")}</PageHeading>
    <Panel className="comparison-panel">
      <h2>{uiText("Signed in")}</h2><p className="mt-1">{session?.user.email??'Email not available'}</p>
      {session?.user.email && <Link className="text-link" to="/forgot-password">Request a password reset</Link>}
      <div className="basket-choices mt-3"><label><input type="checkbox" disabled={busy} checked={removeOnSignOut}
        onChange={(event)=>setRemoveOnSignOut(event.target.checked)}/>Remove this account’s device copies when signing out</label></div>
      <p className="muted mt-2">Signing out switches to the separate guest workspace. Saved cloud copies stay in your account.</p>
      <button type="button" className="button secondary mt-2" disabled={busy} onClick={()=>void signOut()}>{uiText("Sign out")}</button>
      <Link className="text-link ml-3" to="/history">{uiText("Scan History")}</Link>
    </Panel>
    {!!guestGroups.length && <Panel className="comparison-panel">
      <h2>{uiText("Existing guest data")}</h2><p className="muted mt-1">Keep it on this device, or choose what to copy into this account and sync. Photos are excluded.</p>
      <fieldset className="account-choices mt-3" disabled={busy}><legend>Choose information to import</legend>
        {guestGroups.map((group)=><label key={group}><input type="checkbox" checked={guestChosen.includes(group)} onChange={(event)=>
          setGuestChosen(event.target.checked?[...guestChosen,group]:guestChosen.filter((value)=>value!==group))}/>
          <span><strong>{groups[group]}</strong><small className="block muted">{describeDataset(group,local(group,guest))}</small></span></label>)}
      </fieldset>
      <div className="flex flex-wrap gap-2 mt-3">
        <button type="button" className="button primary" disabled={busy||!guestChosen.length} onClick={()=>void importGuest()}>Import and sync selected data</button>
        <button type="button" className="button secondary" disabled={busy} onClick={()=>{setGuestChosen([]);setNotice('Guest data stays on this device.');}}>Keep on this device</button></div>
    </Panel>}
    <Panel className="comparison-panel">
      <h2>{uiText("Cloud synchronization")}</h2>
      {!online && <p role="status" className="muted">{uiText('Reconnect to sync enabled groups. Your device changes remain saved.')}</p>}
      <p className="muted mt-1">Each checkbox gives permission to sync that group when you choose Sync. Profile names, dietary notes and allergy selections are sensitive. Photos, unsaved proposals and other accounts remain separate.</p>
      <div className="comparison-toolbar mt-3">
        <label className="field-label">Comparison name<input className="field" value={title} disabled={busy} maxLength={80} onChange={(event)=>setTitle(event.target.value)}/></label>
        <button type="button" className="button secondary" disabled={busy} onClick={()=>{
          try {writeDataset('comparisons',owner,{...readDataset('comparisons',owner,localStorage),title},localStorage,notify);status('comparisons','Saved on this device');}
          catch {status('comparisons','Browser storage is unavailable');}
        }}>Save comparison name</button>
      </div>
      <div className="flex flex-wrap gap-2 mt-2">
        <button type="button" className="button secondary" disabled={busy} onClick={()=>namedComparison('save')}>Save named comparison</button>
        {Array.isArray(savedComparisons)&&savedComparisons.length>0 && <>
          <label className="field-label">Saved comparison<select className="field" value={selectedComparison} onChange={(event)=>setSelectedComparison(event.target.value)}>
            <option value="">Choose saved comparison</option>{savedComparisons.map(({title})=><option key={title}>{title}</option>)}</select></label>
          <button type="button" className="button secondary" disabled={busy||!selectedComparison} onClick={()=>namedComparison('restore')}>Restore comparison</button>
          <button type="button" className="text-link" disabled={busy||!selectedComparison} onClick={()=>namedComparison('remove')}>Remove named comparison</button>
        </>}
      </div>
      <div className="account-choices mt-3">
        {groupKeys.map((group)=><section className="basket-summary-card" key={group} aria-label={groups[group]}>
          <label><input type="checkbox" disabled={busy} checked={meta.enabled.includes(group)} onChange={(event)=>{
            try {
              const on=event.target.checked;
              metadata((old)=>({...old,enabled:on?[...new Set([...old.enabled,group])]:old.enabled.filter((item)=>item!==group)}));
              status(group,on?'Saved on this device · Ready to sync':'Saved on this device · Sync disabled');
            } catch {status(group,'Consent could not be saved on this device');}
          }}/><span><strong>{groups[group]}</strong><small className="block muted">{describeDataset(group,local(group))}</small></span></label>
          <p className="mt-1" role="status">{statuses[group]??(meta.pending.includes(group)?'Synchronization pending · Retry when connected'
            :meta.bases[group]?'Previously synced · Check for changes':'Saved on this device')}</p>
          <div className="flex flex-wrap gap-2 mt-2">
            <button className="button secondary" type="button" disabled={!online||busy||!meta.enabled.includes(group)} onClick={()=>void synchronize([group])}>Sync or retry</button>
            <button className="text-link" type="button" disabled={busy} onClick={()=>setConfirm({kind:group,choice:'erase'})}>Remove cloud copy</button>
          </div>
          {conflicts[group]&&<details className="comparison-original" open><summary>Review device and cloud copies</summary>
            <p className="muted mt-2">Choose a copy deliberately. This replaces the other copy for this group.</p>
            <details className="comparison-original"><summary>Device data</summary><pre className="account-conflict">{JSON.stringify(conflicts[group]?.local,null,2)}</pre></details>
            <details className="comparison-original"><summary>Cloud data</summary><pre className="account-conflict">{JSON.stringify(conflicts[group]?.remote,null,2)}</pre></details>
            <div className="flex flex-wrap gap-2 mt-2">
              <button type="button" className="button secondary" disabled={busy} onClick={()=>setConfirm({kind:group,choice:'device'})}>Use this device copy</button>
              <button type="button" className="button secondary" disabled={busy} onClick={()=>setConfirm({kind:group,choice:'cloud'})}>Use cloud copy</button>
            </div>
          </details>}
        </section>)}
      </div>
      <button type="button" className="button primary mt-3" disabled={!online||busy||!meta.enabled.length} onClick={()=>void synchronize(meta.enabled)}>Sync enabled data</button>
    </Panel>
    <Panel className="comparison-panel">
      <h2>{uiText("Privacy controls")}</h2>
      <div className="flex flex-wrap gap-2 mt-3">
        <button type="button" className="button secondary" disabled={busy} onClick={()=>void exportData()}>Export personal data</button>
        <button type="button" className="button secondary" disabled={busy} onClick={()=>setConfirm({choice:'purge'})}>Remove account data from this device</button>
      </div>
      <details className="comparison-original"><summary>Request account deletion</summary>
        <p className="muted mt-2">A request goes to the project operator for review. It does not delete your account immediately. You can separately remove your cloud copies or device data above.</p>
        <div className="comparison-toolbar mt-2"><label className="field-label">Type DELETE to confirm<input className="field" value={deletion} onChange={(event)=>setDeletion(event.target.value)}/></label>
          <button type="button" className="button secondary" disabled={busy||deletion!=='DELETE'} onClick={()=>void requestDeletion()}>Request deletion</button></div>
      </details>
      {confirm&&<div className="basket-summary-card mt-3" role="group" aria-label="Confirm data change">
        <p>{confirm.choice==='purge'?'Remove all local data for this account? Your guest workspace and cloud copies will remain.':
          `${confirm.choice==='erase'?'Remove the cloud copy of':confirm.choice==='device'?'Replace the cloud copy of':'Replace the device copy of'} ${groups[confirm.kind].toLowerCase()}?`}</p>
        <div className="flex gap-2 mt-2">
          <button type="button" className="button secondary" disabled={busy} onClick={()=>{
            if (confirm.choice==='purge') {
              void purge().then(()=>setNotice('Account data removed from this device.')).catch(()=>setNotice('This browser could not clear all local data.'));
              setConfirm(undefined);
            } else void resolve(confirm.kind,confirm.choice);
          }}>Confirm data change</button><button type="button" className="text-link" onClick={()=>setConfirm(undefined)}>{uiText("Cancel")}</button>
        </div>
      </div>}
    </Panel>
    <p className="muted mt-2" role="status">{busy?'Account operation in progress…':notice}</p>
  </>;
}
