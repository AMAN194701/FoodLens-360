import { coachPath } from '../shared/coach.ts';
import { plannerPath } from '../shared/planner.ts';
import { handleCoach } from './coach.ts';
import { handlePlanner } from './planner.ts';
import { analysisLimiter } from './analysis-limit.ts';
import { cataloguePath } from '../shared/catalogue.ts';
import { handleCatalogue } from './catalogue.ts';
import { imageMime } from '../shared/image-format.ts';
import { analysisPath, maxPhotoBytes, maxPhotos } from '../shared/packaged-food.ts';
import { analyzeImages, GeminiError, prioritizeSummary, recoverNutritionTables } from './gemini.ts';
import type { GeminiFailure } from './gemini.ts';
import { GeminiQuotaError, openGeminiMeter, quotaReply } from './gemini-dispatch.ts';
import type { GeminiMeter } from './gemini-dispatch.ts';
import { leaseGrace, requestTimeout } from './gemini-quota-policy.ts';
import type { QuotaEnv } from './gemini-quota-policy.ts';

type Env = QuotaEnv & { GEMINI_API_KEY?: string };
const maxBodyBytes = maxPhotoBytes * maxPhotos + 64 * 1024;

class RequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function json(body: unknown, status = 200, headers?: HeadersInit) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Cache-Control', 'no-store');
  responseHeaders.set('X-Content-Type-Options', 'nosniff');
  return Response.json(body, { status, headers: responseHeaders });
}

async function readImages(request: Request) {
  const contentType = request.headers.get('Content-Type') ?? '';
  if (!/^multipart\/form-data\s*;/i.test(contentType) || !request.body) {
    throw new RequestError(415, 'Submit images as multipart form data.');
  }
  if (Number(request.headers.get('Content-Length')) > maxBodyBytes) {
    throw new RequestError(413, 'This submission is too large. Choose fewer photos.');
  }

  const reader = request.body.getReader();
  const abortRead = () => { void reader.cancel().catch(() => {}); };
  request.signal.addEventListener('abort', abortRead, {once:true});
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    request.signal.throwIfAborted();
    while (true) {
      const { done, value } = await reader.read();
      request.signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > maxBodyBytes) {
        await reader.cancel();
        throw new RequestError(413, 'This submission is too large. Choose fewer photos.');
      }
      chunks.push(new Uint8Array(value));
    }
  } finally {
    request.signal.removeEventListener('abort', abortRead);
    reader.releaseLock();
  }

  const form = await new Response(new Blob(chunks), { headers: { 'Content-Type': contentType } }).formData();
  const files = form.getAll('images');
  if (!files.length || files.length > maxPhotos || [...form.keys()].some((name) => name !== 'images')) {
    throw new RequestError(400, `Submit one to ${maxPhotos} photos of a single product.`);
  }

  return Promise.all(files.map(async (file) => {
    if (typeof file === 'string' || !file.size) throw new RequestError(400, 'A submitted photo is empty.');
    if (file.size > maxPhotoBytes) throw new RequestError(413, 'A submitted photo is too large.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mimeType = imageMime(bytes);
    if (!mimeType || file.type !== mimeType) throw new RequestError(415, 'Use a JPEG, PNG, or WebP image.');
    return { mimeType, bytes };
  }));
}

const geminiFailures: Record<GeminiFailure, { status: number; error: string }> = {
  credentials: { status: 502, error: 'Gemini rejected the API key. Check the key and its restrictions in Google AI Studio, then restart the Worker.' },
  access: { status: 502, error: 'This Gemini project cannot access the configured model. Check free-tier access in Google AI Studio.' },
  request: { status: 502, error: 'Gemini rejected the analysis request. See the local Worker log for the reason.' },
  connection: { status: 502, error: 'The Worker could not connect to Gemini. Check its network connection and logs, then retry.' },
  timeout: { status: 504, error: 'Gemini took too long to respond. Retry with fewer photos.' },
  blocked: { status: 422, error: 'Gemini declined this image. Try a photo cropped to the package label.' },
  response: { status: 502, error: 'Gemini did not return usable label data. Retry with one clear label photo.' },
  unavailable: { status: 503, error: 'Gemini is temporarily unavailable. Try again in a moment.' },
};

export async function handleRequest(request: Request, env: Env, send: typeof fetch = fetch, admit?:ReturnType<typeof analysisLimiter>): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === cataloguePath) return handleCatalogue(request, send);
  const route=url.pathname===analysisPath ? 'scan' : url.pathname===coachPath ? 'coach' : url.pathname===plannerPath ? 'planner' : undefined;
  if (!route) return json({error:'Endpoint not found.'},404);
  const key=env.GEMINI_API_KEY?.trim();
  const run=(input:Request,meter?:GeminiMeter)=>{
    if (route==='coach') return handleCoach(input,key,send,undefined,meter);
    if (route==='planner') return handlePlanner(input,key,send,undefined,meter);
    return handleScan(input,key,send,admit,meter);
  };
  const origin=request.headers.get('Origin');
  if (request.method!=='POST' || request.headers.get('Sec-Fetch-Site')==='cross-site' || (origin && origin!==url.origin)) return run(request);
  // An injected transport without a binding exists only as an in-process test seam.
  if (send!==fetch && !env.GEMINI_QUOTA) return run(request);
  if (!key && route==='scan') return run(request);
  const unavailable=route==='planner' ? 'Gemini is temporarily unavailable. Using your local plan.'
    : route==='coach' ? 'Gemini is temporarily unavailable. Local answers are still available.' : geminiFailures.unavailable.error;
  if (!key) return json({error:unavailable},503);
  let meter:GeminiMeter;
  try {
    meter=await openGeminiMeter(request,env,route);
  } catch (failure) {
    const error=failure instanceof GeminiQuotaError ? failure : new GeminiQuotaError(503);
    return quotaReply(error,error.status===429 ? 'Gemini quota reached.' : unavailable,error.status===429 ? 'analysis_rate_limited' : 'gemini_unavailable');
  }
  try {
    // Expiry also bounds body reads. Reserve a short buffer for releasing the lease.
    const remaining=Math.max(0,Math.min(requestTimeout,meter.expires-Date.now()-leaseGrace));
    const signal=AbortSignal.any([request.signal,AbortSignal.timeout(remaining)]);
    return await run(new Request(request,{signal}),meter);
  } finally { await meter.release(); }
}

async function handleScan(request:Request,key:string|undefined,send:typeof fetch,admit?:ReturnType<typeof analysisLimiter>,meter?:GeminiMeter) {
  if (request.method !== 'POST') return json({ error: 'Use POST to submit photos.' }, 405, { Allow: 'POST' });

  const origin = request.headers.get('Origin');
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site' || (origin && origin !== new URL(request.url).origin)) {
    return json({ error: 'Submit photos from the FoodLens page.' }, 403);
  }
  if (!key) return json({ code: 'gemini_missing_key', error: 'The analysis service is missing its Gemini API key. Check the Worker configuration.' }, 503);

  const retryAfter=admit?.((request.headers.get('CF-Connecting-IP')??'shared').slice(0,64))??0;
  if (retryAfter) return json({code:'analysis_rate_limited',error:'The scanner is busy. Try again shortly.',retryAfter},429,
    {'Retry-After':String(retryAfter)});

  const cancelled = () => json({code:'analysis_cancelled',error:'Analysis cancelled.'},499);
  if (request.signal.aborted) return cancelled();
  let images;
  try {
    images = await readImages(request);
  } catch (error) {
    if (request.signal.aborted) return cancelled();
    return error instanceof RequestError
      ? json({ error: error.message }, error.status)
      : json({ error: 'The photos could not be read. Choose them again and retry.' }, 400);
  }

  try {
    let result = await analyzeImages(images, key, send, request.signal,meter);
    if (request.signal.aborted) return cancelled();
    if (result.status !== 'success') return json(result);
    if (!result.nutrients.some((entry) => entry.value !== null)
      && (result.nutrients.length > 0 || result.readings.some((reading) => reading.field === 'serving_size'))) {
      result = await recoverNutritionTables(images, result, key, send, request.signal,meter);
      if (request.signal.aborted) return cancelled();
    }
    const summaryOrder = await prioritizeSummary(result, key, send, request.signal,meter);
    if (request.signal.aborted) return cancelled();
    return json(summaryOrder.length ? { ...result, summaryOrder } : result);
  } catch (error) {
    if (request.signal.aborted) return cancelled();
    if (error instanceof GeminiQuotaError) {
      const quota=error.status===429;
      const reference=error.upstream ? crypto.randomUUID() : undefined;
      if (reference) console.warn('Gemini analysis failed',{reference,kind:'quota',upstreamStatus:429});
      return quotaReply(error,quota ? 'Gemini’s free-tier request limit was reached. Try again later. If the daily quota is exhausted, wait for it to reset.'
        : geminiFailures.unavailable.error,quota ? (error.upstream ? 'gemini_quota' : 'analysis_rate_limited') : 'gemini_unavailable',reference);
    }
    const reference = crypto.randomUUID();
    if (error instanceof GeminiError) {
      console.warn('Gemini analysis failed', {
        reference, kind: error.kind, reason: error.reason, upstreamStatus: error.upstreamStatus,
      });
      const code = `gemini_${error.kind}`;
      const failure = geminiFailures[error.kind];
      return json({ code, reference, error: failure.error }, failure.status);
    }
    console.warn('Packaged analysis failed', { reference, reason: 'INTERNAL_ERROR' });
    return json({ code: 'analysis_internal', reference, error: 'FoodLens could not finish the analysis. Check the Worker log and retry.' }, 500);
  }
}

export default {
  fetch(request: Request, env: Env) {
    return handleRequest(request, env);
  },
};
