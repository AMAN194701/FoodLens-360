import { useLanguage } from '../i18n/LanguageProvider';
import { AlertTriangle } from 'lucide-react';
import { useProfiles } from '../profiles/ProfileProvider';
import { matchAllLabelAllergens, matchProfileAllergens } from '../profiles/allergen-match';
import { PersonalAllergenAlerts } from '../profiles/PersonalAllergenAlerts';
import { allergyLabels } from '../profiles/profiles';
import { buildSummary } from '../../../shared/product-summary';
import type { LabelResult } from '../../../shared/result-view';
import { manualAllergyMessage } from './manual-label';

function photoList(photos: (number | undefined)[]) {
  return `${photos.length === 1 ? 'Photo' : 'Photos'} ${photos.join(', ')}`;
}

export function ResultSafety({ result, limited = false }: { result: LabelResult; limited?: boolean }) {
  const {t:uiText}=useLanguage();
  const { activeProfile } = useProfiles();
  const summary = buildSummary(result, activeProfile?.goals);
  const allAllergens = matchAllLabelAllergens(result.readings);
  const personal = activeProfile && activeProfile.allergies.length > 0
    ? matchProfileAllergens(activeProfile.allergies, result.readings) : undefined;
  const important = ['declared_allergens', 'precautionary_allergens']
    .flatMap((name) => summary.safety.filter(({ field }) => field === name));
  const ingredientDetected = allAllergens.ingredients.filter(({ allergy }) =>
    !allAllergens.declared.some((entry) => entry.allergy === allergy));
  const dates = summary.safety.filter(({ field }) => field === 'expiry_date' || field === 'mfg_date');
  const disputedDate = result.conflicts.some(({ field }) => field === 'expiry_date');
  const allergenGap = !summary.declared && !ingredientDetected.length && !allAllergens.precautionary.length;
  const commercial = summary.warningGroups.commercial;
  const manual = result.source === 'manual' && result.manual;
  const manualStatus = manual ? manualAllergyMessage({ manual }, personal) : undefined;

  return (
    <div className="result-safety-wrap">
      {personal && activeProfile && (
        <PersonalAllergenAlerts result={personal} allergies={activeProfile.allergies} limited={limited} manual={!!manual} />
      )}
    <aside className="summary-safety result-safety" aria-label={uiText("Important label safety information")}>
      <AlertTriangle size={19} aria-hidden="true" />
      <div>
        <h4>{uiText("Allergens & package warnings")}</h4>
        {manualStatus && <p role="status"><strong>{uiText(manualStatus)}</strong></p>}
        {important.length > 0 && <ul>{important.map((item) => {
          const declared = item.field === 'declared_allergens';
          const matches = declared ? allAllergens.declared : allAllergens.precautionary;
          const hasMatch = (group: typeof matches) => group.some(({ sources }) => sources.some(({ photo, evidence }) =>
            item.sources.some((source) => source.photo === photo && source.evidence === evidence)));
          const positive = hasMatch(matches) && !hasMatch(allAllergens.absenceClaims);
          const label = manual || positive ? (declared ? 'Contains' : 'Possible traces or cross-contact') : 'Printed allergen statement (unverified)';
          return <li key={`${item.field}:${item.value}`}><strong>{uiText(label)}:</strong> {manual ? item.value.split(', ').map((value) => uiText(value)).join(', ') : item.value} <span className="muted">· {manual ? uiText('Entered by you') : photoList([...new Set(item.sources.map(({ photo }) => photo))])}</span></li>;
        })}</ul>}
        {!manual && (allAllergens.absenceClaims.length > 0 || allAllergens.incomplete) && (
          <p className="muted">{uiText('Allergy information is incomplete or unclear.')} {uiText('Check the original package.')}</p>
        )}
        {ingredientDetected.length > 0 && (
          <p><strong>{manual ? uiText('Direct matches in ingredients') : 'Detected in ingredients'}:</strong> {ingredientDetected.map(({ allergy, sources }) => `${uiText(allergyLabels[allergy])} (${[...new Set(sources.flatMap((s) => s.terms))].join(', ')})`).join(', ')} <span className="muted">· {manual ? uiText('Entered by you') : photoList([...new Set(ingredientDetected.flatMap(({ sources }) => sources.map((s) => s.photo)))])}</span></p>
        )}
        {!manual && !summary.declared && ingredientDetected.length > 0 && (
          <p className="muted">No separate allergen declaration box was read. Check the original package for other allergens or cross-contact.</p>
        )}
        {!manual && allergenGap && (
          <p>{uiText('Allergens not assessed. Check the original package.')}</p>
        )}
        {summary.warningGroups.safety.length > 0 && (
          <ul>{summary.warningGroups.safety.map(({ label, reading }) => (
            <li key={`${reading.field}:${reading.value}`}><strong>{label}:</strong> {reading.value} <span className="muted">· Photo {reading.photo}</span></li>
          ))}</ul>
        )}
        {dates.map((item) => <p key={`${item.field}:${item.value}`}><strong>{item.field === 'mfg_date' ? 'Packed / Mfg date' : 'Printed date'}:</strong> {item.value} <span className="muted">· {photoList([...new Set(item.sources.map(({ photo }) => photo))])}</span></p>)}
        {disputedDate && <p>Printed dates conflict. Check the original package.</p>}
        {!manual && !summary.warningGroups.all.length && !important.length && !ingredientDetected.length && <p>{uiText('Package warnings unavailable in this scan.')}</p>}
        {commercial.length > 0 && (
          <details className="result-other-info">
            <summary>{uiText('Other package information')}</summary>
            <ul className="muted">{commercial.map(({ label, reading }) => (
              <li key={`${reading.field}:${reading.value}`}><strong>{label}:</strong> {reading.value} · Photo {reading.photo}</li>
            ))}</ul>
          </details>
        )}
      </div>
    </aside>
    </div>
  );
}
