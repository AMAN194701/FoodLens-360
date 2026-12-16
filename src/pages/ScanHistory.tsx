import { useLanguage } from '../features/i18n/LanguageProvider';
import { AskCoach } from '../features/coach/handoff';
import {useRef, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {PendingScans} from '../features/offline/PendingScans';
import type {ScanDraft} from '../features/offline/drafts';
import { History } from 'lucide-react';
import { EmptyState, PageHeading, Panel } from '../components/ui';
import {useAuth} from '../features/cloud/AuthProvider';
import {historyKey,parseHistory,updateManualHistory} from '../features/cloud/history';
import {workspaceKey} from '../features/cloud/policy';
import {productIdentity} from '../features/comparison/compare';
import {useComparison} from '../features/comparison/ComparisonProvider';
import {AnalysisResult} from '../features/scanner/AnalysisResult';
import {ClaimVerification} from '../features/claims/ClaimVerification';
import {SourceCredit} from '../features/alternatives/Alternatives';
import {ManualLabelForm} from '../features/scanner/ManualLabelForm';
import type {ManualAnalysis} from '../../shared/packaged-food';

export function ScanHistory() {
  const {t:uiText,format}=useLanguage();
  const {owner}=useAuth();
  const key=workspaceKey(historyKey,owner);
  const [entries,setEntries]=useState(()=>{try{return parseHistory(localStorage.getItem(key));}catch{return [];}});
  const [query,setQuery]=useState('');
  const [opened,setOpened]=useState('');
  const [editing,setEditing]=useState(false);
  const [editStatus,setEditStatus]=useState<'saved'|'error'>();
  const manualDetails=useRef<HTMLDivElement>(null);
  const [confirm,setConfirm]=useState('');
  const [message,setMessage]=useState('');
  const {products,change}=useComparison();
  const navigate=useNavigate();
  const selected=entries.find(({id})=>id===opened);
  const selectedManual=selected?.product.result.source==='manual' ? selected.product.result.manual : undefined;
  function openAnalysis(id:string, edit=false) {
    setOpened(id);
    setEditing(edit);
    setEditStatus(undefined);
    if (edit) requestAnimationFrame(() => manualDetails.current?.focus());
  }
  function saveEdit(result:ManualAnalysis) {
    try {
      const updated=updateManualHistory(localStorage,key,opened,result);
      if (updated) {
        setEntries(updated);
        setEditing(false);
        setEditStatus('saved');
        requestAnimationFrame(() => manualDetails.current?.focus());
        return;
      }
    } catch { /* Keep the form open if storage access is denied. */ }
    setEditStatus('error');
  }
  function openDraft(draft?:ScanDraft) {
    if (!draft) return;
    try { sessionStorage.setItem('foodlens.open-draft.v1', JSON.stringify({owner:draft.owner,id:draft.id})); } catch { /* navigation still opens a fresh scanner */ }
    navigate('/scanner');
  }
  function remove(id:string) {
    const next=id==='all'?[]:entries.filter((entry)=>entry.id!==id);
    try {localStorage.setItem(key,JSON.stringify({version:1,entries:next}));setEntries(next);setConfirm('');}
    catch {setMessage('History could not be updated on this device.');}
  }
  return <>
    <PageHeading
      title={uiText("Scan History")}
      actions={<Link className="button secondary" to="/scanner">{uiText("Open Food Scanner")}</Link>}
    >
      Reopen saved label readings anytime on this device. Cloud backup can be enabled in Account Settings.
    </PageHeading>
    <Panel className="comparison-panel">
      <div className="comparison-toolbar"><label className="field-label">{uiText("Search saved products")}<input className="field" value={query} placeholder="Filter by product or brand" onChange={(event)=>setQuery(event.target.value)}/></label>
        {!!entries.length&&<button className="button secondary" type="button" onClick={()=>setConfirm('all')}>{uiText("Clear device history")}</button>}</div>
      {confirm&&<div className="comparison-toolbar mt-3"><p>{confirm==='all'?'Delete all saved scans':'Delete this saved scan'} from this device?</p>
        <div className="flex gap-2"><button className="button secondary" type="button" onClick={()=>remove(confirm)}>{uiText("Confirm deletion")}</button>
          <button className="button secondary" type="button" onClick={()=>setConfirm('')}>{uiText("Cancel")}</button></div></div>}
      {message&&<p role="alert" className="mt-2">{message}</p>}
      {!entries.length ? (
        <div className="mt-4">
          <EmptyState
            icon={History}
            title="No saved scans yet"
            description="Save a product from the scanner to start your history."
            actions={<Link className="button primary" to="/scanner">{uiText("Open Food Scanner")}</Link>}
          />
        </div>
      ) : (
      <ul className="row-list mt-3">{entries.filter(({product})=>{
        const {name,brand}=productIdentity(product.result);
        return `${name} ${brand??''}`.toLowerCase().includes(query.trim().toLowerCase());
      }).map(({id,product,scannedAt})=>{
        const {name,brand}=productIdentity(product.result);
        const date=new Date(scannedAt);
        return <li key={id}><div><strong>{name}</strong><p className="muted">{brand} · {product.result.source === 'manual'
          ? uiText('{date} at {time}', { date: format.date(date), time: format.time(date) }) : format.date(date)}</p>
          {product.result.source === 'manual' ? <p className="muted">{uiText('Manual entry')}</p> : <SourceCredit product={product}/>}</div>
          <div className="flex flex-wrap gap-2"><button className="button secondary" type="button" onClick={()=>openAnalysis(id)}>{uiText("Reopen analysis")}</button>
            {product.result.source==='manual' && <button className="button secondary" type="button" onClick={()=>openAnalysis(id,true)}>{uiText('Edit label values')}</button>}
            <button className="button secondary" type="button" disabled={products.length>=4||products.some((item)=>item.id===id)}
              onClick={()=>change({type:'save',product})}>{uiText("Add to comparison")}</button>
            <AskCoach attachment={{ product }}>Ask Coach</AskCoach>
            <button className="text-link" type="button" onClick={()=>setConfirm(id)}>{uiText("Delete")}{name}</button></div>
        </li>;
      })}</ul>)}
    </Panel>
    {selected && (editing && selectedManual ? <div key={selected.id} ref={manualDetails} tabIndex={-1}>
      {editStatus==='error' && <p role="alert" className="upload-errors">{uiText('Could not save this entry on this device. Your values are still here.')}</p>}
      <ManualLabelForm initialLabel={selectedManual} onAnalyze={saveEdit} onExit={()=>openAnalysis(selected.id)}/>
    </div> : selected.product.source?<Panel className="comparison-panel">
      <h2>{productIdentity(selected.product.result).name}</h2><SourceCredit product={selected.product}/>
      <p className="muted">Community catalogue data. Allergy information may be incomplete.</p>
      <ul className="row-list">{selected.product.result.nutrients.map((item,index)=><li key={index}>
        <span>{item.originalName} · {item.basis}</span><span>{item.printedValue} {item.unit}</span></li>)}</ul>
      {selected.product.result.readings.filter(({field})=>['ingredients','additives','declared_allergens','precautionary_allergens','warnings'].includes(field))
        .map(({field,value},index)=><p key={index}>{field.replaceAll('_',' ')} · {value}</p>)}
    </Panel>:<div key={selected.id} ref={selectedManual ? manualDetails : undefined} tabIndex={selectedManual ? -1 : undefined}>
      {selectedManual && editStatus==='saved' && <p role="status" className="muted mt-2">{uiText('Manual entry saved on this device.')}</p>}
      <AnalysisResult result={selected.product.result} photoCount={selected.product.photoCount}/>
      <div className="mt-3"><AskCoach attachment={{ product: selected.product }}>Ask the Nutrition Coach</AskCoach></div>
      <ClaimVerification scan={selected.product.result} files={[]}/></div>)}
    <Panel className="comparison-panel">
      <PendingScans owner={owner} files={[]} onOpen={openDraft} refresh={0} />
    </Panel>
  </>;
}
