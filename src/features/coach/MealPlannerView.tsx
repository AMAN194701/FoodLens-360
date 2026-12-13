import { useState } from 'react';
import {
  CalendarDays,
  Check,
  Coffee,
  Download,
  Moon,
  Printer,
  RefreshCw,
  Repeat,
  Save,
  Settings2,
  ShieldAlert,
  Sun,
  Sunrise,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { Panel, StatusPill } from '../../components/ui';
import { useLanguage } from '../i18n/LanguageProvider';
import {
  cookingLabels,
  dietLabels,
  durationLabels,
  mealSlotLabels,
  plannerGoalLabels,
  reviewReasonLabels,
  reviewReasons,
} from '../../../shared/planner';
import type { MealPlan, MealSlot, PlannedMeal, ReviewReason, WeekDay } from '../../../shared/planner';
import { replacementChoicesForSlot } from '../../../shared/planner-engine';
import { localizePlannedMeal, localizeSafetyCopy } from '../../../shared/planner-i18n';
import type { ComparisonProduct } from '../comparison/store';
import { generateMealPlanPdfBlob, plannerPdfFilename } from './planner-pdf';

function MealSlotIcon({ slot }: { slot: MealSlot }) {
  if (slot === 'breakfast') return <Sunrise size={17} aria-hidden="true" />;
  if (slot === 'mid_morning') return <Coffee size={17} aria-hidden="true" />;
  if (slot === 'lunch') return <Sun size={17} aria-hidden="true" />;
  if (slot === 'evening_snack') return <Coffee size={17} aria-hidden="true" />;
  if (slot === 'dinner') return <UtensilsCrossed size={17} aria-hidden="true" />;
  return <Moon size={17} aria-hidden="true" />;
}

export function MealPlannerView({
  plan,
  savedPlans,
  packagedPool,
  busy,
  statusNotice,
  onSave,
  onSelectSaved,
  onDeleteSaved,
  onEditPreferences,
  onRegenerate,
  onReplaceMeal,
  onAdjustReview,
}: {
  plan: MealPlan;
  savedPlans: MealPlan[];
  packagedPool: ComparisonProduct[];
  busy: boolean;
  statusNotice: string;
  onSave: () => void;
  onSelectSaved: (id: string) => void;
  onDeleteSaved: (id: string) => void;
  onEditPreferences: () => void;
  onRegenerate: () => void;
  onReplaceMeal: (dayIndex: number, mealIndex: number, replacement: PlannedMeal) => void;
  onAdjustReview: (reasons: ReviewReason[]) => void;
}) {
  const { t: uiText, language } = useLanguage();
  const [selectedDay, setSelectedDay] = useState<WeekDay>('Monday');
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [replacing, setReplacing] = useState<{ dayIndex: number; mealIndex: number }>();
  const [selectedReasons, setSelectedReasons] = useState<ReviewReason[]>([]);
  const [exportingPdf, setExportingPdf] = useState(false);

  const visibleDays = viewMode === 'week'
    ? plan.days.map((d, index) => ({ day: d, index }))
    : plan.days.map((d, index) => ({ day: d, index })).filter(({ day }) => day.day === selectedDay);

  const isSaved = savedPlans.some((entry) => entry.id === plan.id);
  const durationMeta = durationLabels[plan.intake.duration];
  const safetyCopy = localizeSafetyCopy(plan, language);

  function toggleReason(reason: ReviewReason) {
    setSelectedReasons((prev) => (prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason]));
  }

  async function downloadPdf() {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const blob = await generateMealPlanPdfBlob(plan, language, uiText);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = plannerPdfFilename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setExportingPdf(false);
    }
  }

  return (
    <div className="planner-output-stack">
      <Panel className="comparison-panel">
        <div className="section-header-row">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2>{uiText(plannerGoalLabels[plan.safety.effectiveGoal].label)}</h2>
              <StatusPill tone="good">{uiText(durationMeta.label)}</StatusPill>
              <StatusPill tone="neutral">{plan.source === 'gemini' ? uiText('Gemini varied · Validated locally') : uiText('Local ICMR–NIN plan')}</StatusPill>
            </div>
            <p className="muted text-sm mt-1">
              {uiText(dietLabels[plan.intake.diet])} · {plan.intake.mealsPerDay} {uiText('meals/day')} · {uiText(cookingLabels[plan.intake.cooking])}
            </p>
          </div>
          <div className="planner-action-group no-print">
            <button type="button" className="button primary" onClick={onSave}>
              {isSaved ? <Check size={16} aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
              {isSaved ? uiText('Saved locally') : uiText('Save Planner')}
            </button>
            <button type="button" className="button secondary" disabled={exportingPdf} onClick={() => void downloadPdf()}>
              <Download size={16} aria-hidden="true" /> {exportingPdf ? uiText('Creating PDF…') : uiText('Download PDF')}
            </button>
            <button type="button" className="button secondary" onClick={() => window.print()}>
              <Printer size={16} aria-hidden="true" /> {uiText('Print')}
            </button>
            <button type="button" className="button secondary" onClick={onEditPreferences}>
              <Settings2 size={16} aria-hidden="true" /> {uiText('Edit Preferences')}
            </button>
            <button type="button" className="button secondary" disabled={busy} onClick={onRegenerate}>
              <RefreshCw size={16} aria-hidden="true" /> {uiText('Regenerate Planner')}
            </button>
          </div>
        </div>

        {statusNotice && <p className="muted text-sm mt-2" role="status">{uiText(statusNotice)}</p>}

        {plan.reviewSummary && plan.reviewSummary.length > 0 && (
          <div className="comparison-insight-box mt-3">
            <strong>{uiText('Plan adjustments applied')}</strong>
            <ul className="insight-reasons mt-1">{plan.reviewSummary.map((line) => <li key={line}>{uiText(line)}</li>)}</ul>
          </div>
        )}

        <div className="summary-safety mt-4" role="note" aria-label={uiText('Health, safety, and scope notices')}>
          <ShieldAlert size={19} aria-hidden="true" />
          <div>
            <h4>{uiText('Important nutrition & safety notes')}</h4>
            <p>{safetyCopy.medicalDisclaimer}</p>
            <p>{safetyCopy.allergenNotice}</p>
            <p>{safetyCopy.budgetNotice}</p>
            {plan.safety.unconfirmedPackagedWarnings.length > 0 && (
              <ul>{plan.safety.unconfirmedPackagedWarnings.map((warn) => <li key={warn}>{warn}</li>)}</ul>
            )}
          </div>
        </div>

        {durationMeta.weeks > 1 && (
          <div className="planner-multiweek mt-3">
            <CalendarDays size={18} aria-hidden="true" className="flex-none" />
            <p className="text-sm"><strong>{uiText(durationMeta.label)} · {uiText('Weekly roadmap')}:</strong> {uiText(durationMeta.reviewNote)}</p>
          </div>
        )}

        <details className="comparison-original mt-3">
          <summary>{uiText('Reviewed nutrition references')}</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {plan.references.map((ref) => (
              <li key={ref.url}><a className="text-link" href={ref.url} target="_blank" rel="noreferrer">{uiText(ref.title)}</a></li>
            ))}
          </ul>
        </details>
      </Panel>

      <Panel className="comparison-panel">
        <div className="section-header-row no-print">
          <div className="planner-day-tabs" role="tablist" aria-label={uiText('Weekly calendar navigation')}>
            {plan.days.map(({ day }) => (
              <button
                key={day}
                type="button"
                role="tab"
                className="planner-day-tab"
                aria-selected={viewMode === 'day' && selectedDay === day}
                onClick={() => { setSelectedDay(day); setViewMode('day'); setReplacing(undefined); }}
              >
                {uiText(day)}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="button secondary"
            aria-pressed={viewMode === 'week'}
            onClick={() => setViewMode((m) => (m === 'day' ? 'week' : 'day'))}
          >
            {viewMode === 'week' ? uiText('Single day view') : uiText('View full 7 days')}
          </button>
        </div>

        <div className="planner-days-list mt-4">
          {visibleDays.map(({ day, index: dayIndex }) => (
            <section key={day.day} className="planner-day-section" aria-label={uiText(day.day)}>
              <h3 className="planner-day-heading">{uiText(day.day)}</h3>
              <div className="planner-meal-grid mt-2">
                {day.meals.map((rawMeal, mealIndex) => {
                  const meal = localizePlannedMeal(rawMeal, language);
                  const isReplacing = replacing?.dayIndex === dayIndex && replacing?.mealIndex === mealIndex;
                  const replacements = isReplacing
                    ? replacementChoicesForSlot(plan.intake, rawMeal.slot, rawMeal.mealId, packagedPool)
                    : [];
                  return (
                    <article key={`${day.day}-${rawMeal.slot}-${mealIndex}`} className="planner-meal-card">
                      <div className="planner-meal-head">
                        <span className="planner-meal-slot">
                          <MealSlotIcon slot={rawMeal.slot} />
                          <span>{uiText(mealSlotLabels[rawMeal.slot])}</span>
                          <small className="muted">· {meal.timingHint}</small>
                        </span>
                      </div>

                      <h4 className="planner-meal-title">{meal.name}</h4>
                      <p className="text-sm mt-1"><strong>{uiText('Portion')}:</strong> {meal.portion}</p>

                      {meal.safetyNote && (
                        <p className="planner-meal-warning text-xs mt-1">{meal.safetyNote}</p>
                      )}

                      <details className="comparison-original mt-3">
                        <summary>{uiText('Details, swaps & nutrition estimate')}</summary>
                        <div className="mt-2 space-y-2 text-sm">
                          <p className="muted">{meal.explanation}</p>
                          <p className="text-xs">
                            <span className="muted">{uiText('Estimated affordability')}: </span>
                            <strong>{meal.costTier === 'low' ? uiText('Low-cost staple estimate') : meal.costTier === 'moderate' ? uiText('Moderate cost estimate') : uiText('Higher cost estimate')}</strong>
                          </p>
                          {meal.swaps.length > 0 && (
                            <p className="text-xs"><strong>{uiText('Affordable swaps')}:</strong> {meal.swaps.join(' · ')}</p>
                          )}
                          {meal.optionalNutrition && (
                            <div className="text-xs space-y-1 pt-1 border-t border-[var(--line)]">
                              <p>{uiText('Energy')}: <strong>{meal.optionalNutrition.energyKcal}</strong> · {uiText('Protein')}: <strong>{meal.optionalNutrition.proteinG}</strong></p>
                              <p>{uiText('Carbohydrates')}: <strong>{meal.optionalNutrition.carbsG}</strong> · {uiText('Fibre')}: <strong>{meal.optionalNutrition.fibreG}</strong></p>
                              <p className="muted">{meal.optionalNutrition.basisNote}</p>
                            </div>
                          )}
                        </div>
                      </details>

                      <div className="mt-3 no-print">
                        <button
                          type="button"
                          className="button secondary"
                          aria-expanded={isReplacing}
                          onClick={() => setReplacing(isReplacing ? undefined : { dayIndex, mealIndex })}
                        >
                          <Repeat size={15} aria-hidden="true" /> {isReplacing ? uiText('Cancel swap') : uiText('Replace Meal')}
                        </button>
                      </div>

                      {isReplacing && (
                        <div className="planner-swap-drawer mt-2" aria-label={uiText('Swap options')}>
                          <p className="text-xs font-semibold mb-2">{uiText('Choose a verified replacement:')}</p>
                          {replacements.length > 0 ? (
                            <ul className="space-y-2">
                              {replacements.slice(0, 5).map((altRaw) => {
                                const alt = localizePlannedMeal(altRaw, language);
                                return (
                                  <li key={altRaw.mealId} className="planner-swap-item">
                                    <div className="min-w-0 flex-1">
                                      <strong className="text-sm block">{alt.name}</strong>
                                      <span className="muted text-xs">{alt.portion}</span>
                                    </div>
                                    <button
                                      type="button"
                                      className="button primary"
                                      onClick={() => {
                                        onReplaceMeal(dayIndex, mealIndex, altRaw);
                                        setReplacing(undefined);
                                      }}
                                    >
                                      {uiText('Use meal')}
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          ) : (
                            <p className="muted text-xs">{uiText('No other preset meals fit every selected restriction for this slot.')}</p>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </Panel>

      <Panel className="comparison-panel no-print">
        <h2>{uiText('Review practicality & adjust')}</h2>
        <p className="muted text-sm mt-1">
          {uiText('Tell the planner what feels unrealistic and adjust while keeping your allergies and safety limits protected.')}
        </p>
        <div className="profile-options mt-3">
          {reviewReasons.map((reason) => (
            <label key={reason}>
              <input type="checkbox" checked={selectedReasons.includes(reason)} onChange={() => toggleReason(reason)} />
              {uiText(reviewReasonLabels[reason])}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          <button
            type="button"
            className="button primary"
            disabled={busy || selectedReasons.length === 0}
            onClick={() => {
              onAdjustReview(selectedReasons);
              setSelectedReasons([]);
            }}
          >
            {uiText('Adjust Planner')}
          </button>
        </div>
      </Panel>

      {savedPlans.length > 0 && (
        <Panel className="comparison-panel no-print">
          <h2>{uiText('Saved meal plans on this device')}</h2>
          <p className="muted text-sm mt-1">{uiText('Stored locally in this workspace only — never automatically uploaded to the cloud.')}</p>
          <ul className="row-list mt-2">
            {savedPlans.map((entry) => (
              <li key={entry.id}>
                <div>
                  <strong>{uiText(plannerGoalLabels[entry.safety.effectiveGoal].label)}</strong>
                  <p className="muted text-sm">{uiText(durationLabels[entry.intake.duration].label)} · {uiText(dietLabels[entry.intake.diet])} · {entry.createdAt.slice(0, 10)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {entry.id !== plan.id && (
                    <button type="button" className="button secondary" onClick={() => onSelectSaved(entry.id)}>{uiText('Open')}</button>
                  )}
                  <button type="button" className="button secondary" aria-label={`${uiText('Delete')} ${entry.id}`} onClick={() => onDeleteSaved(entry.id)}>
                    <Trash2 size={15} aria-hidden="true" /> {uiText('Delete')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
