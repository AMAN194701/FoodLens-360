import { plannerPath, validatePlannerApiResponse } from '../../../shared/planner.ts';
import type { MealPlan, PlannerIntake, ReviewReason } from '../../../shared/planner.ts';
import { asRecord } from '../../../shared/label-text.ts';
import {
  applyGeminiMealSchedule,
  buildPlannerApiPayload,
  buildWeeklyMealPlan,
  filterPermittedMeals,
} from '../../../shared/planner-engine.ts';
import type { ComparisonProduct } from '../comparison/store.ts';

export type GeneratePlanResult = {
  plan: MealPlan;
  ai: boolean;
  notice?: string;
  retryAfter?: number;
};

const rateLimitedNotice = 'AI requests are temporarily limited. Generated your plan locally using FoodLens nutrition rules.';
const unavailableNotice = 'Gemini personalization is temporarily unavailable. Generated your plan locally using FoodLens nutrition rules.';

export async function generatePersonalizedPlan(
  intake: PlannerIntake,
  packagedPool: ComparisonProduct[],
  options: {
    consent?: boolean;
    online?: boolean;
    reasons?: ReviewReason[];
    signal?: AbortSignal;
    send?: typeof fetch;
    paused?: boolean;
    now?: Date;
  } = {},
): Promise<GeneratePlanResult> {
  const localPlan = buildWeeklyMealPlan(intake, packagedPool, { reasons: options.reasons, now: options.now });
  if (!options.consent || options.online === false) {
    return { plan: localPlan, ai: false };
  }
  if (options.paused) {
    return {
      plan: localPlan,
      ai: false,
      notice: rateLimitedNotice,
    };
  }

  const permitted = filterPermittedMeals(intake, options.reasons);
  const payload = buildPlannerApiPayload(intake, options.reasons);
  const permittedSet = new Set(payload.permittedMeals.map((m) => m.id));
  const send = options.send ?? fetch;

  try {
    const response = await send(plannerPath, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      signal: options.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(13_000)])
        : AbortSignal.timeout(13_000),
      body: JSON.stringify(payload),
    });

    if (response.status === 429) {
      const wait = Number(response.headers.get('Retry-After'));
      const code = asRecord(await response.json().catch(() => undefined))?.code;
      return {
        plan: localPlan,
        ai: false,
        retryAfter: Number.isFinite(wait) && wait > 0 ? Math.min(wait, 86_400) : 60,
        notice: code === 'analysis_rate_limited' ? 'FoodLens has reached its local AI request limit. Generated your plan locally using FoodLens nutrition rules.'
          : code === 'gemini_quota' ? 'Gemini is temporarily limiting requests. Generated your plan locally using FoodLens nutrition rules.'
            : rateLimitedNotice,
      };
    }

    if (!response.ok) {
      return {
        plan: localPlan,
        ai: false,
        notice: unavailableNotice,
      };
    }

    const parsed = validatePlannerApiResponse(await response.json(), permittedSet, intake.mealsPerDay);
    if (!parsed) {
      return {
        plan: localPlan,
        ai: false,
        notice: 'Gemini returned an unverified layout. Generated your validated plan locally instead.',
      };
    }

    return {
      plan: applyGeminiMealSchedule(localPlan, parsed, permitted),
      ai: true,
    };
  } catch (error) {
    if (options.signal?.aborted) throw error;
    return {
      plan: localPlan,
      ai: false,
      notice: unavailableNotice,
    };
  }
}
