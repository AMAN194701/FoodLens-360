import { asRecord } from '../../../shared/label-text.ts';
import { sanitizeIntake, weekDays } from '../../../shared/planner.ts';
import type { MealPlan, PlannerIntake } from '../../../shared/planner.ts';
import { workspaceKey } from '../cloud/policy.ts';

export type PlannerWorkspace = {
  version: 1;
  intake?: PlannerIntake;
  activePlan?: MealPlan;
  savedPlans: MealPlan[];
};

export const plannerStorageKey = (owner: string) => workspaceKey('foodlens.planner.v1', owner);

function validatePlan(raw: unknown): MealPlan | undefined {
  const rec = asRecord(raw);
  if (!rec || rec.version !== 1 || typeof rec.id !== 'string' || typeof rec.createdAt !== 'string') return;
  if (!Array.isArray(rec.days) || rec.days.length !== 7) return;
  const safety = asRecord(rec.safety);
  if (!safety || typeof safety.medicalDisclaimer !== 'string') return;

  const days = rec.days.flatMap((d, index) => {
    const dayRec = asRecord(d);
    if (!dayRec || dayRec.day !== weekDays[index] || !Array.isArray(dayRec.meals)) return [];
    const meals = dayRec.meals.flatMap((m) => {
      const meal = asRecord(m);
      if (!meal || typeof meal.name !== 'string' || typeof meal.portion !== 'string' || typeof meal.mealId !== 'string') return [];
      return [{
        slot: typeof meal.slot === 'string' ? meal.slot : 'lunch',
        timingHint: typeof meal.timingHint === 'string' ? meal.timingHint : '',
        mealId: meal.mealId.slice(0, 60),
        name: meal.name.slice(0, 140),
        portion: meal.portion.slice(0, 180),
        explanation: typeof meal.explanation === 'string' ? meal.explanation.slice(0, 260) : '',
        swaps: Array.isArray(meal.swaps) ? meal.swaps.filter((s): s is string => typeof s === 'string').slice(0, 4) : [],
        costTier: meal.costTier === 'low' || meal.costTier === 'higher' ? meal.costTier : 'moderate',
        ...(typeof meal.packagedId === 'string' ? { packagedId: meal.packagedId.slice(0, 80) } : {}),
        ...(typeof meal.safetyNote === 'string' ? { safetyNote: meal.safetyNote.slice(0, 200) } : {}),
        ...(asRecord(meal.optionalNutrition) ? { optionalNutrition: meal.optionalNutrition } : {}),
      }];
    });
    return meals.length ? [{ day: weekDays[index]!, meals }] : [];
  });

  if (days.length !== 7) return;
  return {
    ...(rec as unknown as MealPlan),
    intake: sanitizeIntake(rec.intake),
    days: days as MealPlan['days'],
    source: rec.source === 'gemini' ? 'gemini' : 'local',
  };
}

export function readPlannerWorkspace(raw: string | null): PlannerWorkspace {
  const empty: PlannerWorkspace = { version: 1, savedPlans: [] };
  if (!raw || raw.length > 600_000) return empty;
  try {
    const data = asRecord(JSON.parse(raw));
    if (data?.version !== 1) return empty;
    const intake = data.intake ? sanitizeIntake(data.intake) : undefined;
    const activePlan = data.activePlan ? validatePlan(data.activePlan) : undefined;
    const savedPlans = Array.isArray(data.savedPlans)
      ? data.savedPlans.map(validatePlan).filter((p): p is MealPlan => Boolean(p)).slice(0, 4)
      : [];
    return { version: 1, intake, activePlan, savedPlans };
  } catch {
    return empty;
  }
}

export function savePlannerWorkspace(owner: string, state: PlannerWorkspace): boolean {
  try {
    const trimmed: PlannerWorkspace = {
      version: 1,
      intake: state.intake,
      activePlan: state.activePlan,
      savedPlans: state.savedPlans.slice(0, 4),
    };
    localStorage.setItem(plannerStorageKey(owner), JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
}
