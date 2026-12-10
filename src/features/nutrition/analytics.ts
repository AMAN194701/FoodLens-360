import {calculatePortion} from './portion.ts';
import type {LabelCache,PortionAmount} from './portion.ts';
import {calendarDate} from './store.ts';
import type {Diary,DiaryEntry,Target} from './store.ts';

export type Contribution={entry:DiaryEntry;value:PortionAmount};
export type NutrientTotal={id:string;name:string;category:PortionAmount['category'];unit:string;minimum:number;maximum:number;openMin:boolean;openMax:boolean;
  covered:number;total:number;contributions:Contribution[]};
export const metricKey=(metric:{id:string;unit:string})=>`${metric.id}:${metric.unit}`;
const dayMs = 86_400_000;
export const historyDayLimit = 366;
export function inclusiveDays(start: string, end: string) {
  return calendarDate(start) && calendarDate(end) && start <= end
    ? (Date.parse(end) - Date.parse(start)) / dayMs + 1 : 0;
}
export function datesInRange(start: string, end: string) {
  const count = inclusiveDays(start, end);
  return count > historyDayLimit ? [] : Array.from({length: count}, (_, index) => shiftDay(start, index));
}
export function shiftDay(day: string, delta: number) {
  return new Date(Date.parse(day) + delta * dayMs).toISOString().slice(0,10);
}
export function aggregate(diary:Diary,entries:DiaryEntry[],cache=new Map<string,PortionAmount[]>(), labels:LabelCache=new WeakMap()) {
  const nutrients=new Map<string,NutrientTotal>();
  for (const entry of entries) {
    const product=diary.snapshots[entry.snapshot];
    if (!product) continue;
    const k=`${entry.snapshot}:${entry.portion.unit}:${entry.portion.quantity}`;
    let figures=cache.get(k);
    if (!figures) {
      figures=calculatePortion(product,entry.portion,labels).nutrients;
      cache.set(k,figures);
    }
    for (const value of figures) {
      const key=metricKey(value);
      const row=nutrients.get(key)??{...value,minimum:0,maximum:0,openMin:false,openMax:false,covered:0,total:entries.length,contributions:[]};
      const less=value.operator==='<'||value.operator==='≤';
      const more=value.operator==='>'||value.operator==='≥';
      row.minimum+=less?0:value.amount;
      row.maximum+=more?Infinity:value.amount;
      row.openMin ||= value.operator==='>';
      row.openMax ||= value.operator==='<'||more;
      row.covered++;
      row.contributions.push({entry,value});
      nutrients.set(key,row);
    }
  }
  return {nutrients:[...nutrients.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.unit.localeCompare(b.unit))};
}
export function trends(diary:Diary,entries:DiaryEntry[],dates:string[]) {
  const buckets=new Map<string,DiaryEntry[]>();
  for (const entry of entries) {
    const bucket=buckets.get(entry.day)??[];
    bucket.push(entry);buckets.set(entry.day,bucket);
  }
  const cache=new Map<string,PortionAmount[]>();
  const labels:LabelCache=new WeakMap();
  return dates.map((day)=>{
    const items=buckets.get(day)??[];
    return {day,count:items.length,...aggregate(diary,items,cache,labels)};
  });
}
export function nutrientContribution(row:NutrientTotal) {
  const exact=row.minimum===row.maximum&&row.maximum>0;
  return row.contributions.map((item)=>({...item,percent:exact&&item.value.operator==='='?100*item.value.amount/row.maximum:undefined}))
    .sort((a,b)=>Number(b.value.operator==='=')-Number(a.value.operator==='=')||b.value.amount-a.value.amount);
}
export function targetInsight(row:Pick<NutrientTotal,'minimum'|'maximum'|'covered'|'total'>&{openMin?:boolean;openMax?:boolean},target:Target) {
  if ((target.kind==='max'||target.kind==='range')&&target.high!==undefined
    && (row.minimum>target.high||(row.openMin&&row.minimum===target.high))) return 'limit exceeded in the log';
  if (row.covered<row.total) return 'incomplete record';
  if (target.kind==='max'&&target.high!==undefined&&row.maximum<=target.high) return 'within the limit in the log';
  if (target.kind==='min'&&target.low!==undefined&&row.minimum>=target.low) return 'target reached in the log';
  if (target.kind==='range'&&target.low!==undefined&&target.high!==undefined&&row.minimum>=target.low&&row.maximum<=target.high) return 'in the preferred range in the log';
  if (target.kind!=='max'&&target.low!==undefined&&(row.maximum<target.low||(row.openMax&&row.maximum===target.low))) return 'recorded amount below target';
  return 'recorded range overlaps a threshold';
}
