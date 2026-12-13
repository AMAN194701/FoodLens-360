import { matchProfileAllergens } from '../src/features/profiles/allergen-match.ts';
import type { Allergy } from '../src/features/profiles/profiles.ts';
import type { ComparisonProduct } from '../src/features/comparison/store.ts';
import { productIdentity } from '../src/features/comparison/compare.ts';
import { indianMealCatalog } from './planner-catalog.ts';
import {
  budgetTierFromInr,
  plannerReferences,
  weekDays,
} from './planner.ts';
import type {
  CatalogMeal,
  HealthConsideration,
  MealPlan,
  MealSlot,
  MealTiming,
  PlannedDay,
  PlannedMeal,
  PlannerApiRequest,
  PlannerApiResponse,
  PlannerGoal,
  PlannerIntake,
  PlannerSafety,
  ReviewReason,
} from './planner.ts';
import { partitionWarnings } from './warnings.ts';

export function slotsForCount(count: 3 | 4 | 5 | 6): MealSlot[] {
  if (count === 3) return ['breakfast', 'lunch', 'dinner'];
  if (count === 4) return ['breakfast', 'lunch', 'evening_snack', 'dinner'];
  if (count === 5) return ['breakfast', 'mid_morning', 'lunch', 'evening_snack', 'dinner'];
  return ['breakfast', 'mid_morning', 'lunch', 'evening_snack', 'dinner', 'bedtime'];
}

const slotTimingMap: Record<MealTiming, Record<MealSlot, string>> = {
  early_bird: {
    breakfast: '6:45 – 7:45 AM',
    mid_morning: '10:00 AM',
    lunch: '12:30 – 1:30 PM',
    evening_snack: '4:00 – 4:30 PM',
    dinner: '7:00 – 7:45 PM',
    bedtime: '8:45 PM',
  },
  standard: {
    breakfast: '8:00 – 9:00 AM',
    mid_morning: '11:00 AM',
    lunch: '1:00 – 2:00 PM',
    evening_snack: '4:30 – 5:30 PM',
    dinner: '7:30 – 8:30 PM',
    bedtime: '9:30 PM',
  },
  late_evening: {
    breakfast: '9:00 – 10:00 AM',
    mid_morning: '12:00 PM',
    lunch: '2:00 – 3:00 PM',
    evening_snack: '5:30 – 6:30 PM',
    dinner: '8:45 – 9:45 PM',
    bedtime: '10:45 PM',
  },
  shift_flexible: {
    breakfast: 'Within 1–2 hours of waking',
    mid_morning: 'Mid-first work block',
    lunch: 'Main midday / mid-shift break',
    evening_snack: 'Between main meals',
    dinner: '2–3 hours before sleep',
    bedtime: 'Optional light closing snack',
  },
};

function termsFromText(input: string): string[] {
  return input
    .toLowerCase()
    .split(/[,;\n/|]+/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 2);
}

const clinicalKeywords = /\b(pregnan|lactat|breastfeed|diabet|insulin|blood sugar|kidney|renal|dialysis|eating disorder|anorex|bulimi|pcos|thyroid|hypertension|ulcer)\b/i;
const nonVegFoodTerms = /\b(chicken|mutton|fish|prawn|shrimp|crab|meat|pork|beef|egg|eggs|tuna|salmon)\b/i;
const milkTerms = /\b(milk|curd|dahi|yogurt|yoghurt|paneer|buttermilk|chaas|lassi|cheese|ghee|butter|whey|cream|malai|khoya|khoa)\b/i;
const jainDisallowedTerms = /\b(onion|garlic|potato|aloo|carrot|gajar|beet|radish|mooli|ginger|adrak|yam|sweet potato|egg|meat|chicken|fish)\b/i;

const allergenKeywordMap: Record<Allergy, RegExp> = {
  milk: milkTerms,
  egg: /\b(egg|eggs|anda|omelette|bhurji|mayonnaise)\b/i,
  wheat: /\b(wheat|roti|chapati|phulka|dalia|bread|toast|maida|atta|suji|semolina|seitan)\b/i,
  soy: /\b(soy|soya|tofu|edamame|tempeh)\b/i,
  peanuts: /\b(peanut|peanuts|groundnut|moongfali|singdana)\b/i,
  tree_nuts: /\b(almond|almonds|cashew|kaju|walnut|pistachio|pista|hazelnut|badam)\b/i,
  fish: /\b(fish|rohu|katla|salmon|tuna|surmai|pomfret|mackerel|sardine|machli)\b/i,
  crustaceans: /\b(prawn|prawns|shrimp|crab|lobster|jhinga)\b/i,
  molluscs: /\b(clam|oyster|mussel|squid|octopus|scallop)\b/i,
  sesame: /\b(sesame|til|tahini)\b/i,
  mustard: /\b(mustard|rai|sarson)\b/i,
  celery: /\b(celery|ajwain leaf)\b/i,
  lupin: /\b(lupin)\b/i,
  sulfites: /\b(sulfite|sulphite|dried fruit)\b/i,
};

export function isTextSafeForIntake(text: string, intake: PlannerIntake): { safe: boolean; reason?: string } {
  for (const allergy of intake.allergies) {
    if (allergenKeywordMap[allergy].test(text)) {
      return { safe: false, reason: `Matches ${allergy.replace('_', ' ')} allergy` };
    }
  }
  if ((intake.diet === 'vegetarian' || intake.diet === 'vegan' || intake.diet === 'jain') && nonVegFoodTerms.test(text)) {
    return { safe: false, reason: 'Conflicts with dietary preference' };
  }
  if (intake.diet === 'eggetarian' && /\b(chicken|mutton|fish|prawn|shrimp|meat|pork|beef)\b/i.test(text)) {
    return { safe: false, reason: 'Conflicts with eggetarian preference' };
  }
  if (intake.diet === 'vegan' && milkTerms.test(text)) {
    return { safe: false, reason: 'Contains dairy' };
  }
  if (intake.diet === 'jain' && jainDisallowedTerms.test(text)) {
    return { safe: false, reason: 'Conflicts with Jain preference' };
  }
  return { safe: true };
}

export function isAvailableFoodSafe(foodKey: string, intake: PlannerIntake): boolean {
  if ((foodKey === 'milk' || foodKey === 'curd' || foodKey === 'paneer') && (intake.allergies.includes('milk') || intake.diet === 'vegan')) {
    return false;
  }
  if (foodKey === 'eggs' && (intake.allergies.includes('egg') || intake.diet === 'vegetarian' || intake.diet === 'vegan' || intake.diet === 'jain')) {
    return false;
  }
  if (foodKey === 'meat_fish' && (intake.diet !== 'non_vegetarian' || intake.allergies.includes('fish') || intake.allergies.includes('crustaceans') || intake.allergies.includes('molluscs'))) {
    return false;
  }
  if (foodKey === 'soya' && intake.allergies.includes('soy')) return false;
  if (foodKey === 'roti' && intake.allergies.includes('wheat')) return false;
  if (foodKey === 'bread' && intake.allergies.includes('wheat')) return false;
  return true;
}

export function deduplicatePackagedPool(products: ComparisonProduct[]): ComparisonProduct[] {
  const seen = new Map<string, ComparisonProduct>();
  for (const product of products) {
    const id = productIdentity(product.result);
    const barcode = product.result.readings.find((r) => r.field === 'barcode')?.value?.trim();
    const weight = product.result.readings.find((r) => r.field === 'package_weight')?.value?.trim();
    const key = barcode
      ? `bc:${barcode.toLowerCase()}`
      : `nm:${(id.brand ?? '').toLowerCase()}|${id.name.toLowerCase()}|${(id.variant ?? '').toLowerCase()}|${(weight ?? '').toLowerCase()}`;
    if (!seen.has(key)) seen.set(key, product);
  }
  return [...seen.values()];
}

export function evaluatePlannerSafety(intake: PlannerIntake, selectedScans: ComparisonProduct[]): PlannerSafety {
  // Missing age must not bypass the under-18 safeguard: weight-change goals stay
  // locked to balanced nutrition until an adult age is entered.
  const weightGoalSelected = intake.goal === 'weight_loss' || intake.goal === 'weight_gain';
  const ageUnknown = weightGoalSelected && intake.age === undefined;
  const minorAdjusted = weightGoalSelected && (intake.age === undefined || intake.age < 18);
  const effectiveGoal: PlannerGoal = minorAdjusted ? 'balanced_nutrition' : intake.goal;
  const clinicalFlags = intake.health.filter((h): h is HealthConsideration => h !== 'none');
  const customClinical = clinicalKeywords.test(intake.customRestrictions);
  const requiresMedicalReview = clinicalFlags.length > 0 || customClinical;

  const allergenNotice = intake.allergies.length > 0
    ? 'Excluded catalog dishes tagged with your selected allergies. Homemade and outside-mess items can still face shared-utensil cross-contact; packaged scans without full allergen panels cannot guarantee allergen freedom.'
    : 'Allergy filters can only exclude declared ingredients. Always check original packages and kitchen preparation for cross-contact.';

  const budgetNotice = intake.dailyBudgetInr !== undefined
    ? `Affordability guide for ~₹${intake.dailyBudgetInr}/day uses general Indian staple cost tiers (not live market prices). Verify local grocery or mess costs against your usual shops.`
    : 'No daily budget entered. Meals prioritize everyday Indian staples; set a daily INR budget anytime to emphasize lower-cost options.';

  const medicalDisclaimer = ageUnknown
    ? 'Age safeguard: because your age was not entered, FoodLens will not create weight-loss or weight-gain goals — leaving age blank must not bypass the under-18 safeguard. This plan focuses on balanced nutrition; add your age if you want weight goals personalised, and consult a doctor or registered dietitian for weight or growth concerns.'
    : minorAdjusted
    ? 'Under-18 safeguard: FoodLens does not generate weight-loss or weight-gain prescriptions for minors. Focusing instead on balanced, age-appropriate nourishment—consult a pediatrician or registered dietitian for growth goals.'
    : requiresMedicalReview
      ? 'Important wellness notice: Because you noted a health or life-stage consideration, this general meal schedule is informational only and does not replace individualized advice from a doctor or registered clinical dietitian. Never adjust prescribed medicines based on this planner.'
      : 'General wellness planner based on ICMR–NIN Indian dietary guidance. It is not a medical dietitian, makes no fixed weight-change promises, and avoids crash diets or medical treatment advice.';

  const unconfirmedPackagedWarnings: string[] = [];
  for (const product of selectedScans) {
    const name = productIdentity(product.result).name;
    const { safety: safetyWarnings } = partitionWarnings(product.result.readings);
    if (safetyWarnings.length > 0) {
      unconfirmedPackagedWarnings.push(`${name}: ${safetyWarnings.map((w) => w.reading.value).join('; ')}`);
    }
    if (intake.allergies.length > 0) {
      const check = matchProfileAllergens(intake.allergies, product.result.readings);
      if (check.declared.length || check.ingredients.length) {
        unconfirmedPackagedWarnings.push(`${name}: contains declared/ingredient match for selected allergy — excluded from plan suggestions.`);
      } else if (check.precautionary.length) {
        unconfirmedPackagedWarnings.push(`${name}: possible allergen cross-contact on package — excluded unless verified safe.`);
      } else if (check.missing.length || check.incomplete || check.uncertain.length || product.result.issues.length > 0) {
        unconfirmedPackagedWarnings.push(`${name}: allergen/cross-contact declaration is incomplete on scan; verify the physical package before eating.`);
      }
    } else if (!product.result.readings.some((r) => r.field === 'declared_allergens')) {
      unconfirmedPackagedWarnings.push(`${name}: no allergen box was captured in scan — verify the original package.`);
    }
  }

  return {
    effectiveGoal,
    minorAdjusted,
    ...(ageUnknown ? { ageUnknown } : {}),
    requiresMedicalReview,
    clinicalFlags,
    allergenNotice,
    budgetNotice,
    medicalDisclaimer,
    unconfirmedPackagedWarnings: [...new Set(unconfirmedPackagedWarnings)],
  };
}

export function isPackagedFoodSafe(product: ComparisonProduct, intake: PlannerIntake): { safe: boolean; warning?: string } {
  if (intake.allergies.length > 0) {
    const check = matchProfileAllergens(intake.allergies, product.result.readings);
    if (check.declared.length > 0 || check.ingredients.length > 0 || check.precautionary.length > 0) {
      return { safe: false, warning: 'Matches selected allergy or cross-contact risk.' };
    }
  }
  const ingText = product.result.readings
    .filter((r) => r.field === 'ingredients' || r.field === 'product_name')
    .map((r) => r.value)
    .join(' ');

  if (intake.diet === 'vegetarian' || intake.diet === 'vegan' || intake.diet === 'jain') {
    if (nonVegFoodTerms.test(ingText)) return { safe: false, warning: 'Contains non-vegetarian or egg ingredients.' };
  }
  if (intake.diet === 'eggetarian' && /\b(chicken|mutton|fish|prawn|shrimp|meat|pork|beef)\b/i.test(ingText)) {
    return { safe: false, warning: 'Contains meat or fish.' };
  }
  if (intake.diet === 'vegan' && milkTerms.test(ingText)) {
    return { safe: false, warning: 'Contains dairy ingredients.' };
  }
  if (intake.diet === 'jain' && jainDisallowedTerms.test(ingText)) {
    return { safe: false, warning: 'May include onion, garlic, or root vegetables.' };
  }

  const missingAllergenBox = !product.result.readings.some((r) => r.field === 'declared_allergens');
  return {
    safe: true,
    warning: missingAllergenBox || product.result.issues.length > 0
      ? 'Scan allergen details incomplete — check original label before eating.'
      : undefined,
  };
}

export function filterPermittedMeals(intake: PlannerIntake, feedbackReasons: ReviewReason[] = []): CatalogMeal[] {
  const dislikeTerms = [...termsFromText(intake.dislikes), ...termsFromText(intake.customRestrictions)]
    .filter((term) => !clinicalKeywords.test(term));

  const strict = indianMealCatalog.filter((meal) => {
    if (!meal.diets.includes(intake.diet)) return false;
    if (intake.allergies.some((a) => meal.allergens.includes(a))) return false;
    const textBlob = `${meal.name} ${meal.containsTerms.join(' ')} ${meal.foodsUsed.join(' ')}`.toLowerCase();
    if (!isTextSafeForIntake(textBlob, intake).safe) return false;
    if (dislikeTerms.some((term) => textBlob.includes(term))) return false;
    if (feedbackReasons.includes('difficult_to_prepare') || intake.cooking === 'no_cooking') {
      if (!meal.cooking.includes('no_cooking') && meal.simplicity === 'standard' && !meal.cooking.includes(intake.cooking)) return false;
    }
    return true;
  });

  // Never relax diet or allergies! Only widen cooking compatibility if strict cooking filter empties options.
  const safePool = strict.length > 0 ? strict : indianMealCatalog.filter((meal) => {
    if (!meal.diets.includes(intake.diet)) return false;
    if (intake.allergies.some((a) => meal.allergens.includes(a))) return false;
    const textBlob = `${meal.name} ${meal.containsTerms.join(' ')}`.toLowerCase();
    if (!isTextSafeForIntake(textBlob, intake).safe) return false;
    return !dislikeTerms.some((term) => textBlob.includes(term));
  });

  if (feedbackReasons.includes('difficult_to_prepare')) {
    const easier = safePool.filter((m) => m.simplicity !== 'standard');
    if (easier.length >= 4) return easier;
  }
  return safePool;
}

function mealFitsSlot(meal: CatalogMeal, slot: MealSlot): boolean {
  return meal.slot === slot || (meal.slots?.includes(slot) ?? false);
}

function scoreMealForDay(
  meal: CatalogMeal,
  slot: MealSlot,
  intake: PlannerIntake,
  effectiveGoal: PlannerGoal,
  usedRecently: Set<string>,
  reasons: ReviewReason[],
): number {
  let score = 0;
  if (meal.slot === slot) score += 12;
  else if (meal.slots?.includes(slot)) score += 7;
  else return -100;

  if (meal.cooking.includes(intake.cooking)) score += 24;
  else if (intake.cooking === 'no_cooking' && meal.simplicity === 'instant') score += 16;
  else if (intake.cooking === 'basic_induction_kettle' && meal.simplicity !== 'standard') score += 14;

  // Strongly prioritize foods already available to the user (ignoring unsafe custom/available staples)
  const safeAvail = new Set(intake.availableFoods.filter((key) => isAvailableFoodSafe(key, intake)));
  const availMatches = meal.foodsUsed.filter((f) => safeAvail.has(f)).length;
  score += availMatches * 12;

  // Boost safe custom food and user likes matches
  const safeCustomFoods = intake.customFoods.filter((f) => isTextSafeForIntake(f, intake).safe);
  const likeTerms = [...termsFromText(intake.likes), ...safeCustomFoods.map((f) => f.toLowerCase())];
  const textBlob = `${meal.name} ${meal.containsTerms.join(' ')} ${meal.foodsUsed.join(' ')}`.toLowerCase();
  for (const term of likeTerms) {
    if (term.length >= 2 && textBlob.includes(term)) score += 12;
  }

  // Strong goal fit so weight_loss, weight_gain, and muscle_building produce tailored selections
  if (meal.goalTags.includes(effectiveGoal)) score += 18;

  // Budget awareness (without inventing exact prices)
  const budgetTier = budgetTierFromInr(intake.dailyBudgetInr);
  if (budgetTier === 'low' || reasons.includes('too_expensive')) {
    if (meal.costTier === 'low') score += 18;
    else if (meal.costTier === 'higher') score -= 18;
  }

  if (reasons.includes('want_simpler_meals') || intake.living === 'hostel' || intake.living === 'pg') {
    if (meal.simplicity === 'instant') score += 10;
    else if (meal.simplicity === 'quick') score += 6;
  }

  // Encourage weekly variety
  if (usedRecently.has(meal.id)) {
    score -= reasons.includes('want_more_variety') ? 35 : 16;
  }

  return score;
}

function packagedSnackOption(product: ComparisonProduct, intake: PlannerIntake): PlannedMeal | undefined {
  const safeCheck = isPackagedFoodSafe(product, intake);
  if (!safeCheck.safe) return undefined;
  const id = productIdentity(product.result);
  const serving = product.result.readings.find((r) => r.field === 'serving_size');
  const portion = serving ? `1 printed serving (${serving.value} ${serving.unit})` : '1 small mindful portion (check label serving size)';
  return {
    slot: 'evening_snack',
    timingHint: slotTimingMap[intake.timing].evening_snack,
    mealId: `pkg_${product.id}`,
    name: `${id.name}${id.brand ? ` (${id.brand})` : ''} · Saved packaged option`,
    portion,
    explanation: isAvailableFoodSafe('milk', intake)
      ? 'Included from your available scanned FoodLens products. Pair with fruit, water, or milk/curd where needed.'
      : 'Included from your available scanned FoodLens products. Pair with fruit, herbal tea, or water where needed.',
    swaps: ['Seasonal fruit + roasted chana', 'Moong sprouts chaat'],
    costTier: 'low',
    packagedId: product.id,
    safetyNote: safeCheck.warning,
  };
}

export function buildWeeklyMealPlan(
  intake: PlannerIntake,
  packagedPool: ComparisonProduct[] = [],
  options: { reasons?: ReviewReason[]; id?: string; now?: Date } = {},
): MealPlan {
  const selectedScans = packagedPool.filter((p) => intake.selectedScanIds.includes(p.id));
  const safety = evaluatePlannerSafety(intake, selectedScans);
  const reasons = options.reasons ?? [];
  const permitted = filterPermittedMeals(intake, reasons);
  const slots = slotsForCount(intake.mealsPerDay);
  const timings = slotTimingMap[intake.timing];
  const safePackaged = selectedScans
    .map((item) => packagedSnackOption(item, intake))
    .filter((entry): entry is PlannedMeal => Boolean(entry));

  const recentBySlot = new Map<MealSlot, string[]>();
  const days: PlannedDay[] = weekDays.map((day, dayIndex) => {
    const meals: PlannedMeal[] = slots.map((slot) => {
      // Offer user-selected safe packaged scan cleanly on alternating snack slots (never as every meal!)
      if (slot === 'evening_snack' && safePackaged.length > 0 && dayIndex % 3 === 1) {
        const chosenPkg = safePackaged[Math.floor(dayIndex / 3) % safePackaged.length]!;
        return { ...chosenPkg, slot, timingHint: timings[slot] };
      }

      const history = recentBySlot.get(slot) ?? [];
      const recentSet = new Set(history.slice(-2));
      const slotCandidates = permitted.filter((meal) => mealFitsSlot(meal, slot));
      const fallbackCandidates = slotCandidates.length > 0 ? slotCandidates : permitted;
      const ranked = [...fallbackCandidates].sort((a, b) => {
        const diff = scoreMealForDay(b, slot, intake, safety.effectiveGoal, recentSet, reasons)
          - scoreMealForDay(a, slot, intake, safety.effectiveGoal, recentSet, reasons);
        if (diff !== 0) return diff;
        // Deterministic rotation tie-breaker across days
        return ((a.id.charCodeAt(0) + dayIndex) % 7) - ((b.id.charCodeAt(0) + dayIndex) % 7);
      });
      const pick = ranked[0];
      if (!pick) {
        return {
          slot,
          timingHint: timings[slot],
          mealId: `custom_${slot}`,
          name: 'Custom safe staple combination',
          portion: '1 balanced plate with available safe grains, pulses/protein & produce',
          explanation: 'Your current combination of restrictions leaves no preset catalog entry for this slot; combine your listed safe staples.',
          swaps: intake.customFoods.slice(0, 2),
          costTier: 'low',
        };
      }
      history.push(pick.id);
      recentBySlot.set(slot, history);
      return toPlannedMeal(pick, slot, timings[slot], intake);
    });
    return { day, meals };
  });

  const reviewSummary = reasons.length > 0
    ? reasons.map((reason) => {
      if (reason === 'too_expensive') return 'Prioritized low-cost Indian staples (poha, dal, chana, khichdi, seasonal fruit).';
      if (reason === 'ingredients_unavailable') return 'Focused closely on your selected available home ingredients.';
      if (reason === 'difficult_to_prepare') return 'Switched to simpler, one-pot or zero-cooking meal preparations.';
      if (reason === 'want_more_variety') return 'Increased day-to-day rotation between Monday and Sunday.';
      if (reason === 'want_simpler_meals') return 'Simplified meals to repeatable, fast everyday combinations.';
      return 'Preferences updated while keeping active safety and allergy protections in place.';
    })
    : undefined;

  return {
    version: 1,
    id: options.id ?? crypto.randomUUID?.() ?? `plan-${Date.now()}`,
    createdAt: (options.now ?? new Date()).toISOString(),
    intake: { ...intake },
    safety,
    days,
    reviewSummary,
    source: 'local',
    references: plannerReferences,
  };
}

export function toPlannedMeal(meal: CatalogMeal, slot: MealSlot, timingHint: string, intake?: PlannerIntake): PlannedMeal {
  const safeSwaps = intake
    ? meal.swaps.filter((swap) => isTextSafeForIntake(swap, intake).safe)
    : meal.swaps;
  return {
    slot,
    timingHint,
    mealId: meal.id,
    name: meal.name,
    portion: meal.portion,
    explanation: meal.explanation,
    swaps: safeSwaps,
    costTier: meal.costTier,
    optionalNutrition: meal.referenceNutrition,
  };
}

export function replacementChoicesForSlot(
  intake: PlannerIntake,
  slot: MealSlot,
  currentMealId: string,
  packagedPool: ComparisonProduct[] = [],
): PlannedMeal[] {
  const timingHint = slotTimingMap[intake.timing][slot];
  const permitted = filterPermittedMeals(intake)
    .filter((meal) => meal.id !== currentMealId && mealFitsSlot(meal, slot))
    .map((meal) => toPlannedMeal(meal, slot, timingHint, intake));

  const pkgOptions = slot === 'evening_snack' || slot === 'mid_morning'
    ? packagedPool
      .filter((p) => intake.selectedScanIds.includes(p.id) && `pkg_${p.id}` !== currentMealId)
      .map((p) => packagedSnackOption(p, intake))
      .filter((entry): entry is PlannedMeal => Boolean(entry))
      .map((entry) => ({ ...entry, slot, timingHint }))
    : [];

  return [...permitted, ...pkgOptions];
}

export function replaceMealInPlan(
  plan: MealPlan,
  dayIndex: number,
  mealIndex: number,
  replacement: PlannedMeal,
): MealPlan {
  const days = plan.days.map((day, idx) => {
    if (idx !== dayIndex) return day;
    const meals = day.meals.map((meal, mIdx) => (mIdx === mealIndex ? replacement : meal));
    return { ...day, meals };
  });
  return { ...plan, days };
}

export function buildPlannerApiPayload(intake: PlannerIntake, reasons: ReviewReason[] = []): PlannerApiRequest {
  // Perform allergy, clinical, and dietary filtering strictly locally BEFORE sending permitted meal IDs!
  const permitted = filterPermittedMeals(intake, reasons);
  return {
    goal: (intake.age === undefined || intake.age < 18) && (intake.goal === 'weight_loss' || intake.goal === 'weight_gain')
      ? 'balanced_nutrition'
      : intake.goal,
    lifestyle: intake.lifestyle,
    living: intake.living,
    diet: intake.diet,
    cooking: intake.cooking,
    mealsPerDay: intake.mealsPerDay,
    budgetTier: budgetTierFromInr(intake.dailyBudgetInr),
    availableFoods: intake.availableFoods.slice(0, 30),
    ...(reasons.length ? { reviewReasons: reasons } : {}),
    permittedMeals: permitted.map((meal) => ({
      id: meal.id,
      slot: meal.slot,
      name: meal.name,
      costTier: meal.costTier,
      simplicity: meal.simplicity,
    })),
  };
}

export function applyGeminiMealSchedule(
  localPlan: MealPlan,
  aiSchedule: PlannerApiResponse,
  permittedMeals: CatalogMeal[],
): MealPlan {
  const byId = new Map(permittedMeals.map((m) => [m.id, m]));
  const timings = slotTimingMap[localPlan.intake.timing];
  const slots = slotsForCount(localPlan.intake.mealsPerDay);
  const days: PlannedDay[] = aiSchedule.days.map((aiDay, dayIndex) => {
    const fallbackDay = localPlan.days[dayIndex]!;
    const meals: PlannedMeal[] = aiDay.mealIds.map((mealId, mealIdx) => {
      const slot = slots[mealIdx] ?? fallbackDay.meals[mealIdx]?.slot ?? 'lunch';
      const timingHint = timings[slot];
      const existingPkg = fallbackDay.meals[mealIdx];
      // Preserve explicitly injected packaged snack slot or validate AI pick against local catalog
      if (existingPkg?.packagedId) return existingPkg;
      const verified = byId.get(mealId);
      if (!verified) return fallbackDay.meals[mealIdx]!;
      return toPlannedMeal(verified, slot, timingHint, localPlan.intake);
    });
    return { day: aiDay.day, meals };
  });

  return {
    ...localPlan,
    days,
    source: 'gemini',
  };
}

export function formatPlannerMarkdown(plan: MealPlan): string {
  const lines: string[] = [
    `# FoodLens 360 — Personalized Nutrition & Meal Plan`,
    `Goal: ${plan.safety.effectiveGoal.replaceAll('_', ' ')} | Duration: ${plan.intake.duration.replaceAll('_', ' ')} | Diet: ${plan.intake.diet.replaceAll('_', ' ')}`,
    `Generated: ${plan.createdAt.slice(0, 10)} (${plan.source === 'gemini' ? 'Personalized with Gemini + locally validated' : 'Generated locally'})`,
    '',
    `## Safety & Wellness Notice`,
    plan.safety.medicalDisclaimer,
    plan.safety.allergenNotice,
    plan.safety.budgetNotice,
    '',
  ];
  for (const day of plan.days) {
    lines.push(`## ${day.day}`);
    for (const meal of day.meals) {
      lines.push(`- **${meal.slot.replaceAll('_', ' ')} (${meal.timingHint})**: ${meal.name} — ${meal.portion}`);
      lines.push(`  Note: ${meal.explanation}`);
      if (meal.swaps.length) lines.push(`  Swaps: ${meal.swaps.join(' / ')}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
