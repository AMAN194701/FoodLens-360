import {asRecord} from '../../../shared/label-text.ts';
import {parseComparison} from '../comparison/store.ts';
import {assessClaims,outcomes} from '../claims/verify.ts';
import {ruleVersion} from '../claims/rules.ts';
import type {ComparisonProduct} from '../comparison/store.ts';

export const historyLimit=50;
export const historyKey='foodlens.scan-history.v1';
export type ScanEntry={id:string;product:ComparisonProduct;scannedAt:string; claims?:{ruleset:string;items:{wording:string;status:keyof typeof outcomes;rule?:string}[]}};
export function parseHistory(raw:string|null): ScanEntry[] {
  if (!raw) return [];
  try {
    const data=asRecord(JSON.parse(raw));
    if (data?.version!==1 || !Array.isArray(data.entries)) return [];
    const seen=new Set<string>();
    return data.entries.slice(0,historyLimit).flatMap((value)=>{
      const entry=asRecord(value);
      const product=parseComparison(JSON.stringify({version:1,products:[entry?.product]}))[0];
      if (!product || entry?.id!==product.id || seen.has(product.id)
        || typeof entry.scannedAt!=='string' || !Number.isFinite(Date.parse(entry.scannedAt))) return [];
      seen.add(product.id);
      const raw=asRecord(entry.claims);
      const claims=raw&&typeof raw.ruleset==='string' && /^[\w.-]{1,50}$/.test(raw.ruleset) && Array.isArray(raw.items)
        ? {ruleset:raw.ruleset,items:raw.items.slice(0,75).flatMap((item)=>{
          const claim=asRecord(item);
          return typeof claim?.wording==='string'&&claim.wording.length<=3500 && typeof claim.status==='string'&&Object.hasOwn(outcomes,claim.status)
            ? [{wording:claim.wording,status:claim.status as keyof typeof outcomes,...(typeof claim.rule==='string'&&/^[a-z0-9_-]{1,80}$/.test(claim.rule)&&{rule:claim.rule})}]:[];
        })} : undefined;
      return [{id:product.id,product,scannedAt:new Date(entry.scannedAt).toISOString(),...(claims&&{claims})}];
    });
  } catch { return []; }
}
export function saveHistory(entries:ScanEntry[],product:ComparisonProduct,scannedAt=new Date().toISOString()) {
  if (entries.length>=historyLimit || entries.some(({id})=>id===product.id)) return entries;
  const claims=product.source?undefined:{ruleset:ruleVersion,items:assessClaims(product.result).slice(0,75)
    .map(({claim,status,rule})=>({wording:claim.wording,status,...(rule&&{rule:rule.id})}))};
  return [{id:product.id,product,scannedAt,...(claims&&{claims})},...entries];
}
