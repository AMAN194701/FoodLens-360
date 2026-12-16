import { asRecord } from '../shared/label-text.ts';

export const stageTimeouts = { extract:45_000, recover:15_000, summary:4_500, coach:9_000, planner:12_000 } as const;
export type GeminiStage = keyof typeof stageTimeouts;
export type GeminiRoute = 'scan' | 'coach' | 'planner';
export const requestTimeout = 75_000;
export const leaseGrace = 5_000;
export const defaultCooldown = 60;
export const maxCooldown = 86_400;

type Limit = { minute:number; day:number; concurrent:number };
type CallLimit = Limit & { primaryReserve: Limit };
export type QuotaPolicy = { client:Limit; ingress:Limit; project:CallLimit; models:Map<string,CallLimit> };

export type QuotaNamespace = {
  idFromName(name:string): unknown;
  get(id: unknown): { fetch(input:string,init:RequestInit):Promise<Response> };
};
export type QuotaEnv = {
  GEMINI_ENABLED?:string; GEMINI_APP_ORIGIN?:string; GEMINI_QUOTA_SCOPE?:string; GEMINI_CLIENT_HMAC_KEY?:string;
  GEMINI_QUOTA_POLICY?:string; GEMINI_QUOTA?:QuotaNamespace;
  GEMINI_BURST?:{ limit(input:{key:string}):Promise<{success:boolean}> };
};

function limits(value:unknown, minimum:number): Limit | undefined {
  const data=asRecord(value);
  const valid=(amount:unknown):amount is number=>typeof amount==='number' && Number.isSafeInteger(amount) && amount>=minimum;
  if (!data || !valid(data.minute) || !valid(data.day) || !valid(data.concurrent)) return;
  return {minute:data.minute,day:data.day,concurrent:data.concurrent};
}

function callLimits(value:unknown): CallLimit | undefined {
  const cap=limits(value,1);
  const reserve=limits(asRecord(value)?.primaryReserve,0);
  if (!cap || !reserve || reserve.minute>cap.minute || reserve.day>cap.day || reserve.concurrent>cap.concurrent) return;
  return {...cap,primaryReserve:reserve};
}

export function parseQuotaPolicy(raw?:string): QuotaPolicy | undefined {
  try {
    const data=asRecord(JSON.parse(raw ?? ''));
    const client=limits(data?.client,1), ingress=limits(data?.ingress,1), project=callLimits(data?.project);
    if (!client || !ingress || !project) return;
    const models=new Map<string,CallLimit>();
    for (const [model,value] of Object.entries(asRecord(data?.models) ?? {})) {
      const cap=callLimits(value);
      if (!cap || !/^[a-zA-Z0-9_.-]{1,80}$/.test(model)) return;
      models.set(model,cap);
    }
    if (models.size) return {client,ingress,project,models};
  } catch { /* Invalid configuration must never authorize a provider call. */ }
}

export function retrySeconds(value?:string | null, now=Date.now()) {
  if (!value) return defaultCooldown;
  const seconds=/^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value)-now)/1000);
  return Number.isFinite(seconds) && seconds>0 ? Math.min(seconds,maxCooldown) : defaultCooldown;
}

const pacific=new Intl.DateTimeFormat('en-US',{
  timeZone:'America/Los_Angeles',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',hourCycle:'h23',
});

export function nextQuotaDay(now:number) {
  const parts=Object.fromEntries(pacific.formatToParts(now).map(({type,value})=>[type,Number(value)]));
  // 08:00 UTC the next day is 00:00 or 01:00 Pacific, including DST transitions.
  const next=Date.UTC(parts.year!,parts.month!-1,parts.day!+1,8);
  return next-Number(pacific.formatToParts(next).find(({type})=>type==='hour')?.value)*3_600_000;
}
