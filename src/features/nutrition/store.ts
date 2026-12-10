import {asRecord} from '../../../shared/label-text.ts';
import {parseComparison} from '../comparison/store.ts';
import type {ComparisonProduct} from '../comparison/store.ts';
import {portionLabels} from './portion.ts';
import type {Portion} from './portion.ts';

export const diaryKey='foodlens.nutrition-diary.v1';
export const meals={breakfast:'Breakfast',lunch:'Lunch',dinner:'Dinner',snacks:'Snacks',other:'Other'} as const;
export const noProfile='unassigned';
export const entryLimit=5000;
export type Meal=keyof typeof meals;
export type DiaryEntry={id:string;profile:string;day:string;time:string;zone:string;meal:Meal;notes:string;portion:Portion;origin:'scan'|'catalogue'|'manual';
  snapshot:string;createdAt:string;updatedAt:string};
export type EntryDraft=Omit<DiaryEntry,'snapshot'|'createdAt'|'updatedAt'>;
export type Target={id:string;unit:string;kind:'min'|'max'|'range';low?:number;high?:number};
export type Diary={version:1;entries:DiaryEntry[];snapshots:Record<string,ComparisonProduct>;targets:Record<string,Target[]>};
export const emptyDiary=():Diary=>({version:1,entries:[],snapshots:{},targets:{}});
const id=(value:unknown):value is string=>typeof value==='string'&&/^[\w-]{1,100}$/.test(value);
export function calendarDate(value:unknown):value is string {
  if (typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed=new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.valueOf())&&parsed.toISOString().slice(0,10)===value;
}
export function localDay(value=new Date()) {
  return [String(value.getFullYear()).padStart(4,'0'),String(value.getMonth()+1).padStart(2,'0'),String(value.getDate()).padStart(2,'0')].join('-');
}
export function localTime(value=new Date()) {
  return [value.getHours(),value.getMinutes()].map((item)=>String(item).padStart(2,'0')).join(':');
}
export function newEntry(profile:string,origin:EntryDraft['origin']):EntryDraft {
  return {id:crypto.randomUUID(),profile,day:localDay(),time:localTime(),zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'Local',
    meal:'other',notes:'',portion:{unit:'g',quantity:0},origin};
}
const validAmount=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1e9;
function validDraft(value:unknown):value is EntryDraft {
  const data=asRecord(value);
  const portion=asRecord(data?.portion);
  return !!data&&id(data.id)&&id(data.profile)&&calendarDate(data.day)&&typeof data.time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time)
    && typeof data.zone==='string'&&data.zone.length<=100&&typeof data.meal==='string'&&Object.hasOwn(meals,data.meal)
    && typeof data.notes==='string'&&data.notes.length<=500&&['scan','catalogue','manual'].some((value)=>data.origin===value)
    && typeof portion?.unit==='string'&&Object.hasOwn(portionLabels,portion.unit)&&validAmount(portion.quantity)&&portion.quantity>0&&portion.quantity<=1e6;
}
function validTarget(value:unknown):value is Target {
  const item=asRecord(value);
  return !!item&&typeof item.id==='string'&&item.id.length>0&&item.id.length<=220&&typeof item.unit==='string'&&item.unit.length<=40
    && (item.kind==='min'&&validAmount(item.low)||item.kind==='max'&&validAmount(item.high)
    ||item.kind==='range'&&validAmount(item.low)&&validAmount(item.high)&&item.high>=item.low);
}
export function parseDiary(raw:string|null):Diary {
  if (!raw) return emptyDiary();
  try {
    const input=asRecord(JSON.parse(raw));
    if (input?.version!==1 || !Array.isArray(input.entries)) return emptyDiary();
    const snapshots=Object.fromEntries(Object.entries(asRecord(input.snapshots)??{}).slice(0,entryLimit).flatMap(([key,value])=>{
      const product=parseComparison(JSON.stringify({version:1,products:[value]}))[0];
      if (!id(key)||!product) return [];
      const {thumbnail:_image,purchase:_price,...snapshot}=product;
      return [[key,snapshot]];
    }));
    const seen=new Set<string>();
    const entries=input.entries.slice(0,entryLimit).flatMap((entry):DiaryEntry[]=>{
      if (!validDraft(entry)) return [];
      const data=asRecord(entry);
      const snapshot=data?.snapshot;
      const createdAt=data?.createdAt;
      const updatedAt=data?.updatedAt;
      if (!id(snapshot)||!Object.hasOwn(snapshots,snapshot)||seen.has(entry.id)||typeof createdAt!=='string'||typeof updatedAt!=='string'
        ||!Number.isFinite(Date.parse(createdAt))||!Number.isFinite(Date.parse(updatedAt))) return [];
      seen.add(entry.id);
      return [{...entry,snapshot,createdAt,updatedAt}];
    });
    const targets=Object.fromEntries(Object.entries(asRecord(input.targets)??{}).slice(0,100).flatMap(([owner,value])=>
      id(owner)&&Array.isArray(value)?[[owner,value.slice(0,80).filter(validTarget)]]:[]));
    return {version:1,entries,snapshots,targets};
  } catch {return emptyDiary();}
}
function tidy(diary:Diary):Diary {
  const used=new Set(diary.entries.map(({snapshot})=>snapshot));
  return {...diary,snapshots:Object.fromEntries(Object.entries(diary.snapshots).filter(([key])=>used.has(key)))};
}
export function upsertEntry(diary:Diary,draft:EntryDraft,product?:ComparisonProduct,now=new Date().toISOString()):Diary {
  if (!validDraft(draft)) return diary;
  const previous=diary.entries.find(({id})=>id===draft.id);
  if (!previous&&diary.entries.length>=entryLimit) return diary;
  let snapshot=previous?.snapshot;
  let snapshots=diary.snapshots;
  if (product) {
    const {thumbnail:_image,purchase:_price,...safe}=product;
    const existing=Object.entries(snapshots).find(([,item])=>item.id===product.id&&JSON.stringify(item.result)===JSON.stringify(product.result)
      && JSON.stringify(item.source)===JSON.stringify(product.source));
    snapshot=existing?.[0]??crypto.randomUUID();
    if (!existing) snapshots={...snapshots,[snapshot]:structuredClone(safe)};
  }
  if (!snapshot) return diary;
  const entry:DiaryEntry={...draft,snapshot,createdAt:previous?.createdAt??now,updatedAt:now};
  return tidy({...diary,snapshots,entries:previous?diary.entries.map((item)=>item.id===entry.id?entry:item):[entry,...diary.entries]});
}
export function removeEntry(diary:Diary,id:string):Diary {
  const entries=diary.entries.filter((entry)=>entry.id!==id);
  return entries.length===diary.entries.length?diary:tidy({...diary,entries});
}
export function copyEntry(diary:Diary,entry:DiaryEntry) {
  return upsertEntry(diary,{...entry,id:crypto.randomUUID()},diary.snapshots[entry.snapshot]);
}
export function saveTarget(diary:Diary,profile:string,target:Target,remove=false):Diary {
  if (!id(profile)||!validTarget(target)) return diary;
  const targets=(diary.targets[profile]??[]).filter(({id,unit})=>id!==target.id||unit!==target.unit);
  if (!remove && targets.length>=80) return diary;
  return {...diary,targets:{...diary.targets,[profile]:remove?targets:[...targets,target]}};
}
export const profileEntries=(diary:Diary,profile:string)=>diary.entries.filter((entry)=>entry.profile===profile);
