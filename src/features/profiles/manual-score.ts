import type { LabelResult } from '../../../shared/result-view.ts';
import { foodLensMatch, scoreRules } from './match-score.ts';
import type { Goal } from './profiles.ts';

export function presentManualScore(match: ReturnType<typeof foodLensMatch>, goals: Goal[]): ReturnType<typeof foodLensMatch> {
  if (match.status !== 'scored') return match;
  const completeMicronutrients = !goals.includes('micronutrients') || Object.entries(scoreRules)
    .filter(([, rule]) => rule.baseWeight === 0 && rule.direction === 'more')
    .every(([id]) => match.criteria.some((item) => item.id === id && item.impact !== 'unavailable'));
  if (match.completeness.percent !== 100 || match.unassessedGoals.length || !completeMicronutrients) {
    return { ...match, status: 'insufficient', score: null, reason: 'Enter the remaining amounts on one basis to see a Match Score.' };
  }
  return { ...match, provisional: true };
}

export function labelMatch(result: LabelResult, goals: Goal[]) {
  const match = foodLensMatch(result, goals);
  return result.source === 'manual' ? presentManualScore(match, goals) : match;
}
