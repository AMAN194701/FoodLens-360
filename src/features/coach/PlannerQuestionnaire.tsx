import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Package,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { NumericField } from '../../components/NumericField';
import { Select } from '../../components/Select';
import { Panel, StatusPill } from '../../components/ui';
import { useLanguage } from '../i18n/LanguageProvider';
import { allergyLabels } from '../profiles/profiles';
import type { Allergy, NutritionProfile } from '../profiles/profiles';
import type { ComparisonProduct } from '../comparison/store';
import { productIdentity } from '../comparison/compare';
import {
  activityLabels,
  activityLevels,
  cookingFacilities,
  cookingLabels,
  dietLabels,
  dietPreferences,
  durationLabels,
  foodAvailabilityLabels,
  foodCategories,
  healthConsiderations,
  healthLabels,
  lifestyleLabels,
  lifestyles,
  livingArrangements,
  livingLabels,
  mealTimingLabels,
  mealTimings,
  plannerDurations,
  plannerGoalLabels,
  plannerGoals,
} from '../../../shared/planner';
import type { PlannerIntake } from '../../../shared/planner';
import { isAvailableFoodSafe, isPackagedFoodSafe, isTextSafeForIntake } from '../../../shared/planner-engine';

const stepTitles = [
  'Your Goal',
  'Your Lifestyle',
  'Available Foods',
] as const;

const foodGroupLabels: Record<string, string> = {
  grains: 'Grains',
  pulses: 'Pulses & beans',
  dairy: 'Dairy',
  produce: 'Fruits & vegetables',
  nuts_seeds: 'Nuts & seeds',
  animal_protein: 'Eggs, meat & fish',
};

export function PlannerQuestionnaire({
  intake,
  onChange,
  activeProfile,
  onSyncProfile,
  packagedPool,
  consent,
  onConsentChange,
  online,
  busy,
  onGenerate,
  onCancel,
  hasSavedPlan,
}: {
  intake: PlannerIntake;
  onChange: (next: PlannerIntake) => void;
  activeProfile?: NutritionProfile;
  onSyncProfile?: () => void;
  packagedPool: ComparisonProduct[];
  consent: boolean;
  onConsentChange: (value: boolean) => void;
  online: boolean;
  busy: boolean;
  onGenerate: () => void;
  onCancel?: () => void;
  hasSavedPlan: boolean;
}) {
  const { t: uiText } = useLanguage();
  const [step, setStep] = useState(0);
  const [foodQuery, setFoodQuery] = useState('');
  const [customInput, setCustomInput] = useState('');
  const [inputHint, setInputHint] = useState('');

  const patch = (fields: Partial<PlannerIntake>) => onChange({ ...intake, ...fields });
  const minorWeightSelected = intake.age !== undefined && intake.age < 18 && (intake.goal === 'weight_loss' || intake.goal === 'weight_gain');
  const ageUnknownWeightSelected = intake.age === undefined && (intake.goal === 'weight_loss' || intake.goal === 'weight_gain');
  const clinicalSelected = intake.health.some((h) => h !== 'none');

  const filteredCategories = useMemo(() => {
    const q = foodQuery.trim().toLowerCase();
    return Object.entries(foodCategories).map(([group, keys]) => ({
      group,
      items: keys.filter((key) => {
        const label = uiText(foodAvailabilityLabels[key] ?? key);
        const raw = foodAvailabilityLabels[key] ?? key;
        return !q || raw.toLowerCase().includes(q) || label.toLowerCase().includes(q);
      }),
    })).filter(({ items }) => items.length > 0);
  }, [foodQuery, uiText]);

  const filteredScans = useMemo(() => {
    const q = foodQuery.trim().toLowerCase();
    return packagedPool.filter((item) => {
      const id = productIdentity(item.result);
      return !q || `${id.name} ${id.brand ?? ''}`.toLowerCase().includes(q);
    });
  }, [foodQuery, packagedPool]);

  const toggleFood = (key: string) => {
    const next = intake.availableFoods.includes(key)
      ? intake.availableFoods.filter((item) => item !== key)
      : [...intake.availableFoods, key];
    patch({ availableFoods: next });
  };

  const toggleAllergy = (allergy: Allergy) => {
    const next = intake.allergies.includes(allergy)
      ? intake.allergies.filter((item) => item !== allergy)
      : [...intake.allergies, allergy];
    patch({ allergies: next });
  };

  const toggleHealth = (value: typeof healthConsiderations[number]) => {
    if (value === 'none') {
      patch({ health: ['none'] });
      return;
    }
    const base = intake.health.filter((h) => h !== 'none');
    const next = base.includes(value) ? base.filter((h) => h !== value) : [...base, value];
    patch({ health: next.length ? next : ['none'] });
  };

  const addCustomFood = () => {
    const clean = customInput.trim().slice(0, 60);
    if (!clean) return;
    if (!intake.customFoods.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      patch({ customFoods: [...intake.customFoods, clean] });
    }
    setCustomInput('');
  };

  const safeFoodCount = intake.availableFoods.filter((key) => isAvailableFoodSafe(key, intake)).length
    + intake.customFoods.filter((f) => isTextSafeForIntake(f, intake).safe).length;

  return (
    <Panel className="comparison-panel planner-wizard" aria-label={uiText('Personalized nutrition questionnaire')}>
      <div className="section-header-row">
        <div>
          <p className="planner-step-kicker">{uiText('Step')} {step + 1} {uiText('of')} {stepTitles.length}</p>
          <h2>{uiText(stepTitles[step]!)}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeProfile && (
            <StatusPill tone="good">
              <UserRound size={13} aria-hidden="true" /> {activeProfile.name}
            </StatusPill>
          )}
          {hasSavedPlan && onCancel && (
            <button type="button" className="button secondary" onClick={onCancel}>{uiText('View saved planner')}</button>
          )}
        </div>
      </div>

      <nav className="planner-progress" aria-label={uiText('Questionnaire steps')}>
        {stepTitles.map((title, index) => (
          <button
            key={title}
            type="button"
            className="planner-progress-pill"
            aria-current={index === step ? 'step' : undefined}
            data-active={index === step ? 'true' : undefined}
            data-done={index < step ? 'true' : undefined}
            onClick={() => setStep(index)}
          >
            <span>{index + 1}</span>
            <small>{uiText(title)}</small>
          </button>
        ))}
      </nav>

      {activeProfile && onSyncProfile && (
        <div className="planner-profile-bar">
          <p className="muted text-sm">
            {uiText('Pre-filled from profile')} <strong>{activeProfile.name}</strong> ({activeProfile.allergies.length} {uiText('allergies tracked')}).
          </p>
          <button type="button" className="text-link text-sm" onClick={onSyncProfile}>{uiText('Reset from profile')}</button>
        </div>
      )}

      {inputHint && <p className="muted text-sm" role="status">{uiText(inputHint)}</p>}

      {step === 0 && (
        <div className="planner-step-body">
          <fieldset>
            <legend className="planner-legend">{uiText('Primary goal')}</legend>
            <div className="planner-choice-grid mt-2">
              {plannerGoals.map((goal) => (
                <button
                  key={goal}
                  type="button"
                  className="planner-choice-card"
                  aria-pressed={intake.goal === goal}
                  onClick={() => patch({ goal })}
                >
                  <strong>{uiText(plannerGoalLabels[goal].label)}</strong>
                  <span>{uiText(plannerGoalLabels[goal].summary)}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {minorWeightSelected && (
            <div className="summary-safety" role="status">
              <ShieldAlert size={18} aria-hidden="true" />
              <div>
                <strong>{uiText('Under-18 nutrition safeguard')}</strong>
                <p>{uiText('FoodLens does not prescribe weight-loss or weight-gain plans for minors. Your plan will focus on balanced nutrition instead.')}</p>
              </div>
            </div>
          )}

          {ageUnknownWeightSelected && (
            <div className="summary-safety" role="status">
              <ShieldAlert size={18} aria-hidden="true" />
              <div>
                <strong>{uiText('Age needed for weight goals')}</strong>
                <p>{uiText('Enter your age to use weight-loss or weight-gain goals. Until then, FoodLens keeps the plan focused on balanced nutrition so the under-18 safeguard cannot be bypassed by leaving age blank.')}</p>
              </div>
            </div>
          )}

          <div className="form-fields">
            <label className="field-label">
              {uiText('Age (years, optional)')}
              <NumericField
                integer
                min={5}
                max={110}
                placeholder="e.g. 24"
                value={intake.age}
                onInvalid={setInputHint}
                onValueChange={(age) => patch({ age })}
              />
            </label>
            <label className="field-label">
              {uiText('Height (cm, optional)')}
              <NumericField
                allowDecimal
                min={70}
                max={240}
                placeholder="e.g. 170"
                value={intake.heightCm}
                onInvalid={setInputHint}
                onValueChange={(heightCm) => patch({ heightCm })}
              />
            </label>
            <label className="field-label">
              {uiText('Weight (kg, optional)')}
              <NumericField
                allowDecimal
                min={15}
                max={250}
                placeholder="e.g. 64.5"
                value={intake.weightKg}
                onInvalid={setInputHint}
                onValueChange={(weightKg) => patch({ weightKg })}
              />
            </label>
          </div>

          <fieldset>
            <legend className="planner-legend">{uiText('Preferred planner duration')}</legend>
            <p className="muted text-sm">{uiText('Creates a repeatable 7-day weekly plan with rotation guidance for multi-week durations.')}</p>
            <div className="planner-pill-row mt-2">
              {plannerDurations.map((duration) => (
                <button
                  key={duration}
                  type="button"
                  className="button secondary"
                  aria-pressed={intake.duration === duration}
                  onClick={() => patch({ duration })}
                >
                  {uiText(durationLabels[duration].label)}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      )}

      {step === 1 && (
        <div className="planner-step-body">
          <fieldset>
            <legend className="planner-legend">{uiText('Dietary preference')}</legend>
            <div className="planner-pill-row mt-2">
              {dietPreferences.map((diet) => (
                <button
                  key={diet}
                  type="button"
                  className="button secondary"
                  aria-pressed={intake.diet === diet}
                  onClick={() => patch({ diet })}
                >
                  {uiText(dietLabels[diet])}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="planner-legend">{uiText('Cooking access & mess/canteen')}</legend>
            <div className="planner-pill-row mt-2">
              {cookingFacilities.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="button secondary"
                  aria-pressed={intake.cooking === item}
                  onClick={() => patch({ cooking: item })}
                >
                  {uiText(cookingLabels[item])}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="form-fields">
            <label className="field-label">
              {uiText('Daily food budget (INR, optional)')}
              <NumericField
                allowDecimal
                min={30}
                max={50000}
                placeholder="e.g. 150"
                value={intake.dailyBudgetInr}
                onInvalid={setInputHint}
                onValueChange={(dailyBudgetInr) => patch({ dailyBudgetInr })}
              />
              <span className="muted text-xs font-normal">{uiText('Used only as an affordability tier estimate, not live market prices.')}</span>
            </label>
          </div>

          <fieldset>
            <legend className="planner-legend">{uiText('Food allergies & exclusions')}</legend>
            <p className="muted text-sm">{uiText('Excluded strictly from meal and swap suggestions. Always confirm ingredients on packages and shared kitchens.')}</p>
            <div className="profile-options allergy-options mt-2">
              {(Object.keys(allergyLabels) as Allergy[]).map((allergy) => (
                <label key={allergy}>
                  <input type="checkbox" checked={intake.allergies.includes(allergy)} onChange={() => toggleAllergy(allergy)} />
                  {uiText(allergyLabels[allergy])}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="planner-legend">{uiText('Health considerations (optional)')}</legend>
            <p className="muted text-sm">{uiText('Used locally to show medical review reminders. Never transmitted to Gemini.')}</p>
            <div className="profile-options mt-2">
              {healthConsiderations.map((item) => (
                <label key={item}>
                  <input type="checkbox" checked={intake.health.includes(item)} onChange={() => toggleHealth(item)} />
                  {uiText(healthLabels[item])}
                </label>
              ))}
            </div>
          </fieldset>

          {clinicalSelected && (
            <div className="summary-safety" role="status">
              <ShieldAlert size={18} aria-hidden="true" />
              <div>
                <strong>{uiText('Professional dietetic review recommended')}</strong>
                <p>{uiText('For pregnancy, breastfeeding, diabetes, kidney care, or eating disorder recovery, this tool gives general wellness ideas only. Review changes with your doctor or dietitian.')}</p>
              </div>
            </div>
          )}

          <details className="comparison-original">
            <summary>{uiText('Advanced options')}</summary>
            <div className="form-fields mt-3">
              <label className="field-label">
                {uiText('Activity level')}
                <Select value={intake.activity} onChange={(e) => patch({ activity: e.target.value as PlannerIntake['activity'] })}>
                  {activityLevels.map((lvl) => (
                    <option key={lvl} value={lvl}>{uiText(activityLabels[lvl])}</option>
                  ))}
                </Select>
              </label>
              <label className="field-label">
                {uiText('Lifestyle')}
                <Select value={intake.lifestyle} onChange={(e) => patch({ lifestyle: e.target.value as PlannerIntake['lifestyle'] })}>
                  {lifestyles.map((item) => <option key={item} value={item}>{uiText(lifestyleLabels[item])}</option>)}
                </Select>
              </label>
              <label className="field-label">
                {uiText('Living arrangement')}
                <Select value={intake.living} onChange={(e) => patch({ living: e.target.value as PlannerIntake['living'] })}>
                  {livingArrangements.map((item) => <option key={item} value={item}>{uiText(livingLabels[item])}</option>)}
                </Select>
              </label>
              <label className="field-label">
                {uiText('Preferred meals per day')}
                <Select
                  value={String(intake.mealsPerDay)}
                  onChange={(e) => patch({ mealsPerDay: Number(e.target.value) as 3 | 4 | 5 | 6 })}
                >
                  <option value="3">{uiText('3 meals (Breakfast, Lunch, Dinner)')}</option>
                  <option value="4">{uiText('4 meals (Includes evening snack)')}</option>
                  <option value="5">{uiText('5 meals (Mid-morning + evening snacks)')}</option>
                  <option value="6">{uiText('6 meals (Smaller frequent eating)')}</option>
                </Select>
              </label>
              <label className="field-label">
                {uiText('Typical daily schedule')}
                <Select value={intake.timing} onChange={(e) => patch({ timing: e.target.value as PlannerIntake['timing'] })}>
                  {mealTimings.map((item) => <option key={item} value={item}>{uiText(mealTimingLabels[item])}</option>)}
                </Select>
              </label>
              <label className="field-label">
                {uiText('Foods you like (optional)')}
                <input
                  className="field"
                  maxLength={250}
                  placeholder={uiText('e.g. poha, rajma, curd, paneer')}
                  value={intake.likes}
                  onChange={(e) => patch({ likes: e.target.value })}
                />
              </label>
              <label className="field-label">
                {uiText('Foods to avoid / dislikes (optional)')}
                <input
                  className="field"
                  maxLength={250}
                  placeholder={uiText('e.g. soya, brinjal, bitter gourd')}
                  value={intake.dislikes}
                  onChange={(e) => patch({ dislikes: e.target.value })}
                />
              </label>
              <label className="field-label">
                {uiText('Other dietary restrictions (optional)')}
                <input
                  className="field"
                  maxLength={300}
                  placeholder={uiText('e.g. no fried foods, low spice')}
                  value={intake.customRestrictions}
                  onChange={(e) => patch({ customRestrictions: e.target.value })}
                />
              </label>
            </div>
          </details>
        </div>
      )}

      {step === 2 && (
        <div className="planner-step-body">
          <div className="planner-food-toolbar">
            <label className="field-label ingredient-search">
              {uiText('Search common foods')}
              <span>
                <Search size={16} aria-hidden="true" />
                <input
                  className="field"
                  type="search"
                  placeholder={uiText('Search grains, dal, paneer, fruits…')}
                  value={foodQuery}
                  onChange={(e) => setFoodQuery(e.target.value)}
                />
              </span>
            </label>
            <div className="planner-custom-add">
              <label className="field-label">
                {uiText('Add custom food available at home')}
                <input
                  className="field"
                  maxLength={60}
                  placeholder={uiText('e.g. Besan chilla, buttermilk, sattu')}
                  value={customInput}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomFood(); } }}
                  onChange={(e) => setCustomInput(e.target.value)}
                />
              </label>
              <button type="button" className="button secondary" onClick={addCustomFood}><Plus size={16} aria-hidden="true" /> {uiText('Add')}</button>
            </div>
          </div>

          {intake.customFoods.length > 0 && (
            <div className="planner-pill-row" aria-label={uiText('Custom available foods')}>
              {intake.customFoods.map((food) => {
                const check = isTextSafeForIntake(food, intake);
                return (
                  <button
                    key={food}
                    type="button"
                    className="coach-chip"
                    data-unsafe={!check.safe ? 'true' : undefined}
                    onClick={() => patch({ customFoods: intake.customFoods.filter((f) => f !== food) })}
                  >
                    {food} {!check.safe && `(${uiText('Excluded')})`} <X size={13} className="inline ml-1" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}

          {filteredCategories.map(({ group, items }) => (
            <fieldset key={group}>
              <legend className="planner-legend">{uiText(foodGroupLabels[group] ?? group)}</legend>
              <div className="planner-pill-row mt-2">
                {items.map((key) => {
                  const allowed = isAvailableFoodSafe(key, intake);
                  const selected = allowed && intake.availableFoods.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      className="coach-chip"
                      disabled={!allowed}
                      aria-pressed={selected}
                      onClick={() => toggleFood(key)}
                    >
                      {selected && <Check size={14} className="inline mr-1" aria-hidden="true" />}
                      {uiText(foodAvailabilityLabels[key] ?? key)}
                      {!allowed && ` (${uiText('Excluded')})`}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}

          {filteredScans.length > 0 && (
            <fieldset>
              <legend className="planner-legend">{uiText('Available packaged foods from saved FoodLens scans')}</legend>
              <p className="muted text-sm">{uiText('Products matching active allergies or dietary exclusions are flagged and blocked automatically.')}</p>
              <div className="planner-scan-grid mt-2">
                {filteredScans.map((product) => {
                  const id = productIdentity(product.result);
                  const check = isPackagedFoodSafe(product, intake);
                  const checked = intake.selectedScanIds.includes(product.id);
                  return (
                    <label key={product.id} className="planner-scan-option" data-disabled={!check.safe ? 'true' : undefined}>
                      <input
                        type="checkbox"
                        disabled={!check.safe}
                        checked={checked && check.safe}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...intake.selectedScanIds, product.id]
                            : intake.selectedScanIds.filter((x) => x !== product.id);
                          patch({ selectedScanIds: next });
                        }}
                      />
                      <Package size={16} aria-hidden="true" className="flex-none" />
                      <div className="min-w-0 flex-1">
                        <strong className="block truncate">{id.name}</strong>
                        <span className="muted text-xs block">{check.safe ? uiText(check.warning ?? 'Ingredients matched your diet filter; verify label before eating') : `${uiText('Excluded')}: ${uiText(check.warning ?? '')}`}</span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="planner-summary-strip" aria-label={uiText('Compact preference summary')}>
            <div className="metrics-grid">
              <div className="summary-metric"><span>{uiText('Goal')}</span><strong>{uiText(plannerGoalLabels[intake.goal].label)} · {uiText(durationLabels[intake.duration].label)}</strong></div>
              <div className="summary-metric"><span>{uiText('Diet & setup')}</span><strong>{uiText(dietLabels[intake.diet])} · {intake.mealsPerDay} {uiText('meals/day')}</strong></div>
              <div className="summary-metric"><span>{uiText('Safety & foods')}</span><strong>{intake.allergies.length} {uiText('allergies')} · {safeFoodCount} {uiText('foods')}</strong></div>
            </div>
            <div className="planner-privacy-box mt-3">
              <div className="flex items-start gap-3">
                <ShieldCheck size={18} aria-hidden="true" className="flex-none mt-1" />
                <div className="min-w-0 flex-1">
                  <strong className="text-sm">{uiText('Local planning by default · Privacy preserved')}</strong>
                  <label className="flex items-start gap-2 mt-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={consent}
                      disabled={!online}
                      onChange={(e) => onConsentChange(e.target.checked)}
                    />
                    <span className="text-sm">
                      {uiText('Use Google Gemini to vary my weekly plan. It receives meals per day and IDs and slots of choices filtered on this device. With unpaid service, submissions may be used to improve Google products and reviewed by people.')}
                      {!online && ` (${uiText('Offline — using local generator')})`}
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="planner-wizard-footer">
        <div>
          {step > 0 && (
            <button type="button" className="button secondary" onClick={() => setStep(step - 1)}>
              <ArrowLeft size={16} aria-hidden="true" /> {uiText('Back')}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {step < stepTitles.length - 1 ? (
            <button type="button" className="button primary" onClick={() => setStep(step + 1)}>
              {uiText('Continue')} <ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className="button primary" disabled={busy} onClick={onGenerate}>
              <Sparkles size={17} aria-hidden="true" /> {busy ? uiText('Generating meal plan…') : uiText('Generate My Meal Plan')}
            </button>
          )}
        </div>
      </div>
    </Panel>
  );
}
