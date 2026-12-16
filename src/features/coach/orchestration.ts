import { localizedQuestion } from '../i18n/coach.ts';
import { nutrientFollowup, nutrientQuestion } from './nutrient-question.ts';
import { normalized } from '../../../shared/label-text.ts';
import { productIdentity } from '../comparison/compare.ts';
import { coachPlan } from '../../../shared/coach.ts';
import type { CoachTool } from '../../../shared/coach.ts';
import { answerWithEvidence, boundedAnswer } from './evidence.ts';
import type { CoachContext } from './evidence.ts';

function words(text: string) {
  return ` ${normalized(text).replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()} `;
}
function mentions(question: string, name: string) {
  const phrase = words(name);
  return phrase.length >= 4 && words(question).includes(phrase);
}
export async function coachTurn(question: string, context: CoachContext, options: {
  signal?: AbortSignal; previous?: { question: string; tool: CoachTool }; now?: Date; localQuestion?: string;
} = {}) {
  const localQuestion = options.localQuestion ?? localizedQuestion(question);
  const initial = coachPlan(localQuestion);
  if (initial.safety === 'urgent') return { result: { answer: 'Difficulty breathing or throat or tongue swelling after eating can be an emergency. Call your local emergency number now. If you have a prescribed epinephrine auto-injector, follow your emergency plan.' }, ai: false };
  if (initial.safety === 'medical') return { result: { answer: 'A qualified healthcare professional or registered dietitian can help with this personal health question. I can explain a food label, ingredient, or comparison using your attached FoodLens records.' }, ai: false };
  const namedProfiles = context.knownProfiles?.filter(({name})=>mentions(question,name)) ?? [];
  if (namedProfiles.some(({id})=>id!==context.profile?.id)) {
    return { result: { answer: 'Choose the household profile you meant before asking about that person.' }, ai:false };
  }
  const namedProducts = context.knownProducts?.filter(({result})=>mentions(question,productIdentity(result).name)) ?? [];
  const confirmed = initial.tool === 'comparison' ? context.comparison ?? [] : context.product ? [context.product] : [];
  if (namedProducts.some(({id,result})=>!confirmed.some((product)=>product.id===id || product.result===result))) {
    return { result: { answer: 'Choose the product you named, or attach the comparison if you want to discuss several products.' }, ai:false };
  }
  const followup = nutrientFollowup(question)
    || /^(?:why\??$|show (?:the )?evidence)/i.test(question)
    || /\b(?:this ingredient|this additive|should i limit it|is it safe|limit this|that ingredient)\b/i.test(question);
  let tool = followup && options.previous && !initial.tool ? options.previous.tool : initial.tool;
  if (followup && options.previous && (!tool || tool === 'education')) tool = options.previous.tool;
  const lookup=nutrientQuestion(localQuestion);
  const query = followup && options.previous && tool === options.previous.tool && !lookup.reference && !nutrientFollowup(question)
    ? `${options.previous.question} ${localQuestion}` : localQuestion;
  if (/\b(?:he|she|they|my (?:child|wife|husband|son|daughter|partner|mother|father))\b.*\b(?:ate|intake|diet)\b/i.test(question)) {
    return { result: { answer: 'Choose the correct household profile before asking about another person.' }, ai: false };
  }
  options.signal?.throwIfAborted();
  const result = tool ? boundedAnswer(answerWithEvidence(tool,query,context,options.now)) :
    { answer: 'Which FoodLens record or nutrient would you like to discuss? Choose a context below or ask about a printed ingredient code.' };
  return { result, tool, ai: false };
}
