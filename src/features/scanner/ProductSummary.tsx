import { useLanguage } from '../i18n/LanguageProvider';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { StatusPill } from '../../components/ui';
import { useProfiles } from '../profiles/ProfileProvider';
import { matchAllLabelAllergens } from '../profiles/allergen-match';
import { allergyLabels } from '../profiles/profiles';
import { buildSummary, validateSummaryOrder } from '../../../shared/product-summary';
import type { LabelResult } from '../../../shared/result-view';

function photoList(photos: number[]) {
  return `${photos.length === 1 ? 'Photo' : 'Photos'} ${photos.join(', ')}`;
}

export function ProductSummary({ result, order }: { result: LabelResult; order?: string[] }) {
  const {t:uiText}=useLanguage();
  const { activeProfile } = useProfiles();
  const summary = buildSummary(result, activeProfile?.goals);
  const allAllergens = matchAllLabelAllergens(result.readings);
  // Ranked IDs belong to the unpersonalized result and are never applied across profiles.
  const preferred = activeProfile ? [] : validateSummaryOrder(order, summary.points);
  const ranked = [...preferred.flatMap((id) => summary.points.filter((point) => point.id === id)),
    ...summary.points.filter(({ id }) => !preferred.includes(id))];
  const positives = ranked.filter(({ kind }) => kind === 'positive').slice(0, 2);
  const concerns = ranked.filter(({ kind }) => kind === 'consider').slice(0, 2);
  const important = ['declared_allergens', 'precautionary_allergens']
    .flatMap((name) => summary.safety.filter(({ field }) => field === name));
  const ingredientDetected = allAllergens.ingredients.filter(({ allergy }) =>
    !allAllergens.declared.some((entry) => entry.allergy === allergy));
  const dates = summary.safety.filter(({ field }) => field === 'expiry_date' || field === 'mfg_date');
  const disputedDate = result.conflicts.some(({ field }) => field === 'expiry_date');
  const hasIngredientList = result.readings.some(({ field }) => field === 'ingredients');
  const allergenGap = !summary.declared && !ingredientDetected.length && !allAllergens.precautionary.length;

  return (
    <div className="product-summary">
      <div className="summary-intro">
        <span className="summary-icon"><Sparkles size={20} aria-hidden="true" /></span>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3>{summary.name ?? uiText("Product summary")}</h3>
            <StatusPill tone={concerns.length > positives.length ? 'warn' : positives.length > 0 ? 'good' : 'neutral'}>{uiText(summary.verdict)}</StatusPill>
          </div>
          {(summary.brand || summary.category) && (
            <p className="muted text-sm mt-1">{[summary.brand, summary.category].filter(Boolean).join(' · ')}</p>
          )}
          <p className="mt-2">{uiText(summary.overview)}</p>
        </div>
      </div>
      <div className="summary-guidance">
        <h4>{uiText("Should you buy it?")}</h4>
        <p>{uiText(summary.guidance)}</p>
        {summary.missingInfo.length > 0 && (
          <p className="muted mt-1">Not visible in this scan: {summary.missingInfo.join(', ')}.</p>
        )}
      </div>
      {concerns.length > 0 && <SummaryList title="Why it matters" points={concerns} />}
      {positives.length > 0 && <SummaryList title="What the label supports" points={positives} />}
      {summary.useful && <p>{summary.useful}</p>}
      {summary.ingredientConcern && <SummaryList title="Ingredient note" points={[summary.ingredientConcern]} />}
      <aside className="summary-safety" aria-label={uiText("Important label safety information")}>
        <AlertTriangle size={19} aria-hidden="true" />
        <div>
          <h4>{uiText("Allergens & package warnings")}</h4>
          {important.length > 0 && <ul>{important.map((item) => (
            <li key={`${item.field}:${item.value}`}><strong>{uiText(item.field === 'declared_allergens' ? 'Contains' : 'Possible traces or cross-contact')}:</strong> {item.value} <span className="muted">· {photoList([...new Set(item.sources.map(({ photo }) => photo))])}</span></li>
          ))}</ul>}
          {ingredientDetected.length > 0 && (
            <p><strong>Detected in ingredients:</strong> {ingredientDetected.map(({ allergy, sources }) => `${uiText(allergyLabels[allergy])} (${[...new Set(sources.flatMap((s) => s.terms))].join(', ')})`).join(', ')} <span className="muted">· {photoList([...new Set(ingredientDetected.flatMap(({ sources }) => sources.map((s) => s.photo)))])}</span></p>
          )}
          {!summary.declared && ingredientDetected.length > 0 && (
            <p className="muted">No separate allergen declaration box was read. Check the original package for other allergens or cross-contact.</p>
          )}
          {allergenGap && (
            <p>{hasIngredientList && !allAllergens.incomplete
              ? 'No separate allergen declaration box was read; none of the 14 tracked allergens matched the readable ingredients. Check the original package.'
              : uiText('Allergens not assessed. Check the original package.')}</p>
          )}
          {summary.warningGroups.safety.length > 0 && (
            <ul>{summary.warningGroups.safety.map(({ label, reading }) => (
              <li key={`${reading.field}:${reading.value}`}><strong>{label}:</strong> {reading.value} <span className="muted">· Photo {reading.photo}</span></li>
            ))}</ul>
          )}
          {summary.warningGroups.commercial.length > 0 && (
            <ul className="muted">{summary.warningGroups.commercial.map(({ label, reading }) => (
              <li key={`${reading.field}:${reading.value}`}><strong>{label}:</strong> {reading.value} · Photo {reading.photo}</li>
            ))}</ul>
          )}
          {dates.map((item) => <p key={`${item.field}:${item.value}`}><strong>{item.field === 'mfg_date' ? 'Packed / Mfg date' : 'Printed date'}:</strong> {item.value} <span className="muted">· {photoList([...new Set(item.sources.map(({ photo }) => photo))])}</span></p>)}
          {disputedDate && <p>Printed dates conflict. Check the original package.</p>}
          {!summary.warningGroups.all.length && <p>{uiText('Package warnings unavailable in this scan.')}</p>}
        </div>
      </aside>
    </div>
  );
}

function SummaryList({ points, title }: { points: { id: string; text: string; photos: number[] }[]; title: string }) {
  const {t:uiText}=useLanguage();
  return <div><h4 className="font-semibold">{uiText(title)}</h4>
    <ul className="summary-points">{points.map(({ id, text, photos }) => (
      <li key={id}>{text} <span className="muted">{photoList(photos)}</span></li>
    ))}</ul>
  </div>;
}
