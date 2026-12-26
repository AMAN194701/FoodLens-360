import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Sparkles, X } from 'lucide-react';
import { PageHeading, Panel, StatusPill } from '../components/ui';
import { useAuth } from '../features/cloud/AuthProvider';
import { historyKey, parseHistory } from '../features/cloud/history';
import { workspaceKey } from '../features/cloud/policy';
import { productIdentity } from '../features/comparison/compare';
import { useComparison } from '../features/comparison/ComparisonProvider';
import type { ComparisonProduct } from '../features/comparison/store';
import { useLanguage } from '../features/i18n/LanguageProvider';
import { languages, languageFrom } from '../features/i18n/locale';
import { Select } from '../components/Select';
import { useConnectivity } from '../features/offline/connectivity';
import { useProfiles } from '../features/profiles/ProfileProvider';
import { useCoachHandoff } from '../features/coach/handoff';
import { ProductThumb } from '../components/ProductThumb';
import { MealPlannerView } from '../features/coach/MealPlannerView';
import { PlannerQuestionnaire } from '../features/coach/PlannerQuestionnaire';
import { generatePersonalizedPlan } from '../features/coach/planner-client';
import {
  plannerStorageKey,
  readPlannerWorkspace,
  savePlannerWorkspace,
} from '../features/coach/planner-store';
import type { PlannerWorkspace } from '../features/coach/planner-store';
import { defaultIntake, dietFromProfileGoals, goalFromProfileGoals } from '../../shared/planner';
import type { PlannedMeal, PlannerIntake, ReviewReason } from '../../shared/planner';
import { deduplicatePackagedPool, isPackagedFoodSafe, replaceMealInPlan } from '../../shared/planner-engine';

export function Coach() {
  const { t: uiText, language, select } = useLanguage();
  const { owner } = useAuth();
  const online = useConnectivity();
  const { activeProfile } = useProfiles();
  const { attachment, attach } = useCoachHandoff();
  const { products: comparisonProducts } = useComparison();

  const [savedScans] = useState(() => {
    try { return parseHistory(localStorage.getItem(workspaceKey(historyKey, owner))); } catch { return []; }
  });

  const packagedPool = useMemo(() => {
    const raw: ComparisonProduct[] = [];
    if (attachment.product) raw.push(attachment.product);
    raw.push(...comparisonProducts, ...savedScans.map((entry) => entry.product));
    return deduplicatePackagedPool(raw);
  }, [attachment.product, comparisonProducts, savedScans]);

  const [workspace, setWorkspace] = useState<PlannerWorkspace>(() => {
    try { return readPlannerWorkspace(localStorage.getItem(plannerStorageKey(owner))); }
    catch { return { version: 1, savedPlans: [] }; }
  });

  const [intake, setIntake] = useState<PlannerIntake>(() => {
    const initial = workspace.intake ?? defaultIntake(activeProfile);
    if (attachment.product && !initial.selectedScanIds.includes(attachment.product.id)) {
      return { ...initial, selectedScanIds: [attachment.product.id, ...initial.selectedScanIds] };
    }
    return initial;
  });

  const [mode, setMode] = useState<'questionnaire' | 'planner'>(() =>
    workspace.activePlan && !attachment.product ? 'planner' : 'questionnaire');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const running = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => running.current?.abort(), []);

  useEffect(() => {
    try {
      const next = readPlannerWorkspace(localStorage.getItem(plannerStorageKey(owner)));
      setWorkspace(next);
      setIntake(next.intake ?? defaultIntake(activeProfile));
      setMode(next.activePlan ? 'planner' : 'questionnaire');
    } catch {
      setWorkspace({ version: 1, savedPlans: [] });
      setIntake(defaultIntake(activeProfile));
      setMode('questionnaire');
    }
  }, [owner]);

  useEffect(() => {
    if (!attachment.product) return;
    setIntake((prev) => prev.selectedScanIds.includes(attachment.product!.id)
      ? prev
      : { ...prev, selectedScanIds: [attachment.product!.id, ...prev.selectedScanIds] });
  }, [attachment.product]);

  function persist(next: PlannerWorkspace) {
    setWorkspace(next);
    const savedOk = savePlannerWorkspace(owner, next);
    if (!savedOk) setNotice('Browser storage is full or unavailable. Changes apply to this open session only.');
  }

  function syncFromProfile() {
    if (!activeProfile) return;
    const synced: PlannerIntake = {
      ...intake,
      profileId: activeProfile.id,
      goal: goalFromProfileGoals(activeProfile.goals),
      diet: dietFromProfileGoals(activeProfile.goals),
      allergies: [...activeProfile.allergies],
      customRestrictions: activeProfile.custom,
    };
    setIntake(synced);
    persist({ ...workspace, intake: synced });
    setNotice(`Synced goals and allergies from ${activeProfile.name}.`);
  }

  async function runGenerate(reasons?: ReviewReason[]) {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    setNotice('');
    try {
      const result = await generatePersonalizedPlan(intake, packagedPool, {
        consent,
        online,
        reasons,
        signal: controller.signal,
        paused: cooldown > Date.now(),
      });
      if (controller.signal.aborted) return;
      if (result.retryAfter) setCooldown(Date.now() + result.retryAfter * 1000);
      if (result.notice) setNotice(result.notice);
      else setNotice(result.ai ? 'Meal plan personalized with Gemini and validated locally.' : 'Meal plan ready.');
      const nextWorkspace: PlannerWorkspace = { ...workspace, intake, activePlan: result.plan };
      persist(nextWorkspace);
      setMode('planner');
    } catch {
      if (!controller.signal.aborted) setNotice('Could not finish generating the meal plan. Try again.');
    } finally {
      if (running.current === controller) {
        running.current = undefined;
        setBusy(false);
      }
    }
  }

  function saveCurrentPlan() {
    if (!workspace.activePlan) return;
    const current = workspace.activePlan;
    const updatedList = [current, ...workspace.savedPlans.filter((item) => item.id !== current.id)].slice(0, 4);
    persist({ ...workspace, intake, savedPlans: updatedList });
    setNotice('Meal plan saved in this browser workspace.');
  }

  function replaceMeal(dayIndex: number, mealIndex: number, replacement: PlannedMeal) {
    if (!workspace.activePlan) return;
    const updatedPlan = replaceMealInPlan(workspace.activePlan, dayIndex, mealIndex, replacement);
    const updatedSaved = workspace.savedPlans.map((p) => (p.id === updatedPlan.id ? updatedPlan : p));
    persist({ ...workspace, activePlan: updatedPlan, savedPlans: updatedSaved });
    setNotice(`Updated meal to ${replacement.name}.`);
  }

  const attachedSafety = attachment.product ? isPackagedFoodSafe(attachment.product, intake) : undefined;
  const attachedInfo = attachment.product ? productIdentity(attachment.product.result) : undefined;

  return (
    <>
      <PageHeading
        icon={Sparkles}
        label="AI Nutrition Coach"
        title={uiText('A meal plan made for you')}
        actions={
          <div className="flex flex-wrap gap-2 no-print">
            <Select aria-label={uiText('Language')} value={language} onChange={(event) => select(languageFrom(event.target.value))}>
              {Object.entries(languages).map(([key,name]) => <option key={key} value={key} lang={key}>{name}</option>)}
            </Select>
            {mode === 'planner' && (
              <button type="button" className="button secondary" onClick={() => { setNotice(''); setMode('questionnaire'); }}>
                <Plus size={16} aria-hidden="true" /> {uiText('New meal plan')}
              </button>
            )}
          </div>
        }
      >
        {uiText('Based on your goals, food and budget.')}
      </PageHeading>

      {attachment.product && attachedInfo && (
        <Panel className="comparison-panel mb-4 no-print">
          <section aria-label={uiText('Attached FoodLens product')}>
          <div className="coach-attached-card">
            <ProductThumb product={attachment.product} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong>{attachedInfo.name}</strong>
                {attachedSafety && (
                  <StatusPill tone={attachedSafety.safe ? 'good' : 'danger'}>
                    {attachedSafety.safe ? uiText('Compatible with your diet/allergies') : `${uiText('Excluded')}: ${uiText(attachedSafety.warning ?? '')}`}
                  </StatusPill>
                )}
              </div>
              <p className="muted text-sm">
                {uiText('Attached from FoodLens scan.')} {attachedSafety?.safe ? uiText('Included in your available packaged foods for snack suggestions.') : uiText('Not included automatically due to your dietary or allergy settings.')}
              </p>
            </div>
            <button
              type="button"
              className="button secondary"
              aria-label="Detach product from planner"
              onClick={() => attach({})}
            >
              <X size={16} aria-hidden="true" /> {uiText('Detach')}
            </button>
          </div>
          </section>
        </Panel>
      )}

      {mode === 'questionnaire' || !workspace.activePlan ? (
        <PlannerQuestionnaire
          intake={intake}
          onChange={(next) => {
            setNotice('');
            setIntake(next);
            persist({ ...workspace, intake: next });
          }}
          activeProfile={activeProfile}
          onSyncProfile={activeProfile ? syncFromProfile : undefined}
          packagedPool={packagedPool}
          consent={consent}
          onConsentChange={setConsent}
          online={online}
          busy={busy}
          onGenerate={() => void runGenerate()}
          onCancel={workspace.activePlan ? () => { setNotice(''); setMode('planner'); } : undefined}
          hasSavedPlan={!!workspace.activePlan}
        />
      ) : (
        <MealPlannerView
          plan={workspace.activePlan}
          savedPlans={workspace.savedPlans}
          packagedPool={packagedPool}
          busy={busy}
          statusNotice={notice}
          onSave={saveCurrentPlan}
          onSelectSaved={(id) => {
            const found = workspace.savedPlans.find((item) => item.id === id);
            if (!found) return;
            persist({ ...workspace, intake: found.intake, activePlan: found });
            setIntake(found.intake);
          }}
          onDeleteSaved={(id) => {
            const nextSaved = workspace.savedPlans.filter((item) => item.id !== id);
            persist({ ...workspace, savedPlans: nextSaved });
          }}
          onEditPreferences={() => { setNotice(''); setMode('questionnaire'); }}
          onRegenerate={() => void runGenerate()}
          onReplaceMeal={replaceMeal}
          onAdjustReview={(reasons) => {
            if (reasons.includes('preferences_changed') && reasons.length === 1) {
              setMode('questionnaire');
              return;
            }
            void runGenerate(reasons);
          }}
        />
      )}

      {mode === 'questionnaire' && notice && (
        <p className="muted text-sm mt-3" role="status"><Sparkles size={14} className="inline mr-1" aria-hidden="true" />{uiText(notice)}</p>
      )}
    </>
  );
}
