import { useLanguage } from '../features/i18n/LanguageProvider';
import {useMemo,useState} from 'react';
import {PageHeading,Panel} from '../components/ui';
import {Select} from '../components/Select';
import {useProfiles} from '../features/profiles/ProfileProvider';
import {useDiary} from '../features/nutrition/DiaryProvider';
import {productIdentity} from '../features/comparison/compare';
import {Alternatives} from '../features/alternatives/Alternatives';
import {aggregate,datesInRange,historyDayLimit,inclusiveDays,metricKey,nutrientContribution,shiftDay,targetInsight,trends} from '../features/nutrition/analytics';
import type {NutrientTotal} from '../features/nutrition/analytics';
import {calendarDate,localDay,meals,noProfile,profileEntries} from '../features/nutrition/store';
import type {Diary,DiaryEntry,Target} from '../features/nutrition/store';
import {nutrientIdentity,portionLabels} from '../features/nutrition/portion';
import {FoodPicker} from '../features/nutrition/FoodPicker';

const display=new Intl.NumberFormat('en',{maximumSignificantDigits:5});
const number=(value:number)=>display.format(value);
const featured=[
  {id:'energy',name:'Energy',unit:'kcal'}, {id:'protein',name:'Protein',unit:'g'}, {id:'carbohydrates',name:'Carbohydrates',unit:'g'},
  {id:'fat',name:'Fat',unit:'g'}, {id:'fibre',name:'Fibre',unit:'g'}, {id:'added_sugars',name:'Added sugars',unit:'g'},
  {id:'sodium',name:'Sodium',unit:'mg'}, {id:'saturated_fat',name:'Saturated fat',unit:'g'},
];
function amount(row:Pick<NutrientTotal,'minimum'|'maximum'|'openMin'|'openMax'|'unit'>) {
  const {minimum,maximum,openMin,openMax,unit}=row;
  return (minimum===maximum?number(minimum):maximum===Infinity?`${openMin?'>':'≥'}${number(minimum)}`:
    minimum===0?`${openMax?'<':'≤'}${number(maximum)}`:`${openMin?'(':'['}${number(minimum)}–${number(maximum)}${openMax?')':']'}`)+` ${unit}`;
}
function limits(target:Target) {
  return target.kind==='min'?`Minimum ${number(target.low!)} ${target.unit}`:target.kind==='max'?`Maximum ${number(target.high!)} ${target.unit}`:
    `Preferred ${number(target.low!)}–${number(target.high!)} ${target.unit}`;
}
function nameOf(diary:Diary,entry:DiaryEntry) {
  const snapshot=diary.snapshots[entry.snapshot];return snapshot?productIdentity(snapshot.result).name:'Saved food';
}
const portionText=(entry:DiaryEntry)=>`${number(entry.portion.quantity)} ${entry.portion.unit==='g'?'g':entry.portion.unit==='mL'?'mL':portionLabels[entry.portion.unit].split(' (')[0]!.toLowerCase()}`;

export function Nutrition() {
  const {t:uiText}=useLanguage();
  const {diary,unavailable,edit,remove}=useDiary();
  const {store,activeProfile}=useProfiles();
  const [profile,setProfile]=useState(activeProfile?.id??noProfile);
  const [day,setDay]=useState(localDay);
  const [adding,setAdding]=useState(false);
  const [detail,setDetail]=useState('');
  const [alternatives,setAlternatives]=useState<string>();
  const [confirm,setConfirm]=useState('');
  const [view,setView]=useState<'daily'|'history'|'targets'>('daily');
  const entries=useMemo(()=>profileEntries(diary,profile),[diary,profile]);
  const targets=diary.targets[profile]??[];
  const today=localDay();
  const daily=useMemo(()=>entries.filter((entry)=>entry.day===day).sort((a,b)=>a.time.localeCompare(b.time)),[entries,day]);
  const totals=useMemo(()=>aggregate(diary,daily).nutrients,[diary,daily]);
  const slots=[...new Set([...diary.entries.map((entry)=>entry.profile),...Object.keys(diary.targets)])].filter((id)=>id!==noProfile&&!store.profiles.some((person)=>person.id===id));
  const selected=totals.find((item)=>metricKey(item)===detail)??totals[0];
  const reference=alternatives&&diary.snapshots[alternatives];
  const tracked=useMemo(()=>{
    const sources=[...new Set(entries.map(({snapshot})=>snapshot))];
    return [...new Map([...featured,...sources.flatMap((key)=>(diary.snapshots[key]?.result.nutrients??[])
      .filter(({value,unit})=>value!==null&&unit!=='%').map(nutrientIdentity))]
      .map((item)=>[metricKey(item),item])).values()];
  },[diary.snapshots,entries]);
  return <>
    <PageHeading title={uiText("Nutrition Dashboard")}>{uiText("Log what you actually ate and see what the saved nutrition evidence supports.")}</PageHeading>
    <div className="comparison-toolbar">
      <label className="field-label">{uiText("Diary profile")}<Select value={profile} onChange={(event)=>{setProfile(event.target.value);setAlternatives(undefined);setDetail('');}}>
        <option value={noProfile}>No profile selected</option>
        {store.profiles.map(({id,name})=><option key={id} value={id}>{name}</option>)}
        {slots.map((id,index)=><option key={id} value={id}>Archived profile {index+1}</option>)}
      </Select></label>
      <button type="button" className="button primary" disabled={slots.includes(profile)} onClick={()=>setAdding(!adding)}>{uiText("Add Food")}</button>
    </div>
    {unavailable&&<p role="alert">{uiText("Browser storage is unavailable or full. The last saved diary is still shown when available.")}</p>}
    {slots.includes(profile)&&<p className="muted mt-2">These entries belong to a deleted or unavailable profile. They stay separate from current household members.</p>}
    {adding&&!slots.includes(profile)&&<FoodPicker key={profile} profile={profile} close={()=>setAdding(false)}/>}
    <div className="flex flex-wrap gap-2 mt-3" aria-label="Nutrition dashboard views">
      {([{id:'daily',label:'Daily overview'},{id:'history',label:'Historical trends'},{id:'targets',label:'Daily targets'}] as const).map((item)=>
        <button key={item.id} className={`button ${view===item.id?'primary':'secondary'}`} aria-pressed={view===item.id} type="button" onClick={()=>setView(item.id)}>{uiText(item.label)}</button>)}
    </div>
    {view==='targets'&&<Targets profile={profile} choices={tracked} targets={targets}/>}
    {view==='history'&&<History diary={diary} entries={entries} today={today}/>}
    {view==='daily'&&<>
      <div className="comparison-toolbar mt-3">
        <label className="field-label">{uiText("Diary date")}<input className="field" type="date" value={day} onChange={(event)=>{if (calendarDate(event.target.value)) setDay(event.target.value);}}/></label>
        <div className="flex gap-2"><button className="button secondary" type="button" onClick={()=>setDay(today)}>{uiText("Today")}</button>
          <button className="button secondary" type="button" onClick={()=>setDay(shiftDay(today,-1))}>{uiText("Yesterday")}</button></div>
      </div>
      <p className="muted mt-2">{daily.length ? `${daily.length} recorded ${daily.length===1?'entry':'entries'}. Totals reflect the logged foods and readable nutrient amounts.`:'No consumption logged on this date. Intake is unknown.'}</p>
      <div className="nutrition-grid mt-3">
        {featured.slice(0,7).map((item)=><MetricCard key={item.id} name={item.name} row={totals.find((row)=>metricKey(row)===metricKey(item))}
          target={targets.find((target)=>metricKey(target)===metricKey(item))}/>)}
      </div>
      {!!totals.length && <Panel className="comparison-panel">
        <h2>{uiText("Nutrition insights")}</h2>
        <ul className="nutrition-evidence">
          {targets.flatMap((target)=>{
            const row=totals.find((item)=>metricKey(item)===metricKey(target));
            if (!row) return [];
            const insight=targetInsight(row,target);
            const ratio=target.kind==='max'&&target.high&&row.minimum===row.maximum? ` · ${number(100*row.minimum/target.high)}% of your selected limit`:'';
            return [<li key={metricKey(target)}>{row.name} · {insight}{ratio}.</li>];
          }).slice(0,4)}
          {totals.filter((row)=>row.covered<row.total).slice(0,3).map((row)=><li key={metricKey(row)}>
            {row.total-row.covered} of {row.total} entries have no comparable {row.name.toLowerCase()} amount.</li>)}
          {totals.every((row)=>row.covered===row.total)&&!targets.some((target)=>totals.some((row)=>metricKey(row)===metricKey(target))) &&
            <li>Recorded amounts are shown with their label basis and evidence below.</li>}
        </ul>
      </Panel>}
      {!!totals.length&&<Panel className="comparison-panel">
        <h2>{uiText("Nutrients and contributors")}</h2>
        <label className="field-label mt-2">{uiText("Select nutrient")}<Select value={selected?metricKey(selected):''} onChange={(event)=>{setDetail(event.target.value);setAlternatives(undefined);}}>
          {totals.map((row)=><option key={metricKey(row)} value={metricKey(row)}>{row.name} · {row.unit}</option>)}</Select></label>
        <details className="comparison-original"><summary>View all nutrients, including micronutrients</summary>
          <ul className="row-list">{totals.map((row)=><li key={metricKey(row)}><span>{row.name} · {row.category.replaceAll('_',' ')}</span>
            <span>{amount(row)} · {row.covered}/{row.total} entries</span></li>)}</ul></details>
        {selected && <div className="mt-3">
          <h3>{selected.name} · {amount(selected)}</h3>
          {targets.find((target)=>metricKey(target)===metricKey(selected))&&<p className="muted">{targetInsight(selected,targets.find((target)=>metricKey(target)===metricKey(selected))!)}</p>}
          <p className="muted">{selected.covered} of {selected.total} entries provide a comparable amount. Percentages are shares of the recorded total.</p>
          <ul className="nutrition-evidence">{nutrientContribution(selected).map(({entry,value,percent})=><li key={entry.id} className="basket-summary-card">
            <strong>{nameOf(diary,entry)}</strong> · {portionText(entry)} · {value.operator==='='?'':value.operator}{number(value.amount)} {value.unit}
            {percent!==undefined&&` · ${number(percent)}% of recorded amount`}
            {entry.origin==='catalogue'&&diary.snapshots[entry.snapshot]?.source&&<p className="muted">Catalogue snapshot · <a className="text-link" href={diary.snapshots[entry.snapshot]?.source?.url} target="_blank" rel="noreferrer">Open Food Facts</a></p>}
            <details className="comparison-original"><summary>Original nutrition evidence</summary>
              {value.sources.map((source,index)=><p className="nutrition-quote muted" key={index}>{entry.origin==='scan'?`Photo ${source.photo} · `:''}{source.basis} · {source.evidence}</p>)}
              {diary.snapshots[entry.snapshot]?.result.readings.filter(({field})=>
                field==='serving_size'||(field==='package_weight'&&entry.portion.unit==='package'))
                .map(({photo,evidence},index)=><p className="muted mt-1" key={`portion:${index}`}>
                  {entry.origin==='scan'?`Photo ${photo} · `:''}{evidence}</p>)}
            </details>
            {entry.origin==='scan'&&(percent??0)>=25&&<button className="text-link mt-2" type="button" onClick={()=>setAlternatives(alternatives===entry.snapshot?undefined:entry.snapshot)}>
              {alternatives===entry.snapshot?'Hide alternatives':'Explore alternatives'}</button>}
          </li>)}
          {daily.filter((entry)=>!selected.contributions.some((item)=>item.entry.id===entry.id)).map((entry)=>
            <li key={entry.id} className="muted">{nameOf(diary,entry)} · {portionText(entry)} · Amount unavailable</li>)}</ul>
        </div>}
      </Panel>}
      {reference&&<Alternatives key={alternatives} scan={reference.result} profile={store.profiles.find(({id})=>id===profile)??null}/>}
      <Panel className="comparison-panel">
        <h2>{uiText("Consumption log")}</h2>
        {!daily.length&&<p className="muted mt-2">Add a food to record what you consumed.</p>}
        {Object.entries(meals).map(([meal,label])=>{
          const items=daily.filter((entry)=>entry.meal===meal);
          return items.length>0&&<section className="mt-3" key={meal}>
            <h3 className="font-semibold">{uiText(label)}</h3>
            <ul className="row-list nutrition-log">{items.map((entry)=><li key={entry.id}><div>
              <strong>{nameOf(diary,entry)}</strong><p className="muted">{entry.time} · {portionText(entry)} · {entry.origin==='scan'?'Package label':entry.origin==='catalogue'?'Catalogue snapshot':'Manual source'}</p>
              {entry.notes&&<p>{entry.notes}</p>}</div>
              <div className="flex flex-wrap gap-2"><button className="button secondary" type="button" onClick={()=>edit(entry)}>{uiText("Edit")}</button>
                <button className="button secondary" type="button" onClick={()=>edit(entry,true)}>{uiText("Duplicate")}</button>
                {confirm===entry.id?<><button className="button secondary" type="button" onClick={()=>{if (remove(entry.id)) setConfirm('');}}>{uiText("Confirm delete")}</button>
                  <button className="text-link" type="button" onClick={()=>setConfirm('')}>{uiText("Cancel")}</button></>:
                  <button className="text-link" type="button" onClick={()=>setConfirm(entry.id)}>{uiText("Delete")}</button>}</div>
            </li>)}</ul>
          </section>;
        })}
      </Panel>
    </>}
  </>;
}

function MetricCard({name,row,target}:{name:string;row?:NutrientTotal;target?:Target}) {
  const reference=target&&(target.kind==='min'?target.low:target.high);
  const exact=row&&row.minimum===row.maximum;
  const max=exact&&reference!==undefined?Math.max(1,reference,row.minimum):undefined;
  return <Panel className="nutrition-card">
    <h3>{name}</h3><p className="metric mt-1">{row?amount(row):'—'}</p>
    <p className="muted">{row?`${row.covered}/${row.total} entries`:'No comparable amount'}</p>
    {name==='Energy' && <svg className="nutrition-energy-ring" viewBox="0 0 44 44" role="img"
      aria-label={row?`Recorded energy ${amount(row)}`:'Energy amount unavailable'}>
      <circle cx="22" cy="22" r="18" pathLength="100" className="nutrition-ring-track"/>
      {exact&&max!==undefined&& <circle cx="22" cy="22" r="18" pathLength="100" transform="rotate(-90 22 22)"
        className="nutrition-ring-value" data-over={target?.kind==='max'&&row.minimum>reference!}
        strokeDasharray={`${100*row.minimum/max} 100`}/>}
    </svg>}
    {target?<><p>{limits(target)}</p>{exact&&max!==undefined&&<div className="nutrition-progress">
      <progress className="progress" aria-label={`Recorded ${name} amount`} value={row.minimum} max={max}/>
      <span aria-hidden="true" style={{left:`${100*reference!/max}%`}}/>
    </div>}
      {row&&<p className={`text-sm ${targetInsight(row,target)==='limit exceeded in the log'?'nutrition-exceeded':'muted'}`}>{targetInsight(row,target)}</p>}
    </>:<p className="muted text-sm">No daily target</p>}
  </Panel>;
}

function Targets({profile,choices,targets}:{profile:string;choices:{id:string;name:string;unit:string}[];targets:Target[]}) {
  const {t:uiText}=useLanguage();
  const {target}=useDiary();
  const options=[...new Map([...targets.map((item)=>({...item,name:item.id.replaceAll('_',' ')})),...choices].map((item)=>[metricKey(item),item])).values()];
  const [chosen,setChosen]=useState(metricKey(featured[0]!));
  const [kind,setKind]=useState<Target['kind']>('max');
  const [low,setLow]=useState('');
  const [high,setHigh]=useState('');
  const [message,setMessage]=useState('');
  return <Panel className="comparison-panel">
    <h2>{uiText("Personal daily targets")}</h2>
    <p className="muted mt-1">Optional goals you enter yourself. Progress describes recorded food and does not provide dietary advice.</p>
    <form className="account-form mt-3" onSubmit={(event)=>{
      event.preventDefault();
      const option=options.find((item)=>metricKey(item)===chosen);
      if(!option) return;
      const lo=low.trim()?Number(low):undefined;
      const hi=high.trim()?Number(high):undefined;
      if ((kind!=='max'&&lo===undefined)||(kind!=='min'&&hi===undefined)||(kind==='range'&&lo!>hi!)) {setMessage('Enter a valid target or range.');return;}
      const outcome=target(profile,{id:option.id,unit:option.unit,kind,...(kind!=='max'&&{low:lo}),...(kind!=='min'&&{high:hi})});
      setMessage(outcome==='saved'?'Daily target saved.':outcome==='unavailable'?'Could not save the target on this device. Try again when storage is available.':'Check the target value and available target slots.');
    }}>
      <div className="basket-fields">
        <label className="field-label">Target nutrient<Select value={chosen} onChange={(event)=>setChosen(event.target.value)}>
          {options.map((item)=><option key={metricKey(item)} value={metricKey(item)}>{item.name} ({item.unit})</option>)}</Select></label>
        <label className="field-label">{uiText("Target type")}<Select value={kind} onChange={(event)=>setKind(event.target.value as Target['kind'])}>
          <option value="min">Minimum target</option><option value="max">Maximum limit</option><option value="range">Preferred range</option></Select></label>
        {kind!=='max'&&<label className="field-label">{uiText("Minimum amount")}<input className="field" type="number" min="0" max="1000000000" step="any" value={low} required onChange={(event)=>setLow(event.target.value)}/></label>}
        {kind!=='min'&&<label className="field-label">{uiText("Maximum amount")}<input className="field" type="number" min="0" max="1000000000" step="any" value={high} required onChange={(event)=>setHigh(event.target.value)}/></label>}
      </div>
      <button className="button primary" type="submit">{uiText("Save daily target")}</button>
      <p role="status">{uiText(message)}</p>
    </form>
    <ul className="row-list">{targets.map((item)=><li key={metricKey(item)}><span>{options.find((option)=>metricKey(option)===metricKey(item))?.name} · {limits(item)}</span>
      <button className="text-link" type="button" onClick={()=>target(profile,item,true)}>{uiText("Remove target")}</button></li>)}</ul>
  </Panel>;
}

function History({diary,entries,today}:{diary:Diary;entries:DiaryEntry[];today:string}) {
  const {t:uiText}=useLanguage();
  const [period,setPeriod]=useState('7');
  const [start,setStart]=useState(shiftDay(today,-6));
  const [end,setEnd]=useState(today);
  const [metric,setMetric]=useState(metricKey(featured[0]!));
  const first=period==='custom'?start:shiftDay(today,-Number(period)+1);
  const last=period==='custom'?end:today;
  const count=inclusiveDays(first,last);
  const valid=count>0 && count<=historyDayLimit;
  const within=useMemo(()=>valid?entries.filter(({day})=>day>=first&&day<=last):[],[entries,first,last,valid]);
  const all=useMemo(()=>trends(diary,within,datesInRange(first,last)),[diary,within,first,last]);
  const historical=useMemo(()=>aggregate(diary,within).nutrients,[diary,within]);
  const ranked=new Map<string,{name:string;total:number}>();
  for (const {entry,value} of historical.find((row)=>metricKey(row)===metric)?.contributions??[]) {
    if (value.operator!=='=') continue;
    const item=ranked.get(entry.snapshot)??{name:nameOf(diary,entry),total:0};
    item.total+=value.amount;ranked.set(entry.snapshot,item);
  }
  const options=[...new Map([...featured,...all.flatMap(({nutrients})=>nutrients)].map((item)=>[metricKey(item),item])).values()];
  const series=all.map((item)=>({...item,entry:item.nutrients.find((row)=>metricKey(row)===metric)}));
  const exact=series.flatMap(({entry})=>entry&&entry.minimum===entry.maximum?[entry.minimum]:[]);
  const max=Math.max(1,...exact);
  const average=exact.length?exact.reduce((sum,value)=>sum+value,0)/exact.length:undefined;
  const unit=options.find((entry)=>metricKey(entry)===metric)?.unit;
  const byMeal=Object.entries(meals).map(([key,label])=>({label,count:within.filter(({meal})=>meal===key).length}));
  const frequent=new Map<string,number>();
  for (const entry of within) {const name=nameOf(diary,entry);frequent.set(name,(frequent.get(name)??0)+1);}
  const chartWidth=Math.max(100,series.length*5);
  return <Panel className="comparison-panel">
    <h2>{uiText("Historical trends")}</h2>
    <div className="basket-fields mt-3">
      <label className="field-label">Date range<Select value={period} onChange={(event)=>setPeriod(event.target.value)}>
        <option value="7">Last seven days</option><option value="30">Last 30 days</option><option value="custom">Custom date range</option>
      </Select></label>
      <label className="field-label">Trend nutrient<Select value={metric} onChange={(event)=>setMetric(event.target.value)}>
        {options.map((item)=><option key={metricKey(item)} value={metricKey(item)}>{item.name} ({item.unit})</option>)}</Select></label>
      {period==='custom'&&<><label className="field-label">Start date<input className="field" type="date" value={start} onChange={(event)=>setStart(event.target.value)}/></label>
        <label className="field-label">End date<input className="field" type="date" value={end} onChange={(event)=>setEnd(event.target.value)}/></label></>}
    </div>
    {!valid?<p role="alert" className="muted mt-2">{uiText(count>historyDayLimit
      ? "Choose a date range of 366 days or fewer."
      : "Choose a valid start and end date.")}</p>:<>
      <p className="mt-2">{uiText("Period used")} · {first} – {last}</p>
      <p className="muted mt-2">{all.filter(({count})=>count>0).length} of {all.length} days logged.
        {average!==undefined?` Average of known exact amounts: ${number(average)} ${unit} across ${exact.length} ${exact.length===1?'day':'days'}.`:' No exact daily amounts for an average.'}
        {' '}Missing days stay blank.</p>
      <svg className="nutrition-chart" viewBox={`0 0 ${chartWidth} 100`} preserveAspectRatio="none" role="img" aria-label="Bars for exact recorded amounts; blank days are unknown">
        {series.map(({day,entry},index)=>entry&&entry.minimum===entry.maximum&&<rect key={day} x={index*chartWidth/series.length}
          y={Math.min(99,100-entry.minimum/max*100)} width={Math.max(0.08,chartWidth/series.length*0.8)} height={Math.max(1,entry.minimum/max*100)}><title>{day} · {amount(entry)}</title></rect>)}
      </svg>
      <details className="comparison-original"><summary>Daily readings and coverage</summary><ul className="row-list">{series.map(({day,count,entry})=>
        <li key={day}><span>{day}</span><span>{entry?`${amount(entry)} · ${entry.covered}/${count} entries`:count?'Amount unavailable':'No log'}</span></li>)}</ul></details>
      <div className="comparison-grid mt-3"><div><h3>Entries by meal</h3><ul className="row-list">{byMeal.map(({label,count})=><li key={label}><span>{label}</span><span>{count} entries</span></li>)}</ul></div>
        <div><h3>Larger recorded contributors</h3><p className="muted">Exact readable amounts only.</p><ul className="row-list">{[...ranked].sort((a,b)=>b[1].total-a[1].total).slice(0,6).map(([key,item])=><li key={key}><span>{item.name}</span><span>{number(item.total)} {unit}</span></li>)}</ul></div>
        <div><h3>Most recorded foods</h3><ul className="row-list">{[...frequent].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([name,count])=>
          <li key={name}><span>{name}</span><span>{count}</span></li>)}</ul></div></div>
    </>}
  </Panel>;
}
