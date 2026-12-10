import { useLanguage } from '../features/i18n/LanguageProvider';
import { LogAction } from '../features/nutrition/LogAction';
import {useState} from 'react';
import {Link} from 'react-router-dom';
import {PageHeading,Panel} from '../components/ui';
import {useAuth} from '../features/cloud/AuthProvider';
import {historyKey,parseHistory} from '../features/cloud/history';
import {workspaceKey} from '../features/cloud/policy';
import {productIdentity} from '../features/comparison/compare';
import {useComparison} from '../features/comparison/ComparisonProvider';
import {AddToBasket} from '../features/basket/AddToBasket';
import {AnalysisResult} from '../features/scanner/AnalysisResult';
import {ClaimVerification} from '../features/claims/ClaimVerification';
import {SourceCredit} from '../features/alternatives/Alternatives';

export function ScanHistory() {
  const {t:uiText,format}=useLanguage();
  const {owner}=useAuth();
  const key=workspaceKey(historyKey,owner);
  const [entries,setEntries]=useState(()=>{try{return parseHistory(localStorage.getItem(key));}catch{return [];}});
  const [query,setQuery]=useState('');
  const [opened,setOpened]=useState('');
  const [confirm,setConfirm]=useState('');
  const [message,setMessage]=useState('');
  const {products,change}=useComparison();
  const selected=entries.find(({id})=>id===opened);
  function remove(id:string) {
    const next=id==='all'?[]:entries.filter((entry)=>entry.id!==id);
    try {localStorage.setItem(key,JSON.stringify({version:1,entries:next}));setEntries(next);setConfirm('');}
    catch {setMessage('History could not be updated on this device.');}
  }
  return <>
    <PageHeading title={uiText("Scan History")}>Reopen saved readings without sending another scan. Cloud copies are managed in Account Settings.</PageHeading>
    <Panel className="comparison-panel">
      <div className="comparison-toolbar"><label className="field-label">{uiText("Search saved products")}<input className="field" value={query} onChange={(event)=>setQuery(event.target.value)}/></label>
        <Link className="text-link" to="/scanner">{uiText("Open Food Scanner")}</Link>
        {!!entries.length&&<button className="button secondary" type="button" onClick={()=>setConfirm('all')}>{uiText("Clear device history")}</button>}</div>
      {confirm&&<div className="comparison-toolbar mt-2"><p>{confirm==='all'?'Delete all saved scans':'Delete this saved scan'} from this device?</p>
        <div className="flex gap-2"><button className="button secondary" type="button" onClick={()=>remove(confirm)}>{uiText("Confirm deletion")}</button>
          <button className="text-link" type="button" onClick={()=>setConfirm('')}>{uiText("Cancel")}</button></div></div>}
      {message&&<p role="alert">{message}</p>}
      {!entries.length&&<p className="muted mt-3">Save a product from the scanner to start your history.</p>}
      <ul className="row-list mt-3">{entries.filter(({product})=>{
        const {name,brand}=productIdentity(product.result);
        return `${name} ${brand??''}`.toLowerCase().includes(query.trim().toLowerCase());
      }).map(({id,product,scannedAt})=>{
        const {name,brand}=productIdentity(product.result);
        return <li key={id}><div><strong>{name}</strong><p className="muted">{brand} · {format.date(new Date(scannedAt))}</p>
          <SourceCredit product={product}/></div>
          <div className="flex flex-wrap gap-2"><button className="button secondary" type="button" onClick={()=>setOpened(id)}>{uiText("Reopen analysis")}</button>
            <button className="button secondary" type="button" disabled={products.length>=4||products.some((item)=>item.id===id)}
              onClick={()=>change({type:'save',product})}>{uiText("Add to comparison")}</button>
            <AddToBasket product={product}/>
            <LogAction product={product}/>
            <button className="text-link" type="button" onClick={()=>setConfirm(id)}>{uiText("Delete")}{name}</button></div>
        </li>;
      })}</ul>
    </Panel>
    {selected && (selected.product.source?<Panel className="comparison-panel">
      <h2>{productIdentity(selected.product.result).name}</h2><SourceCredit product={selected.product}/>
      <p className="muted">Community catalogue data. Allergy information may be incomplete.</p>
      <ul className="row-list">{selected.product.result.nutrients.map((item,index)=><li key={index}>
        <span>{item.originalName} · {item.basis}</span><span>{item.printedValue} {item.unit}</span></li>)}</ul>
      {selected.product.result.readings.filter(({field})=>['ingredients','additives','declared_allergens','precautionary_allergens','warnings'].includes(field))
        .map(({field,value},index)=><p key={index}>{field.replaceAll('_',' ')} · {value}</p>)}
    </Panel>:<div key={selected.id}><AnalysisResult result={selected.product.result} photoCount={selected.product.photoCount}/>
      <ClaimVerification scan={selected.product.result} files={[]}/></div>)}
  </>;
}
