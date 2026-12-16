import { asRecord } from '../shared/label-text.ts';
import {
  validatePlannerApiRequest,
  validatePlannerApiResponse,
  weekDays,
} from '../shared/planner.ts';
import { analysisLimiter } from './analysis-limit.ts';
import { BodyLimitError } from './bounded-body.ts';
import { dispatchGemini, GeminiQuotaError, quotaReply } from './gemini-dispatch.ts';
import type { GeminiMeter } from './gemini-dispatch.ts';
import { stageTimeouts } from './gemini-quota-policy.ts';

const quota = analysisLimiter(6, 30);
const maxPayload = 16_384;
const instructions = [
  'Arrange a balanced, varied 7-day Indian meal schedule (Monday through Sunday) using ONLY the provided permittedMeals IDs.',
  'Select exactly mealsPerDay IDs for each day.',
  'Use the catalog slot to put meal IDs in breakfast, optional morning snack, lunch, optional evening snack, dinner, and optional bedtime order as appropriate.',
  'Avoid repeating the exact same breakfast, lunch, or dinner on consecutive days when multiple choices exist.',
  'Output ONLY JSON matching the schema. Do not invent meal IDs or nutrition claims.',
].join(' ');

function reply(body: unknown, status: number, retry?: string) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(retry ? { 'Retry-After': retry } : {}),
    },
  });
}

export async function handlePlanner(
  request: Request,
  key: string | undefined,
  send: typeof fetch,
  admit = quota,
  meter?:GeminiMeter,
) {
  if (request.method !== 'POST') return reply({ error: 'Use POST for planner requests.' }, 405, undefined);
  const origin = request.headers.get('Origin');
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site' || (origin && origin !== new URL(request.url).origin)) {
    return reply({ error: 'Open the FoodLens workspace to personalize meal plans.' }, 403);
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '') || !request.body) {
    return reply({ error: 'Expected a JSON planner request.' }, 415);
  }
  if (Number(request.headers.get('Content-Length')) > maxPayload) return reply({ error: 'Planner request is too large.' }, 413);

  const reader = request.body.getReader();
  const cancel=()=>{void reader.cancel().catch(()=>undefined);};
  request.signal.addEventListener('abort',cancel,{once:true});
  const decoder = new TextDecoder();
  let size = 0;
  let raw = '';
  let input;
  try {
    request.signal.throwIfAborted();
    while (true) {
      const next = await reader.read();
      request.signal.throwIfAborted();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > maxPayload) {
        await reader.cancel();
        return reply({ error: 'Planner request is too large.' }, 413);
      }
      raw += decoder.decode(next.value, { stream: true });
    }
    input = validatePlannerApiRequest(JSON.parse(raw + decoder.decode()));
  } catch {
    return reply({ error: 'The planner request could not be read.' }, 400);
  } finally {
    request.signal.removeEventListener('abort',cancel);
    reader.releaseLock();
  }

  if (!input) return reply({ error: 'Invalid planner options or candidate meals.' }, 400);
  if (!key?.trim()) return reply({ error: 'Gemini is unavailable. Your local meal plan is still ready.' }, 503);
  const wait = meter ? 0 : admit((request.headers.get('CF-Connecting-IP') ?? 'shared').slice(0, 64));
  if (wait) return reply({ error: 'Planner request limit reached.' }, 429, String(wait));

  const permittedIds = input.permittedMeals.map((m) => m.id);
  const permittedSet = new Set(permittedIds);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(stageTimeouts.planner)]);

  try {
    const {status,ok,rawOutput} = await dispatchGemini('planner',key.trim(),send,{
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
        generationConfig: {
          maxOutputTokens: 1200,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: 'MINIMAL' },
          responseJsonSchema: {
            type: 'object',
            required: ['days'],
            properties: {
              days: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['day', 'mealIds'],
                  properties: {
                    day: { type: 'string', enum: [...weekDays] },
                    mealIds: {
                      type: 'array',
                      items: { type: 'string', enum: permittedIds },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    },async (response)=>({status:response.status,ok:response.ok,rawOutput:response.ok ? await response.text() : ''}),meter);
    if (status === 503) return reply({ error: 'Gemini is temporarily unavailable. Using your local plan.' }, 503);
    if (!ok) return reply({ error: 'Gemini is unavailable. Using your local plan.' }, 502);
    const data = asRecord(JSON.parse(rawOutput));
    const candidate = Array.isArray(data?.candidates) ? asRecord(data.candidates[0]) : undefined;
    const parts = asRecord(candidate?.content)?.parts;
    const output = Array.isArray(parts)
      ? parts.map(asRecord).find((part) => part && !part.thought && typeof part.text === 'string')?.text
      : undefined;
    const schedule = typeof output === 'string' && output.length <= 12_000
      ? validatePlannerApiResponse(JSON.parse(output), permittedSet, input.mealsPerDay)
      : undefined;
    return schedule ? reply(schedule, 200) : reply({ error: 'Gemini returned an unusable meal schedule.' }, 502);
  } catch (error) {
    if (error instanceof BodyLimitError) return reply({ error: 'Gemini returned an oversized response.' }, 502);
    if (error instanceof GeminiQuotaError) return quotaReply(error,error.status===429 ? 'Gemini quota reached.'
      : 'Gemini is unavailable. Using your local plan.');
    return reply({ error: 'Gemini personalization is unavailable.' }, signal.aborted ? 504 : 502);
  }
}
