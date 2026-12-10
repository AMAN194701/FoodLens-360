import { asRecord } from './label-text.ts';

export const coachPath = '/api/coach';
export const questionLimit = 600;
export const coachTools = ['product', 'ingredient', 'match', 'comparison', 'alternatives', 'claims', 'basket', 'optimization', 'diary', 'trends', 'contributors', 'targets', 'education'] as const;
export type CoachTool = typeof coachTools[number];
export type Plan = { tool: CoachTool; style: 'brief' | 'details' };
export const isTool = (value: unknown): value is CoachTool => coachTools.some((tool) => tool === value);

export function questionRequest(value: unknown) {
  const record = asRecord(value);
  if (!record || Object.keys(record).length !== 2 || typeof record.question !== 'string'
    || !record.question.trim() || record.question.length > questionLimit || !Array.isArray(record.tools)
    || !record.tools.length || record.tools.length > coachTools.length || !record.tools.every(isTool)) return;
  return { question: record.question.trim(), tools: [...new Set<CoachTool>(record.tools)] };
}

export function parsePlan(value: unknown, permitted: readonly CoachTool[]): Plan | undefined {
  const record = asRecord(value);
  if (!record || Object.keys(record).length !== 2 || !isTool(record.tool) || !permitted.includes(record.tool)
    || (record.style !== 'brief' && record.style !== 'details')) return;
  return { tool: record.tool, style: record.style };
}

export function coachPlan(question: string): { tool?: CoachTool; safety?: 'urgent' | 'medical'; relativeDays?: number; summary?: boolean } {
  const q = question.toLowerCase();
  if (/throat (?:is )?(?:clos|swell)|struggl\w* to breathe|can(?:not|'t) breathe|anaphylax\w*|(?:tongue|lips?) (?:is |are )?swell|difficulty breathing|shortness of breath after|faint\w* after eating/.test(q)) return { safety: 'urgent' };
  if (/\b(?:diagnos\w*|treat\w*|medication|prescrib\w*|insulin|pregnan\w*|deficien\w*|starv\w*|extreme fasting|fasting|weight loss for|lose weight fast|underweight|calorie restriction|how many calories should i|my diabetes)\b/.test(q)) return { safety: 'medical' };
  if (/\b(?:regulat\w*|claim\w*|fssai)\b/.test(q)) return { tool: 'claims' };
  if (/\b(?:substitut\w*|optimi[sz]\w*|proposal)\b/.test(q)) return { tool: 'optimization' };
  if (/\b(?:budget|spend\w*|basket|grocery|groceries)\b/.test(q)) return { tool: 'basket' };
  if (/\b(?:alternativ\w*|replac\w*|recommended|better products)\b/.test(q)) return { tool: 'alternatives' };
  if (/\b(?:contribut\w*|most of my)\b/.test(q)) return { tool: 'contributors' };
  if (/\b(?:compar\w*|which (?:one|product)|between)\b/.test(q)) return { tool: 'comparison' };
  if (/\b(?:match score|match my|my goals|suitable for me|my allerg\w*|safe for me)\b/.test(q)) return { tool: 'match' };
  if (/\b(?:target\w*|my(?: [\w-]+){0,3} limit\w*)\b/.test(q) && !/\b(?:recorded|intake|diary)\b/.test(q)) return { tool: 'targets' };
  if (/\b(?:week\w*|month\w*|trend\w*|(?:7|30) days)\b/.test(q) && /\b(?:recorded|intake|logged|diary|my|trend\w*)\b/.test(q)) return { tool: 'trends', relativeDays: /month|30 days/.test(q) ? 30 : 7 };
  if (/\b(?:diary|intake|record(?:ed)?|logged|eaten|ate|consumed)\b/.test(q)) return { tool: 'diary' };
  if (/\b(?:ingredients?|additives?|ins\s*[-:]?\s*\d{3,4}|e\s*[-:]?\s*\d{3,4}|preservative|emulsifier|sweetener|tartrazine)\b/.test(q)) return { tool: 'ingredient' };
  if (/\b(?:product|scanned|label|package|per serving|contains?|how much)\b/.test(q)) return { tool: 'product', summary: /explain|summar|overview/.test(q) };
  if (/\b(?:what|why|explain|role|mean|difference)\b/.test(q)) return { tool: 'education' };
  return {};
}
