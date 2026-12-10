import { useLanguage } from '../i18n/LanguageProvider';
import {useRef} from 'react';
import {useProfiles} from '../profiles/ProfileProvider';
import type {ComparisonProduct,SuccessfulScan} from '../comparison/store';
import {useDiary} from './DiaryProvider';
import {noProfile} from './store';

export function LogAction({product,scan,photoCount=1,profile}:{product?:ComparisonProduct;scan?:SuccessfulScan;photoCount?:number;profile?:string}) {
  const {t:uiText}=useLanguage();
  const {open}=useDiary();
  const {activeProfile}=useProfiles();
  const id=useRef<string>(undefined);
  return <button type="button" className="button secondary" onClick={()=>{
    id.current??=crypto.randomUUID();
    const source=product??(scan&&{id:id.current,photoCount,result:scan});
    if (source) open(source,profile??activeProfile?.id??noProfile);
  }}>{uiText("Log Consumption")}</button>;
}
