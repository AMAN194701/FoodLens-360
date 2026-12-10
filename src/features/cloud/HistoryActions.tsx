import { useLanguage } from '../i18n/LanguageProvider';
import {useState} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from './AuthProvider';
import {historyKey,historyLimit,parseHistory,saveHistory} from './history';
import {workspaceKey} from './policy';
import type {ComparisonProduct,SuccessfulScan} from '../comparison/store';

export function HistoryAction({product,scan,photoCount=1}:{product?:ComparisonProduct;scan?:SuccessfulScan;photoCount?:number}) {
  const {t:uiText}=useLanguage();
  const {owner}=useAuth();
  const [id]=useState(()=>crypto.randomUUID?.()??[...crypto.getRandomValues(new Uint32Array(4))].join('-'));
  const [notice,setNotice]=useState('');
  function save() {
    const record=product??(scan&&{id,photoCount,result:scan});
    if (!record) return;
    const key=workspaceKey(historyKey,owner);
    try {
      const {thumbnail:_thumbnail,...safe}=record;
      const entries=parseHistory(localStorage.getItem(key));
      if (entries.some(({id})=>id===safe.id)) {
        setNotice('This analysis is already saved on this device.');
        return;
      }
      if (entries.length>=historyLimit) {
        setNotice('Scan history is full. Remove a saved analysis before adding another.');
        return;
      }
      const list=saveHistory(entries,safe);
      localStorage.setItem(key,JSON.stringify({version:1,entries:list}));
      setNotice('Saved to history on this device.');
    } catch {setNotice('Could not save history. Browser storage is unavailable.');}
  }
  return <div className="flex flex-wrap items-center gap-2 mt-2">
    <button className="button secondary" type="button" onClick={save}>{uiText("Save to scan history")}</button>
    <Link className="text-link" to="/history">{uiText("Scan History")}</Link>
    {notice&&<p role="status">{uiText(notice)}</p>}
  </div>;
}
