import { boundedText } from './bounded-body.ts';
import { asRecord } from '../shared/label-text.ts';
import { retrySeconds } from './gemini-quota-policy.ts';
import type { GeminiRoute, GeminiStage, QuotaEnv } from './gemini-quota-policy.ts';

export const model = 'gemini-3.1-flash-lite';
const ledgerTimeout=2500;

export class GeminiQuotaError extends Error {
  readonly status:429|503;
  readonly retryAfter?:number;
  readonly source:'local'|'provider'|'provider_cooldown';
  constructor(status:429|503,retryAfter?:number,source:GeminiQuotaError['source']='local') {
    super('Gemini capacity unavailable');
    this.status=status;
    this.retryAfter=retryAfter;
    this.source=source;
  }
  get upstream() { return this.source==='provider'; }
}

function loopback(url:URL) {
  return ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
}

async function clientKey(request:Request,secret:string,url:URL) {
  const address=request.headers.get('CF-Connecting-IP')?.trim();
  let canonical='loopback';
  if (address) {
    // Only the directly routed Cloudflare header is accepted. URL normalizes IPv6 notation.
    if (!/^[0-9a-f:.]{1,45}$/i.test(address)) throw new GeminiQuotaError(503);
    const host=new URL(`http://${address.includes(':') ? `[${address}]` : address}`).hostname;
    if (!host.startsWith('[') && !/^\d+\.\d+\.\d+\.\d+$/.test(host)) throw new GeminiQuotaError(503);
    canonical=host;
  } else if (!loopback(url)) throw new GeminiQuotaError(503);
  const utf8=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',utf8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const digest=await crypto.subtle.sign('HMAC',key,utf8.encode(canonical));
  return [...new Uint8Array(digest)].map((byte)=>byte.toString(16).padStart(2,'0')).join('');
}

export async function openGeminiMeter(request:Request,env:QuotaEnv,route:GeminiRoute) {
  const url=new URL(request.url);
  if (env.GEMINI_ENABLED!=='true' || env.GEMINI_APP_ORIGIN!==url.origin || (!loopback(url) && url.protocol!=='https:')
    || !env.GEMINI_QUOTA || !env.GEMINI_QUOTA_SCOPE || !/^[\w-]{1,80}$/.test(env.GEMINI_QUOTA_SCOPE)
    || !env.GEMINI_CLIENT_HMAC_KEY || env.GEMINI_CLIENT_HMAC_KEY.length<32) throw new GeminiQuotaError(503);
  const client=await clientKey(request,env.GEMINI_CLIENT_HMAC_KEY,url);
  if (env.GEMINI_BURST && !(await env.GEMINI_BURST.limit({key:client})).success) throw new GeminiQuotaError(429,60);
  const stub=env.GEMINI_QUOTA.get(env.GEMINI_QUOTA.idFromName(env.GEMINI_QUOTA_SCOPE));
  const operation=async (path:string,body:Record<string,unknown>)=>{
    try {
      const response=await stub.fetch(`https://quota.internal/${path}`,{
        method:'POST',body:JSON.stringify(body),signal:AbortSignal.timeout(ledgerTimeout),
      });
      if (response.status===204) return;
      const result=asRecord(await response.json());
      if (response.status===429) throw new GeminiQuotaError(429,retrySeconds(String(result?.retryAfter ?? '')),
        result?.reason==='provider_cooldown' ? 'provider_cooldown' : 'local');
      const expires=result?.expires;
      if (response.ok && typeof expires==='number' && Number.isSafeInteger(expires) && expires>Date.now()) return expires;
      throw new GeminiQuotaError(503);
    } catch (failure) {
      if (failure instanceof GeminiQuotaError) throw failure;
      throw new GeminiQuotaError(503);
    }
  };
  const id=crypto.randomUUID();
  const expires=await operation('admit',{id,client,route,model});
  if (expires===undefined) throw new GeminiQuotaError(503);
  const release=(lease:string,kind:'request'|'call')=>operation('release',{id:lease,kind}).catch(()=>undefined);
  let paused:number|undefined;
  return {
    expires,
    async reserve(stage:GeminiStage) {
      if (paused!==undefined) throw new GeminiQuotaError(429,paused,'provider_cooldown');
      const call=crypto.randomUUID();
      const deadline=await operation('reserve',{id:call,request:id,model,stage});
      if (deadline===undefined) throw new GeminiQuotaError(503);
      return { deadline, release:()=>release(call,'call') };
    },
    async cooldown(seconds:number) {
      paused=seconds;
      await operation('cooldown',{seconds});
    },
    release:()=>release(id,'request'),
  };
}

export type GeminiMeter = Awaited<ReturnType<typeof openGeminiMeter>>;

export function quotaReply(error:GeminiQuotaError,route:GeminiRoute,reference?:string) {
  const code=error.status!==429 ? 'gemini_unavailable' : error.source==='local' ? 'analysis_rate_limited' : 'gemini_quota';
  const messages={
    gemini_unavailable:'The FoodLens AI service is temporarily unavailable. Try again later.',
    analysis_rate_limited:'FoodLens has reached its local AI request limit. Try again later.',
    gemini_quota:'Gemini is temporarily limiting requests. Try again later.',
  };
  const message=messages[code]+(route==='planner' ? ' Your local meal plan is still ready.' : '');
  const headers=new Headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  if (error.retryAfter) headers.set('Retry-After',String(error.retryAfter));
  return Response.json({error:message,code,retryAfter:error.retryAfter,reference},{status:error.status,headers});
}

const successLimits: Record<GeminiStage, number> = {
  extract: 1024 * 1024,
  recover: 512 * 1024,
  summary: 16 * 1024,
  planner: 32_000,
};
const errorLimit = 32 * 1024;
export type ProviderReply = Pick<Response, 'status' | 'ok' | 'json' | 'text'>;

async function providerRetry(response: Response, signal: AbortSignal) {
  const header = response.headers.get('Retry-After');
  if (header) return retrySeconds(header);
  try {
    const raw = await boundedText(response, errorLimit, signal);
    const details = asRecord(asRecord(JSON.parse(raw))?.error)?.details;
    if (Array.isArray(details)) for (const detail of details) {
      const delay = asRecord(detail)?.retryDelay;
      if (typeof delay === 'string' && /^\d+(?:\.\d+)?s$/.test(delay)) return retrySeconds(String(Math.ceil(parseFloat(delay))));
    }
  } catch { /* A malformed, oversized or interrupted quota response uses the default cooldown. */ }
  return retrySeconds();
}

export async function dispatchGemini<T>(stage:GeminiStage,key:string,transport:typeof fetch,
  init:{body:string;signal:AbortSignal},consume:(response:ProviderReply)=>Promise<T>,meter?:GeminiMeter):Promise<T> {
  if (!meter && transport===fetch) throw new GeminiQuotaError(503);
  init.signal.throwIfAborted();
  const lease=await meter?.reserve(stage);
  let signal=init.signal;
  let response:Response|undefined;
  let dispatched=false;
  try {
    if (lease) {
      const remaining=lease.deadline-Date.now();
      if (remaining<=0) throw new GeminiQuotaError(503);
      signal=AbortSignal.any([signal,AbortSignal.timeout(remaining)]);
    }
    signal.throwIfAborted();
    dispatched=true;
    response=await transport(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
      ...init,signal,method:'POST',credentials:'omit',redirect:'manual',headers:{'Content-Type':'application/json','x-goog-api-key':key},
    });
    if (response.status===429) {
      const seconds=await providerRetry(response,signal);
      await meter?.cooldown(seconds);
      throw new GeminiQuotaError(429,seconds,'provider');
    }
    const {status,ok}=response;
    const raw=status>=300 && status<400 ? '' : await boundedText(response,ok ? successLimits[stage] : errorLimit,signal);
    signal.throwIfAborted();
    return await consume({status,ok,text:async()=>raw,json:async()=>JSON.parse(raw)});
  } finally {
    if (response && !response.bodyUsed) void response.body?.cancel().catch(()=>undefined);
    // A transport rejection or abort may leave the call active at the provider.
    if (!dispatched || (response && !signal.aborted)) await lease?.release();
  }
}
