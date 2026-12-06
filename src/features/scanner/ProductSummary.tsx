import { AlertTriangle, Sparkles } from 'lucide-react';
import { fieldLabels } from '../../../shared/packaged-food';
import { buildSummary, validateSummaryOrder } from '../../../shared/product-summary';
import type { LabelResult } from '../../../shared/result-view';

function photoList(photos: number[]) {
  return `${photos.length === 1 ? 'Photo' : 'Photos'} ${photos.join(', ')}`;
}

export function ProductSummary({ result, order }: { result: LabelResult; order?: string[] }) {
  const summary = buildSummary(result);
  const preferred = validateSummaryOrder(order, summary.points);
  const ranked = [...preferred.flatMap((id) => summary.points.filter((point) => point.id === id)),
    ...summary.points.filter(({ id }) => !preferred.includes(id))];
  const important = ['declared_allergens', 'precautionary_allergens', 'warnings']
    .flatMap((name) => summary.safety.filter(({ field }) => field === name));
  const dates = summary.safety.filter(({ field }) => field === 'expiry_date');
  const disputedDate = result.conflicts.some(({ field }) => field === 'expiry_date');

  return (
    <div className="product-summary">
      <div className="summary-intro">
        <span className="summary-icon"><Sparkles size={20} aria-hidden="true" /></span>
        <div>
          <h3>Product summary</h3>
          <p>{summary.overview}</p>
        </div>
      </div>
      <div className="summary-guidance">
        <h4>Should you buy it?</h4>
        <p>{summary.guidance}</p>
      </div>
      {summary.highlights.length > 0 && (
        <div>
          <h4 className="mb-2 font-semibold">Key nutrition at a glance</h4>
          <dl className="nutrition-highlights">
            {summary.highlights.map((entry) => (
              <div key={entry.id}>
                <dt>{entry.normalizedName ?? entry.originalName}</dt>
                <dd><strong>{entry.printedValue} {entry.unit}</strong></dd>
                <dd className="muted">{entry.basis || 'Basis unavailable'} · {photoList([...new Set(entry.sources.map(({ photo }) => photo))])}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <div className="summary-grid">
        <div>
          <h4>What's good about it?</h4>
          <SummaryList points={ranked.filter(({ kind }) => kind === 'positive').slice(0, 2)}
            fallback="The label doesn’t show a clear nutritional benefit we can explain." />
        </div>
        <div>
          <h4>What to watch out for</h4>
          <SummaryList points={ranked.filter(({ kind }) => kind === 'consider').slice(0, 2)}
            fallback="Check the amount you’d actually eat and the warnings below." />
        </div>
        <div>
          <h4>Who might benefit?</h4>
          <p>{summary.useful}</p>
        </div>
        <div>
          <h4>Who should be careful?</h4>
          <p>{summary.caution}</p>
        </div>
      </div>
      <aside className="summary-safety" aria-label="Important label safety information">
        <AlertTriangle size={19} aria-hidden="true" />
        <div>
          <h4>Allergens & package warnings</h4>
          {!summary.declared && <p>Allergens not assessed. Check the original package.</p>}
          {important.length > 0 && <ul>{important.map((item) => (
            <li key={`${item.field}:${item.value}`}><strong>{item.field === 'declared_allergens' ? 'Contains' : item.field === 'precautionary_allergens' ? 'Possible traces or cross-contact' : fieldLabels[item.field]}:</strong> {item.value} <span className="muted">· {photoList([...new Set(item.sources.map(({ photo }) => photo))])}</span></li>
          ))}</ul>}
          {dates.map((item) => <p key={item.value}><strong>Printed date:</strong> {item.value} <span className="muted">· {photoList([...new Set(item.sources.map(({ photo }) => photo))])}</span></p>)}
          {disputedDate && <p>Printed dates conflict. Check the original package.</p>}
          {!summary.safety.some(({ field }) => field === 'warnings') && <p>Package warnings unavailable in this scan.</p>}
        </div>
      </aside>
    </div>
  );
}

function SummaryList({ points, fallback }: { points: { id: string; text: string; photos: number[] }[]; fallback: string }) {
  return points.length ? (
    <ul className="summary-points">{points.map(({ id, text, photos }) => (
      <li key={id}>{text} <span className="muted">{photoList(photos)}</span></li>
    ))}</ul>
  ) : <p>{fallback}</p>;
}
