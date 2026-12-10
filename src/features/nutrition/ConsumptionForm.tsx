import { useLanguage } from '../i18n/LanguageProvider';
import {useEffect,useId,useRef,useState} from 'react';
import {Select} from '../../components/Select';
import {productIdentity} from '../comparison/compare';
import type {ComparisonProduct} from '../comparison/store';
import {matchProfileAllergens} from '../profiles/allergen-match';
import {PersonalAllergenAlerts} from '../profiles/PersonalAllergenAlerts';
import {useProfiles} from '../profiles/ProfileProvider';
import {calculatePortion,portionLabels} from './portion';
import type {PortionUnit} from './portion';
import {calendarDate,meals,noProfile} from './store';
import type {EntryDraft,Meal} from './store';

export function ConsumptionForm({product,draft:initial,editing,save,cancel}:{
  product:ComparisonProduct;draft:EntryDraft;editing:boolean;save:(draft:EntryDraft)=>'saved'|'invalid'|'unavailable';cancel:()=>void;
}) {
  const {t:uiText}=useLanguage();
  const dialog=useRef<HTMLDialogElement>(null);
  const id=useId();
  const {store}=useProfiles();
  const [draft,setDraft]=useState(initial);
  const [quantity,setQuantity]=useState(initial.portion.quantity?String(initial.portion.quantity):'');
  const [error,setError]=useState('');
  useEffect(()=>{
    const element=dialog.current;
    element?.showModal();
    return ()=>element?.close();
  },[]);
  const profile=store.profiles.find(({id})=>id===draft.profile);
  const archived=draft.profile!==noProfile&&!profile;
  const warnings=[...product.result.readings,...product.result.conflicts.flatMap(({sources})=>sources)]
    .filter(({field})=>field==='warnings'||field==='declared_allergens'||field==='precautionary_allergens');
  const {name}=productIdentity(product.result);
  const preview=Number(quantity)>0?calculatePortion(product,{...draft.portion,quantity:Number(quantity)}):undefined;
  const displayWarnings=[...new Set(warnings.map(({value})=>value))];
  return <dialog ref={dialog} className="nutrition-dialog" aria-labelledby={id} onCancel={(event)=>{event.preventDefault();cancel();}}>
    <h2 id={id}>{editing?'Edit Consumption':'Log Consumption'}</h2>
    <p className="muted mt-1">{name} · {draft.origin==='manual'?'Manual nutrition source':draft.origin==='catalogue'?'Open Food Facts snapshot':'Package label snapshot'}</p>
    <form className="account-form mt-3" onSubmit={(event)=>{
      event.preventDefault();
      const valid=quantity.trim()&&Number(quantity)>0&&Number(quantity)<=1e6&&calendarDate(draft.day)&&draft.time;
      const outcome=valid ? save({...draft,portion:{...draft.portion,quantity:Number(quantity)}}) : 'invalid';
      if (outcome==='unavailable') setError('Could not save consumption on this device. Browser storage is unavailable or full. Your changes are still here. Try again when storage is available.');
      if (outcome==='invalid') setError('Check the portion and date. If the diary is full, remove an entry before trying again.');
    }}>
      <div className="basket-fields">
        <label className="field-label">{uiText("Quantity consumed")}<input className="field" type="number" required min="0.000001" max="1000000" step="any" value={quantity}
          onChange={(event)=>setQuantity(event.target.value)}/></label>
        <label className="field-label">{uiText("Quantity unit")}<Select value={draft.portion.unit} onChange={(event)=>setDraft({...draft,portion:{...draft.portion,unit:event.target.value as PortionUnit}})}>
          {Object.entries(portionLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select></label>
        <label className="field-label">{uiText("Date consumed")}<input className="field" type="date" required value={draft.day} onChange={(event)=>setDraft({...draft,day:event.target.value})}/></label>
        <label className="field-label">Time consumed<input className="field" type="time" required value={draft.time} onChange={(event)=>setDraft({...draft,time:event.target.value})}/></label>
        <label className="field-label">{uiText("Meal")}<Select aria-label={uiText("Meal")} value={draft.meal} onChange={(event)=>setDraft({...draft,meal:event.target.value as Meal})}>
          {Object.entries(meals).map(([key,label])=><option value={key} key={key}>{label}</option>)}</Select></label>
        <label className="field-label">Household profile<Select value={draft.profile} onChange={(event)=>setDraft({...draft,profile:event.target.value})}>
          <option value={noProfile}>No profile selected</option>{archived&&<option value={draft.profile}>Archived profile</option>}
          {store.profiles.map(({id,name})=><option key={id} value={id}>{name}</option>)}</Select></label>
      </div>
      <label className="field-label">Notes (optional)<textarea className="field" maxLength={500} rows={2} value={draft.notes} onChange={(event)=>setDraft({...draft,notes:event.target.value})}/></label>
      <p className="muted">{preview?.reason??(preview?`${preview.nutrients.length} compatible nutrient amounts for this portion.`:'Enter the amount you ate. Preparation ingredients can be logged separately.')}</p>
      <section aria-label="Safety information for this food" className="summary-safety">
        <div><strong>Allergens &amp; package warnings</strong>
          {displayWarnings.map((value)=><p key={value}>{value}</p>)}
          {!warnings.some(({field})=>field==='declared_allergens')&&<p>Allergen declaration unavailable. Logging past intake does not establish safety.</p>}
        </div>
      </section>
      {profile?.allergies.length ? <PersonalAllergenAlerts result={matchProfileAllergens(profile.allergies,product.result.readings)}
        allergies={profile.allergies} limited={!!product.source||product.result.issues.length>0} catalogue={!!product.source}/>:null}
      {error&&<p role="alert">{uiText(error)}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="button primary" type="submit">{uiText("Save Consumption")}</button>
        <button className="button secondary" type="button" onClick={cancel}>{uiText("Cancel")}</button>
      </div>
    </form>
  </dialog>;
}
