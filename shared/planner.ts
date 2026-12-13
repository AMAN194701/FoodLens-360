import type { Allergy, Goal } from '../src/features/profiles/profiles.ts';
import { allergyLabels } from '../src/features/profiles/profiles.ts';
import { asRecord } from './label-text.ts';

export const plannerPath = '/api/planner';

export const plannerGoals = ['weight_gain', 'weight_loss', 'muscle_building', 'weight_maintenance', 'balanced_nutrition'] as const;
export type PlannerGoal = typeof plannerGoals[number];

export const plannerGoalLabels: Record<PlannerGoal, { label: string; summary: string }> = {
  balanced_nutrition: { label: 'Balanced nutrition', summary: 'Everyday variety across grains, pulses, produce, and protein.' },
  weight_maintenance: { label: 'Weight maintenance', summary: 'Steady, satisfying meals aligned with your daily schedule.' },
  muscle_building: { label: 'Muscle building', summary: 'Protein-forward Indian combinations and regular meal spacing.' },
  weight_loss: { label: 'Weight loss', summary: 'Fibre-rich, portion-aware meals without extreme restriction.' },
  weight_gain: { label: 'Weight gain', summary: 'Calorie-dense, wholesome additions using affordable staples.' },
};

export const activityLevels = ['sedentary', 'light', 'moderate', 'active'] as const;
export type ActivityLevel = typeof activityLevels[number];
export const activityLabels: Record<ActivityLevel, string> = {
  sedentary: 'Mostly seated / desk study',
  light: 'Light daily movement & short walks',
  moderate: 'Regular exercise or active commute',
  active: 'Intense sport, labour, or daily training',
};

export const lifestyles = ['student', 'working_professional', 'homemaker', 'other'] as const;
export type Lifestyle = typeof lifestyles[number];
export const lifestyleLabels: Record<Lifestyle, string> = {
  student: 'Student',
  working_professional: 'Working professional',
  homemaker: 'Homemaker',
  other: 'Other routine',
};

export const livingArrangements = ['hostel', 'pg', 'family', 'independent'] as const;
export type LivingArrangement = typeof livingArrangements[number];
export const livingLabels: Record<LivingArrangement, string> = {
  hostel: 'Hostel',
  pg: 'PG / Shared accommodation',
  family: 'With family',
  independent: 'Living independently',
};

export const dietPreferences = ['vegetarian', 'non_vegetarian', 'eggetarian', 'vegan', 'jain'] as const;
export type DietPreference = typeof dietPreferences[number];
export const dietLabels: Record<DietPreference, string> = {
  vegetarian: 'Vegetarian',
  non_vegetarian: 'Non-vegetarian',
  eggetarian: 'Eggetarian',
  vegan: 'Vegan',
  jain: 'Jain (no root vegetables)',
};

export const cookingFacilities = ['full_kitchen', 'basic_induction_kettle', 'mess_canteen', 'no_cooking'] as const;
export type CookingFacility = typeof cookingFacilities[number];
export const cookingLabels: Record<CookingFacility, string> = {
  full_kitchen: 'Full home kitchen (stove / cookware)',
  basic_induction_kettle: 'Kettle, microwave, or single burner only',
  mess_canteen: 'Mess or canteen plus simple room snacks',
  no_cooking: 'No cooking setup (ready-to-eat & assemble only)',
};

export const mealTimings = ['early_bird', 'standard', 'late_evening', 'shift_flexible'] as const;
export type MealTiming = typeof mealTimings[number];
export const mealTimingLabels: Record<MealTiming, string> = {
  early_bird: 'Early schedule (breakfast before 8 AM)',
  standard: 'Standard day (breakfast 8–9 AM, dinner ~8 PM)',
  late_evening: 'Late evening / night study or late dinner',
  shift_flexible: 'Irregular or shift schedule',
};

export const plannerDurations = ['7_days', '14_days', '1_month', '2_months', '3_months'] as const;
export type PlannerDuration = typeof plannerDurations[number];
export const durationLabels: Record<PlannerDuration, { label: string; weeks: number; reviewNote: string }> = {
  '7_days': { label: '7 days', weeks: 1, reviewNote: 'Complete 7-day weekly routine.' },
  '14_days': { label: '14 days', weeks: 2, reviewNote: 'Repeatable 7-day routine: swap proteins, dals, and seasonal produce in Week 2 and review energy/practicality at Day 7.' },
  '1_month': { label: '1 month', weeks: 4, reviewNote: 'Repeatable weekly foundation for 4 weeks: rotate seasonal sabzis/fruits weekly and review after Week 2.' },
  '2_months': { label: '2 months', weeks: 8, reviewNote: 'Repeatable weekly structure across 8 weeks: review budget, food availability, and goals every 2 weeks.' },
  '3_months': { label: '3 months', weeks: 12, reviewNote: 'Long-term weekly framework across 12 weeks: adjust portions with seasonal changes and review monthly.' },
};

export const healthConsiderations = [
  'none',
  'pregnancy_lactation',
  'diabetes_blood_sugar',
  'kidney_renal',
  'eating_disorder_history',
  'other_medical',
] as const;
export type HealthConsideration = typeof healthConsiderations[number];
export const healthLabels: Record<HealthConsideration, string> = {
  none: 'None of these apply',
  pregnancy_lactation: 'Pregnancy or breastfeeding',
  diabetes_blood_sugar: 'Diabetes or blood-sugar management',
  kidney_renal: 'Kidney disease or renal nutrition plan',
  eating_disorder_history: 'Current or past eating disorder recovery',
  other_medical: 'Other condition needing individualized medical diet',
};

export const foodCategories = {
  grains: ['rice', 'roti', 'oats', 'poha', 'bread', 'millets'],
  pulses: ['dal', 'chickpeas', 'rajma', 'moong', 'soya'],
  dairy: ['milk', 'curd', 'paneer'],
  produce: ['fruits', 'vegetables'],
  nuts_seeds: ['nuts_seeds'],
  animal_protein: ['eggs', 'meat_fish'],
} as const;

export const foodAvailabilityLabels: Record<string, string> = {
  rice: 'Rice',
  roti: 'Roti / Whole wheat',
  oats: 'Oats',
  poha: 'Poha / Flattened rice',
  bread: 'Bread',
  millets: 'Millets (jowar, bajra, ragi)',
  dal: 'Dal (toor, masoor, moong dal)',
  chickpeas: 'Chickpeas (chana / chole)',
  rajma: 'Rajma / Kidney beans',
  moong: 'Whole moong / sprouts',
  soya: 'Soya chunks / tofu',
  milk: 'Milk',
  curd: 'Curd / Buttermilk',
  paneer: 'Paneer',
  fruits: 'Fruits (banana, seasonal fruits)',
  vegetables: 'Vegetables (seasonal sabzi, salad)',
  nuts_seeds: 'Nuts & seeds (peanuts, almonds, flax)',
  eggs: 'Eggs',
  meat_fish: 'Meat, chicken & fish',
};

export const reviewReasons = [
  'too_expensive',
  'ingredients_unavailable',
  'difficult_to_prepare',
  'want_more_variety',
  'want_simpler_meals',
  'preferences_changed',
] as const;
export type ReviewReason = typeof reviewReasons[number];
export const reviewReasonLabels: Record<ReviewReason, string> = {
  too_expensive: 'Meals feel too expensive',
  ingredients_unavailable: 'Some ingredients are unavailable',
  difficult_to_prepare: 'Meals are difficult to prepare with my setup',
  want_more_variety: 'Want more variety across the week',
  want_simpler_meals: 'Want simpler, faster everyday meals',
  preferences_changed: 'Dietary or meal preferences have changed',
};

export const weekDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export type WeekDay = typeof weekDays[number];

export const mealSlots = ['breakfast', 'mid_morning', 'lunch', 'evening_snack', 'dinner', 'bedtime'] as const;
export type MealSlot = typeof mealSlots[number];
export const mealSlotLabels: Record<MealSlot, string> = {
  breakfast: 'Breakfast',
  mid_morning: 'Mid-morning',
  lunch: 'Lunch',
  evening_snack: 'Evening snack',
  dinner: 'Dinner',
  bedtime: 'Light evening / milk',
};

export type PlannerIntake = {
  profileId?: string;
  goal: PlannerGoal;
  age?: number;
  heightCm?: number;
  weightKg?: number;
  activity: ActivityLevel;
  lifestyle: Lifestyle;
  living: LivingArrangement;
  diet: DietPreference;
  cooking: CookingFacility;
  dailyBudgetInr?: number;
  mealsPerDay: 3 | 4 | 5 | 6;
  timing: MealTiming;
  allergies: Allergy[];
  health: HealthConsideration[];
  customRestrictions: string;
  likes: string;
  dislikes: string;
  availableFoods: string[];
  customFoods: string[];
  selectedScanIds: string[];
  duration: PlannerDuration;
};

export type CostTier = 'low' | 'moderate' | 'higher';

export type CatalogMeal = {
  id: string;
  name: string;
  slot: MealSlot;
  slots?: MealSlot[];
  portion: string;
  explanation: string;
  swaps: string[];
  diets: DietPreference[];
  allergens: Allergy[];
  containsTerms: string[];
  cooking: CookingFacility[];
  foodsUsed: string[];
  costTier: CostTier;
  simplicity: 'instant' | 'quick' | 'standard';
  goalTags: PlannerGoal[];
  referenceNutrition: {
    energyKcal: string;
    proteinG: string;
    carbsG: string;
    fibreG: string;
    basisNote: string;
  };
};

export type PlannedMeal = {
  slot: MealSlot;
  timingHint: string;
  mealId: string;
  name: string;
  portion: string;
  explanation: string;
  swaps: string[];
  costTier: CostTier;
  packagedId?: string;
  safetyNote?: string;
  optionalNutrition?: CatalogMeal['referenceNutrition'];
};

export type PlannedDay = {
  day: WeekDay;
  meals: PlannedMeal[];
};

export type PlannerSafety = {
  effectiveGoal: PlannerGoal;
  minorAdjusted: boolean;
  /** True when a weight goal was adjusted because age was not entered (missing age must not bypass the minor safeguard). */
  ageUnknown?: boolean;
  requiresMedicalReview: boolean;
  clinicalFlags: HealthConsideration[];
  allergenNotice: string;
  budgetNotice: string;
  medicalDisclaimer: string;
  unconfirmedPackagedWarnings: string[];
};

export type MealPlan = {
  version: 1;
  id: string;
  createdAt: string;
  intake: PlannerIntake;
  safety: PlannerSafety;
  days: PlannedDay[];
  reviewSummary?: string[];
  source: 'local' | 'gemini';
  references: { title: string; url: string }[];
};

export const plannerReferences = [
  { title: 'ICMR–NIN Dietary Guidelines for Indians (2024)', url: 'https://www.nin.res.in/downloads/DietaryGuidelinesforNINwebsite.pdf' },
  { title: 'ICMR–National Institute of Nutrition (IFCT & Resources)', url: 'https://www.nin.res.in/' },
];

export type PlannerApiRequest = {
  goal: PlannerGoal;
  lifestyle: Lifestyle;
  living: LivingArrangement;
  diet: DietPreference;
  cooking: CookingFacility;
  mealsPerDay: 3 | 4 | 5 | 6;
  budgetTier: CostTier;
  availableFoods: string[];
  reviewReasons?: ReviewReason[];
  permittedMeals: { id: string; slot: MealSlot; name: string; costTier: CostTier; simplicity: 'instant' | 'quick' | 'standard' }[];
};

export type PlannerApiResponse = {
  days: { day: WeekDay; mealIds: string[] }[];
};

export function budgetTierFromInr(dailyBudgetInr?: number): CostTier {
  if (dailyBudgetInr === undefined || !Number.isFinite(dailyBudgetInr) || dailyBudgetInr <= 0) return 'moderate';
  if (dailyBudgetInr < 180) return 'low';
  if (dailyBudgetInr >= 400) return 'higher';
  return 'moderate';
}

export function goalFromProfileGoals(goals: Goal[]): PlannerGoal {
  if (goals.includes('weight_management')) return 'weight_loss';
  if (goals.includes('high_protein') || goals.includes('fitness')) return 'muscle_building';
  return 'balanced_nutrition';
}

export function dietFromProfileGoals(goals: Goal[]): DietPreference {
  return goals.includes('vegetarian') ? 'vegetarian' : 'vegetarian';
}

export function defaultIntake(profile?: { id: string; goals: Goal[]; allergies: Allergy[]; custom: string }): PlannerIntake {
  return {
    profileId: profile?.id,
    goal: profile ? goalFromProfileGoals(profile.goals) : 'balanced_nutrition',
    activity: 'moderate',
    lifestyle: 'working_professional',
    living: 'family',
    diet: profile ? dietFromProfileGoals(profile.goals) : 'vegetarian',
    cooking: 'full_kitchen',
    mealsPerDay: 4,
    timing: 'standard',
    allergies: profile ? [...profile.allergies] : [],
    health: ['none'],
    customRestrictions: profile?.custom ?? '',
    likes: '',
    dislikes: '',
    availableFoods: ['rice', 'roti', 'dal', 'curd', 'fruits', 'vegetables'],
    customFoods: [],
    selectedScanIds: [],
    duration: '7_days',
  };
}

export function sanitizeIntake(raw: unknown): PlannerIntake {
  const base = defaultIntake();
  const rec = asRecord(raw);
  if (!rec) return base;
  const pick = <T extends string>(val: unknown, allowed: readonly T[], fallback: T): T =>
    typeof val === 'string' && allowed.includes(val as T) ? (val as T) : fallback;
  const num = (val: unknown, min: number, max: number) =>
    typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max ? val : undefined;
  const strList = (val: unknown, max: number) =>
    Array.isArray(val) ? [...new Set(val.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 60)))].slice(0, max) : [];

  const mealsPerDay = rec.mealsPerDay === 3 || rec.mealsPerDay === 4 || rec.mealsPerDay === 5 || rec.mealsPerDay === 6 ? rec.mealsPerDay : 4;
  const healthRaw = Array.isArray(rec.health) ? rec.health.filter((h): h is HealthConsideration => typeof h === 'string' && healthConsiderations.includes(h as HealthConsideration)) : [];
  const health: HealthConsideration[] = healthRaw.length ? [...new Set(healthRaw.filter((h) => h !== 'none'))] : ['none'];
  if (!health.length) health.push('none');

  return {
    profileId: typeof rec.profileId === 'string' ? rec.profileId.slice(0, 80) : undefined,
    goal: pick(rec.goal, plannerGoals, base.goal),
    age: num(rec.age, 5, 110),
    heightCm: num(rec.heightCm, 70, 240),
    weightKg: num(rec.weightKg, 15, 250),
    activity: pick(rec.activity, activityLevels, base.activity),
    lifestyle: pick(rec.lifestyle, lifestyles, base.lifestyle),
    living: pick(rec.living, livingArrangements, base.living),
    diet: pick(rec.diet, dietPreferences, base.diet),
    cooking: pick(rec.cooking, cookingFacilities, base.cooking),
    dailyBudgetInr: num(rec.dailyBudgetInr, 30, 50_000),
    mealsPerDay,
    timing: pick(rec.timing, mealTimings, base.timing),
    allergies: Array.isArray(rec.allergies) ? [...new Set(rec.allergies.filter((a): a is Allergy => typeof a === 'string' && Object.hasOwn(allergyLabels, a)))] : [],
    health,
    customRestrictions: typeof rec.customRestrictions === 'string' ? rec.customRestrictions.trim().slice(0, 300) : '',
    likes: typeof rec.likes === 'string' ? rec.likes.trim().slice(0, 250) : '',
    dislikes: typeof rec.dislikes === 'string' ? rec.dislikes.trim().slice(0, 250) : '',
    availableFoods: strList(rec.availableFoods, 40),
    customFoods: strList(rec.customFoods, 25),
    selectedScanIds: strList(rec.selectedScanIds, 20),
    duration: pick(rec.duration, plannerDurations, base.duration),
  };
}

export function validatePlannerApiRequest(value: unknown): PlannerApiRequest | undefined {
  const rec = asRecord(value);
  if (!rec) return;
  const pick = <T extends string>(val: unknown, allowed: readonly T[]): T | undefined =>
    typeof val === 'string' && allowed.includes(val as T) ? (val as T) : undefined;
  const goal = pick(rec.goal, plannerGoals);
  const lifestyle = pick(rec.lifestyle, lifestyles);
  const living = pick(rec.living, livingArrangements);
  const diet = pick(rec.diet, dietPreferences);
  const cooking = pick(rec.cooking, cookingFacilities);
  const mealsPerDay = rec.mealsPerDay === 3 || rec.mealsPerDay === 4 || rec.mealsPerDay === 5 || rec.mealsPerDay === 6 ? rec.mealsPerDay : undefined;
  const budgetTier = pick(rec.budgetTier, ['low', 'moderate', 'higher'] as const);
  if (!goal || !lifestyle || !living || !diet || !cooking || !mealsPerDay || !budgetTier || !Array.isArray(rec.permittedMeals) || !rec.permittedMeals.length || rec.permittedMeals.length > 60) {
    return;
  }
  const availableFoods = Array.isArray(rec.availableFoods)
    ? rec.availableFoods.filter((x): x is string => typeof x === 'string' && x.length <= 40).slice(0, 30)
    : [];
  const permittedMeals = rec.permittedMeals.flatMap((entry) => {
    const item = asRecord(entry);
    const slot = pick(item?.slot, mealSlots);
    const costTier = pick(item?.costTier, ['low', 'moderate', 'higher'] as const);
    const simplicity = pick(item?.simplicity, ['instant', 'quick', 'standard'] as const);
    if (!item || typeof item.id !== 'string' || !/^[a-z0-9_-]{2,40}$/.test(item.id)
      || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 100
      || !slot || !costTier || !simplicity) return [];
    return [{ id: item.id, slot, name: item.name.trim(), costTier, simplicity }];
  });
  if (!permittedMeals.length) return;
  const reasons = Array.isArray(rec.reviewReasons)
    ? rec.reviewReasons.filter((r): r is ReviewReason => typeof r === 'string' && reviewReasons.includes(r as ReviewReason))
    : undefined;
  return {
    goal, lifestyle, living, diet, cooking, mealsPerDay, budgetTier, availableFoods,
    ...(reasons?.length ? { reviewReasons: reasons } : {}),
    permittedMeals,
  };
}

export function validatePlannerApiResponse(value: unknown, permittedIds: Set<string>, mealsPerDay: number): PlannerApiResponse | undefined {
  const rec = asRecord(value);
  if (!rec || !Array.isArray(rec.days) || rec.days.length !== 7) return;
  const days: { day: WeekDay; mealIds: string[] }[] = [];
  for (let i = 0; i < 7; i++) {
    const entry = asRecord(rec.days[i]);
    const expectedDay = weekDays[i]!;
    if (!entry || entry.day !== expectedDay || !Array.isArray(entry.mealIds) || entry.mealIds.length !== mealsPerDay) return;
    const mealIds = entry.mealIds.filter((id): id is string => typeof id === 'string' && permittedIds.has(id));
    if (mealIds.length !== mealsPerDay) return;
    days.push({ day: expectedDay, mealIds });
  }
  return { days };
}
