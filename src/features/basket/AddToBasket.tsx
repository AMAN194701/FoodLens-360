import {useLanguage} from '../i18n/LanguageProvider';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBasket } from 'lucide-react';
import { resizeProfilePicture } from '../profiles/profile-picture';
import type { ComparisonProduct, SuccessfulScan } from '../comparison/store';
import { useBasket } from './BasketProvider';
import { maxLines } from './store';

export function AddToBasket({product,onAdded}:{product:ComparisonProduct; onAdded?:()=>void}) {
  const {t}=useLanguage();
  const {basket,change}=useBasket();
  const [failed,setFailed]=useState(false);
  const added=basket.items.some((line)=>line.product.id===product.id);
  return added ? <Link to="/basket" className="text-link">In basket</Link> :
    <><button className="button secondary" type="button" disabled={basket.items.length>=maxLines} onClick={()=>{
      if (change({type:'add',product})) onAdded?.();
      else setFailed(true);
    }}><ShoppingBasket size={16} aria-hidden="true" /> Add to basket</button>
    {failed&&<p role="alert">{t('Could not save the basket on this device. Check browser storage and try again.')}</p>}</>;
}

export function ScanBasketActions({scan,files,photoCount=files.length,onAdded}:{scan:SuccessfulScan;files:File[];photoCount?:number;onAdded?:()=>void}) {
  const {t}=useLanguage();
  const {basket,change}=useBasket();
  const [failed,setFailed]=useState(false);
  const [id]=useState(()=>crypto.randomUUID?.()??[...crypto.getRandomValues(new Uint32Array(4))].join('-'));
  const [pending,setPending]=useState(false);
  const active=useRef(true);
  useEffect(()=>{
    active.current=true;
    return ()=>{active.current=false;};
  },[]);
  const added=basket.items.some(({product})=>product.id===id);
  const saved=basket.library.some((product)=>product.id===id);
  async function save(type:'add'|'save') {
    setPending(true);
    const product:ComparisonProduct={id,result:scan,photoCount};
    const first=files[0];
    if (first) {
      try {product.thumbnail=await resizeProfilePicture(first);} catch { /* Readings can be saved without an image. */ }
    }
    if (!active.current) return;
    const saved=change({type,product});
    setFailed(!saved);
    if (saved && type==='add') onAdded?.();
    setPending(false);
  }
  return <div className="flex flex-wrap gap-2 mt-3">
    {added ? <Link to="/basket" className="text-link">View basket</Link> :
      <button className="button secondary" type="button" disabled={pending||basket.items.length>=maxLines} onClick={()=>void save('add')}>Add to basket</button>}
    {!onAdded && (saved ? <p role="status">Scan saved in this browser</p> : <button className="button secondary" type="button" disabled={pending}
      onClick={()=>void save('save')}>Save scan for later</button>)}
    {failed&&<p role="alert">{t('Could not save the basket on this device. Check browser storage and try again.')}</p>}
  </div>;
}
