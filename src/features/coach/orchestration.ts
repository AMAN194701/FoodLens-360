import { localizedQuestion } from '../i18n/coach.ts';
import { nutrientFollowup, nutrientQuestion } from './nutrient-question.ts';
import { normalized } from '../../../shared/label-text.ts';
import { productIdentity } from '../comparison/compare.ts';
import { coachPath, coachPlan, parsePlan } from '../../../shared/coach.ts';
import type { CoachTool } from '../../../shared/coach.ts';
import { answerWithEvidence, boundedAnswer } from './evidence.ts';
import type { CoachContext } from './evidence.ts';

export function permittedTools(context: CoachContext): CoachTool[] {
  return ['ingredient', 'education', ...(context.product ? ['product','claims','alternatives'] as const : []),
    ...(context.product && context.profile ? ['match'] as const : []),
    ...(context.comparison && context.comparison.length >= 2 ? ['comparison'] as const : []),
    ...(context.basket ? ['basket'] as const : []), ...(context.proposal ? ['optimization'] as const : []),
    ...(context.diary && context.profile ? ['diary','trends','contributors','targets'] as const : [])];
}

function words(text: string) {
  return ` ${normalized(text).replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()} `;
}
function mentions(question: string, name: string) {
  const phrase = words(name);
  return phrase.length >= 4 && words(question).includes(phrase);
}
export function questionPayload(question: string, consent: boolean, context: CoachContext) {
  // Known household names stay local even if typed into the question.
  if (!consent || context.knownProfiles?.some(({name})=>mentions(question,name))
    || (context.profile && mentions(question,context.profile.name))
    || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(question)) return;
  return { question, tools: permittedTools(context) };
}

export async function coachTurn(question: string, context: CoachContext, options: {
  consent?: boolean; signal?: AbortSignal; previous?: { question: string; tool: CoachTool }; send?: typeof fetch; paused?: boolean; now?: Date; localQuestion?: string;
} = {}) {
  const localQuestion = options.localQuestion ?? localizedQuestion(question);
  const initial = coachPlan(localQuestion);
  if (initial.safety === 'urgent') return { result: { answer: 'Difficulty breathing or throat or tongue swelling after eating can be an emergency. Call your local emergency number now. If you have a prescribed epinephrine auto-injector, follow your emergency plan.' }, ai: false };
  if (initial.safety === 'medical') return { result: { answer: 'A qualified healthcare professional or registered dietitian can help with this personal health question. I can explain a food label or summarize what your diary contains.' }, ai: false };
  const namedProfiles = context.knownProfiles?.filter(({name})=>mentions(question,name)) ?? [];
  if (namedProfiles.some(({id})=>id!==context.profile?.id)) {
    return { result: { answer: 'Choose the household profile you meant before asking about that person.' }, ai:false };
  }
  const namedProducts = context.knownProducts?.filter(({result})=>mentions(question,productIdentity(result).name)) ?? [];
  const confirmed = initial.tool === 'comparison' ? context.comparison ?? [] : context.product ? [context.product] : [];
  if (namedProducts.some(({id,result})=>!confirmed.some((product)=>product.id===id || product.result===result))) {
    return { result: { answer: 'Choose the product you named, or attach the comparison if you want to discuss several products.' }, ai:false };
  }
  const followup = nutrientFollowup(question) || /^(?:why\??$|show (?:the )?evidence)/i.test(question);
  let tool = followup && options.previous && !initial.tool ? options.previous.tool : initial.tool;
  if (followup && options.previous && (!tool || tool === 'education')) tool = options.previous.tool;
  const lookup=nutrientQuestion(localQuestion);
  let query = followup && options.previous && tool === options.previous.tool && !lookup.reference && !nutrientFollowup(question)
    ? `${options.previous.question} ${localQuestion}` : localQuestion;
  if (/\b(?:he|she|they|my (?:child|wife|husband|son|daughter|partner|mother|father))\b.*\b(?:ate|intake|diary|targets?)\b/i.test(question)) {
    return { result: { answer: 'Choose the correct household profile before asking about another person’s diet.' }, ai: false };
  }
  const payload = questionPayload(question, !!options.consent, context);
  let ai = false;
  let details = false;
  let notice: string | undefined;
  let retryAfter: number | undefined;
  if (payload && !options.paused) {
    try {
      const response = await (options.send ?? fetch)(coachPath, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'omit', signal: options.signal ? AbortSignal.any([options.signal,AbortSignal.timeout(11_000)]) : AbortSignal.timeout(11_000),
        body: JSON.stringify(payload) });
      if (response.status === 429) {
        const wait = Number(response.headers.get('Retry-After'));
        retryAfter = Number.isFinite(wait) && wait > 0 ? Math.min(wait,86400) : 60;
      }
      const plan = response.ok ? parsePlan(await response.json(),payload.tools) : undefined;
      if (plan) {
        // Keep explicit safety and unambiguous locally selected tasks authoritative.
        if (!tool || tool === 'education' || (tool === 'product' && !lookup.specific)) {
          if (plan.tool !== tool) query = localQuestion;
          tool = plan.tool;
        }
        ai = true;
        details = plan.style === 'details';
      } else notice = 'Gemini interpretation is unavailable. Here is the local answer.';
    } catch {
      if (options.signal?.aborted) throw options.signal.reason;
      notice = 'Gemini interpretation is unavailable. Here is the local answer.';
    }
  } else if (payload && options.paused) notice = 'Gemini is temporarily rate limited. Here is the local answer.';
  options.signal?.throwIfAborted();
  const result = tool ? boundedAnswer(answerWithEvidence(tool,query,context,options.now)) :
    { answer: 'Which FoodLens record or nutrient would you like to discuss? Choose a context below or ask about a printed ingredient code.' };
  return { result, tool, ai, details, notice, retryAfter };
}
