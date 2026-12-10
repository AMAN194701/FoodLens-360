import { useLanguage } from '../i18n/LanguageProvider';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { useProfiles } from '../profiles/ProfileProvider';
import { fieldLabels } from '../../../shared/packaged-food';
import { buildSummary, validateSummaryOrder } from '../../../shared/product-summary';
import type { LabelResult } from '../../../shared/result-view';

function photoList(photos: number[]) {
  return `${photos.length === 1 ? 'Photo' : 'Photos'} ${photos.join(', ')}`;
}

export function ProductSummary({ result, order }: { result: LabelResult; order?: string[] }) {
  const {t:uiText}=useLanguage();
  const { activeProfile } = useProfiles();
  const summary = buildSummary(result, activeProfile?.goals);
  // Ranked IDs belong to the unpersonalized result and are never applied across profiles.
  const preferred = activeProfile ? [] : validateSummaryOrder(order, summary.points);
  const ranked = [...preferred.flatMap((id) => summary.points.filter((point) => point.id === id)),
    ...summary.points.filter(({ id }) => !preferred.includes(id))];
  const positives = ranked.filter(({ kind }) => kind === 'positive').slice(0, 2);
  const concerns = ranked.filter(({ kind }) => kind === 'consider').slice(0, 2);
  const important = ['declared_allergens', 'precautionary_allergens', 'warnings']
    .flatMap((name) => summary.safety.filter(({ field }) => field === name));
  const dates = summary.safety.filter(({ field }) => field === 'expiry_date');
  const disputedDate = result.conflicts.some(({ field }) => field === 'expiry_date');

  return (
    <div className="product-summary">
      <div className="summary-intro">
        <span className="summary-icon"><Sparkles size={20} aria-hidden="true" /></span>
        <div>
          <h3>{summary.name ?? uiText("Product summary")}</h3>
          <p><strong>{uiText(summary.verdict)}</strong></p>
          <p>{uiText(summary.overview)}</p>
        </div>
      </div>
      <div className="summary-guidance">
        <h4>{uiText("Should you buy it?")}</h4>
        <p>{uiText(summary.guidance)}</p>
      </div>
      {concerns.length > 0 && <SummaryList title="Why it matters" points={concerns} />}
      {positives.length > 0 && <SummaryList title="What the label supports" points={positives} />}
      {summary.useful && <p>{summary.useful}</p>}
      {summary.ingredientConcern && <SummaryList title="Ingredient note" points={[summary.ingredientConcern]} />}
      <aside className="summary-safety" aria-label={uiText("Important label safety information")}>
        <AlertTriangle size={19} aria-hidden="true" />
        <div>
          <h4>{uiText("Allergens & package warnings")}</h4>
          {!summary.declared && <p>{uiText('Allergens not assessed. Check the original package.')}</p>}
          {important.length > 0 && <ul>{important.map((item) => (
            <li key={`${item.field}:${item.value}`}><strong>{uiText(item.field === 'declared_allergens' ? 'Contains' : item.field === 'precautionary_allergens' ? 'Possible traces or cross-contact' : fieldLabels[item.field])}:</strong> {item.value} <span className="muted">· {photoList([...new Set(item.sources.map(({ photo }) => photo))])}</span></li>
          ))}</ul>}
          {dates.map((item) => <p key={item.value}><strong>Printed date:</strong> {item.value} <span className="muted">· {photoList([...new Set(item.sources.map(({ photo }) => photo))])}</span></p>)}
          {disputedDate && <p>Printed dates conflict. Check the original package.</p>}
          {!summary.safety.some(({ field }) => field === 'warnings') && <p>{uiText('Package warnings unavailable in this scan.')}</p>}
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
