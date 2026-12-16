import { useLanguage } from '../i18n/LanguageProvider';
import { useState } from 'react';
import { nutrientView, nutritionViews, servingBasis, unitScale } from '../../../shared/result-view';
import type { DisplayNutrient, LabelResult, NutritionView } from '../../../shared/result-view';
import type { SuccessfulScan } from '../comparison/store';
import { calculatePortion } from '../nutrition/portion';

const quantity = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });

function valueText(entry: DisplayNutrient | undefined) {
  if (!entry || entry.value === null) return null;
  const prefix = entry.operator && entry.operator !== '=' ? entry.operator : '';
  return `${prefix}${quantity.format(entry.value)} ${entry.unit ?? ''}`.trim();
}

function sugarTeaspoons(entry: DisplayNutrient | undefined) {
  if (!entry || entry.value === null) return null;
  const { dimension, scale } = unitScale(entry.unit ?? '');
  if (dimension !== 'mass') return null;
  const grams = entry.value * scale;
  if (!(grams > 0) || !Number.isFinite(grams)) return null;
  return `≈ ${quantity.format(Math.round(grams / 4 * 10) / 10)} tsp sugar`;
}

export function NutritionAtGlance({ result, scan }: { result: LabelResult; scan?: SuccessfulScan }) {
  const {t:uiText}=useLanguage();
  const serving = servingBasis(result.readings, result.conflicts);
  const views = (['serving', 'hundred_g', 'hundred_ml'] as NutritionView[]).filter((view) =>
    nutrientView(result.nutrients, view, serving).some((entry) => entry.value !== null));
  const [choice, setChoice] = useState<NutritionView>();
  const view: NutritionView = choice && views.includes(choice) ? choice : (views[0] ?? 'printed');
  const entries = nutrientView(result.nutrients, view, serving);
  const byId = (id: string) => entries.find((entry) => entry.id === id);
  const energy = byId('energy');
  const convertedEnergy = scan?.source === 'manual' && energy?.unit === 'kj' && view !== 'printed'
    ? calculatePortion({ id: 'current-entry', photoCount: 0, result: scan },
      view === 'serving' ? { unit: 'serving', quantity: 1 } : { unit: view === 'hundred_g' ? 'g' : 'mL', quantity: 100 })
      .nutrients.find(({ id }) => id === 'energy')
    : undefined;
  const sugar = byId('added_sugars') ?? byId('sugars');
  const sugarLabel = byId('added_sugars') ? 'Added sugar' : 'Total sugar';
  const teaspoons = result.source === 'manual' && sugar?.operator !== '=' ? null : sugarTeaspoons(sugar);
  const tiles: { label: string; entry?: DisplayNutrient; sub?: string | null }[] = [
    { label: 'Energy', entry: energy, sub: convertedEnergy && uiText('{amount} kcal (converted)', {
      amount: (convertedEnergy.operator === '=' ? '' : convertedEnergy.operator) + quantity.format(convertedEnergy.amount),
    }) },
    { label: sugarLabel, entry: sugar, sub: teaspoons && `${teaspoons} · ${uiText('approx.')}` },
    { label: 'Protein', entry: byId('protein') },
    { label: 'Total fat', entry: byId('fat') },
    { label: 'Saturated fat', entry: byId('saturated_fat') },
    { label: 'Sodium', entry: byId('sodium') },
  ];
  const basisCaption = view === 'serving' && serving
    ? `${uiText('Per serving')} (${quantity.format(serving.amount)} ${serving.unit})`
    : uiText(nutritionViews[view]);
  const anyValue = tiles.some(({ entry }) => entry && entry.value !== null);

  return (
    <section className="analysis-group nutrition-glance" aria-label={uiText('Nutrition at a glance')}>
      <div className="nutrition-glance-head">
        <h3 className="font-semibold">{uiText('Nutrition at a glance')}</h3>
        {views.length > 1 && (
          <div className="nutrition-options nutrition-glance-options" role="group" aria-label={uiText("Nutrition amount basis")}>
            {views.map((option) => (
              <button key={option} type="button" className="button secondary" aria-pressed={view === option} onClick={() => setChoice(option)}>
                {uiText(nutritionViews[option])}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="muted text-sm mt-1">{basisCaption}</p>
      {anyValue ? (
        <>
          <div className="nutrition-tiles">
            {tiles.map(({ label, entry, sub }) => {
              const text = valueText(entry);
              return (
                <div className="nutrition-tile" key={label}>
                  <span className="nutrition-tile-label">{uiText(label)}</span>
                  {text
                    ? <><strong className="nutrition-tile-value">{text}</strong>{sub && <small className="muted">{sub}</small>}</>
                    : <span className="muted nutrition-tile-value">{uiText('Not available')}</span>}
                </div>
              );
            })}
          </div>
          {teaspoons && <p className="muted text-sm mt-2">{uiText('Sugar teaspoons are approximate: 1 teaspoon of sugar ≈ 4 g.')}</p>}
        </>
      ) : (
        <p className="muted mt-2">{result.source === 'manual' ? uiText('Not available') : 'No readable amounts for these nutrients in this scan. See Nutrition details below.'}</p>
      )}
    </section>
  );
}
