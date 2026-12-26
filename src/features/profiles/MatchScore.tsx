import { useLanguage } from '../i18n/LanguageProvider';
import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { Select } from '../../components/Select';
import { Gauge } from 'lucide-react';
import type { LabelResult } from '../../../shared/result-view';
import { explainCriterion, foodLensMatch, scoreBasisLabels, scoreRules } from './match-score';
import type { Criterion, ManualAmount, ScoreBasis } from './match-score';
import { goalLabels } from './profiles';
import type { Goal } from './profiles';
import { scoreRing } from './score-ring';
import { presentManualScore } from './manual-score';

const quantity = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });

function showRange([low, high]: [number, number], unit: string, openLow: boolean, openHigh: boolean) {
  if (low === high) return `${quantity.format(low)} ${unit}`;
  if (!Number.isFinite(high)) return `${openLow ? 'More than' : 'At least'} ${quantity.format(low)} ${unit}`;
  if (!low && !openLow) return `${openHigh ? 'Less than' : 'Up to'} ${quantity.format(high)} ${unit}`;
  if (openLow || openHigh) {
    return `${openLow ? 'More than' : 'At least'} ${quantity.format(low)} ${unit}, ${openHigh ? 'less than' : 'up to'} ${quantity.format(high)} ${unit}`;
  }
  return `${quantity.format(low)}–${quantity.format(high)} ${unit}`;
}

export function MatchScore({ result, goals, manual, setManual }: {
  result: LabelResult; goals: Goal[]; manual: ManualAmount[]; setManual: Dispatch<SetStateAction<ManualAmount[]>>;
}) {
  const {t:uiText}=useLanguage();
  const [selected, setSelected] = useState<Criterion>('protein');
  const [basisChoice, setBasis] = useState<ScoreBasis>();
  const [printedValue, setPrintedValue] = useState('');
  const fromEntry = result.source === 'manual';
  const computed = foodLensMatch(result, goals, manual);
  const match = fromEntry ? presentManualScore(computed, goals) : computed;
  const basis = basisChoice ?? match.basis;
  const ring = scoreRing(match.score);
  const limited = match.status === 'scored' && match.range[0] !== match.range[1];
  const goalCriterion: Partial<Record<Goal, Criterion>> = {
    high_protein: 'protein', fitness: 'protein', higher_fibre: 'fibre',
    lower_sugar: 'added_sugars', lower_sodium: 'sodium', weight_management: 'energy',
  };
  const countedGoals = goals.filter((goal) => {
    const criterion = goalCriterion[goal];
    if (criterion) return match.criteria.some((item) => item.id === criterion && item.impact !== 'unavailable' && item.weight > scoreRules[criterion].baseWeight);
    if (goal === 'micronutrients') return match.criteria.some((item) => ['calcium', 'iron', 'vitamin_d', 'magnesium', 'potassium'].includes(item.id) && item.impact !== 'unavailable');
    return false;
  });

  return (
    <section className="match-score" aria-label={uiText("FoodLens Match Score")}>
      <div className="match-score-header">
        <div className="match-score-ring" aria-hidden="true" data-tone={ring.tone}>
          <svg viewBox="0 0 76 76" aria-hidden="true">
            <circle className="match-ring-track" cx="38" cy="38" r="34" />
            <circle className="match-ring-value" cx="38" cy="38" r="34" pathLength="100"
              strokeDasharray="100" strokeDashoffset={ring.offset} transform="rotate(-90 38 38)" />
          </svg>
          <span>{match.score ?? <Gauge size={26} />}{match.score !== null && <small>/ 100</small>}</span>
        </div>
        <div>
          <h4 className="font-semibold">{uiText("FoodLens Match Score")}</h4>
          <p className="muted">{uiText("How well this fits your goals. Check allergens and package warnings separately.")}</p>
          <div className="mt-1" aria-live="polite">
            {match.status === 'scored' ? (
              <p><strong>{match.score} out of 100</strong>{fromEntry ? ` · ${uiText('Provisional · Based on your entered values')}`
                : match.provisional && ` · Provisional — ${uiText('Based on incomplete information')}`} · {uiText(scoreBasisLabels[match.basis])}{limited && ` · Lower end of the possible range (${match.range.join('–')})`}</p>
            ) : <p><strong>{uiText("Insufficient information.")}</strong> {fromEntry
              ? uiText('Enter the remaining amounts on one basis to see a Match Score.')
              : result.nutritionEvidenceRejected && !match.completeness.count
                ? uiText('We left out the nutrition amounts because they did not pass the label evidence checks.')
                : match.reason}</p>}
          </div>
        </div>
      </div>
      <div className="match-completeness">
        <p><strong>{uiText("Data completeness")}</strong> · {match.completeness.percent}%</p>
        <progress aria-label={uiText("Nutrition data completeness")} max={100} value={match.completeness.percent} />
        {!fromEntry && match.status === 'scored' && match.provisional && (
          <p className="muted">Some amounts are missing, shown as limits, or corrected by you. Missing criteria earn no points. Data completeness shows how much needed label information was readable — it is not a confidence or accuracy score.</p>
        )}
        {match.unassessedGoals.length > 0 && <p className="muted">
          Goals that couldn’t be assessed: {match.unassessedGoals.map((goal) => goalLabels[goal]).join(', ')}.
          {match.unassessedGoals.includes('lower_sugar') && ' Total sugar cannot replace added sugar.'}
        </p>}
        {goals.length > 0 && <p className="muted">{countedGoals.length
          ? `${uiText('Goals counted in this score')}: ${countedGoals.map((goal) => goalLabels[goal]).join(', ')}.`
          : uiText('Your selected goals did not change the weighting for this score.')}</p>}
        <p className="muted">{match.completeness.count} of {match.completeness.total} nutrients could be used for this profile. Missing amounts reduce completeness.</p>
      </div>
      <details className="match-explanation">
        <summary>{uiText("Which nutrients affect the score?")}</summary>
        <p className="muted mt-1">
          {match.basis === 'serving' && match.serving ? `Amounts use one printed serving (${match.serving.amount} ${match.serving.unit}). `
            : `Amounts are compared ${scoreBasisLabels[match.basis].toLowerCase()}. FoodLens uses a standard amount when the label supports it. `}
          Missing readings don’t count as zero. Compare products using the same basis. Vegetarian and custom preferences stay in the personal label check.
        </p>
        <ul className="match-criteria">
          {match.criteria.map((item) => (
            <li key={item.id}>
              <div className="match-criterion-title"><strong>{uiText(item.label)}</strong></div>
              {item.impact !== 'unavailable' && (
                <p>{showRange(item.amountRange, item.unit, item.openLow, item.openHigh)}{item.confirmed && ' · Corrected by you'}</p>
              )}
              <p className="muted">{uiText(explainCriterion(item, match.basis, goals))}</p>
              {item.sources.length > 0 && (
                <details className="analysis-reading muted">
                  <summary>{uiText("See original label readings")}</summary>
                  {[...new Set(item.sources.map(({ photo, evidence }) => `${photo === undefined ? uiText('Entered by you') : `Photo ${photo}`} · ${evidence}`))]
                    .map((source) => <p key={source}>{source}</p>)}
                </details>
              )}
            </li>
          ))}
        </ul>
        <details className="analysis-reading">
          <summary>Scoring methodology</summary>
          <p className="muted">FoodLens scores amounts against 5% and 20% of the reference and gives goal-related nutrients more weight.</p>
          <ul className="muted">{match.criteria.map(({ id, label, weight }) => <li key={id}>{label} · Weight {weight}</li>)}</ul>
          <a className="text-link" target="_blank" rel="noreferrer" href="https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels">FDA nutrition reference</a>
        </details>
      </details>
      {!fromEntry && <details className="match-explanation">
        <summary>Advanced options</summary>
        <h5 className="font-semibold mt-2">{uiText("Correct a scanned value")}</h5>
        <p className="muted mt-1">Use the original package to enter the exact amount and basis. Corrections apply to this scan’s score on this device. The original scan and label evidence stay visible.</p>
          <form className="manual-score-form mt-2" onSubmit={(event) => {
            event.preventDefault();
            const value = Number(printedValue);
            if (!printedValue.trim() || !Number.isFinite(value) || value < 0) return;
            setManual((previous) => [...previous.filter((entry) => entry.id !== selected || entry.basis !== basis), { id: selected, basis, value }]);
            setPrintedValue('');
          }}>
            <label className="field-label">{uiText("Nutrient")}<Select aria-label={uiText("Nutrient")} value={selected} onChange={(event) => setSelected(event.target.value as Criterion)}>
                {(Object.keys(scoreRules) as Criterion[]).map((id) => <option key={id} value={id}>{uiText(scoreRules[id].label)}</option>)}
              </Select>
            </label>
            <label className="field-label">{uiText("Printed basis")}<Select aria-label={uiText("Printed basis")} value={basis} onChange={(event) => setBasis(event.target.value as ScoreBasis)}>
                {(['serving', 'hundred_g', 'hundred_ml'] as ScoreBasis[]).map((id) => <option key={id} value={id}>{uiText(scoreBasisLabels[id])}</option>)}
              </Select>
            </label>
            <label className="field-label">Exact amount ({scoreRules[selected].unit})
              <input className="field" type="text" inputMode="decimal" required value={printedValue} onChange={(event) => setPrintedValue(event.target.value)} />
            </label>
            <button type="submit" className="button secondary">Save correction</button>
          </form>
          {manual.length > 0 && <ul className="muted mt-2">
            {manual.map((entry) => (
              <li key={`${entry.id}:${entry.basis}`}>
                {scoreRules[entry.id].label}: {quantity.format(entry.value)} {scoreRules[entry.id].unit} · {scoreBasisLabels[entry.basis]}
                <button className="text-link ml-2" type="button" onClick={() => setManual((previous) => previous.filter((item) => item !== entry))}>Remove correction</button>
              </li>
            ))}
          </ul>}
        </details>}
    </section>
  );
}
