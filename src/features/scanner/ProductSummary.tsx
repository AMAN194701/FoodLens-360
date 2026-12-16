import { useLanguage } from '../i18n/LanguageProvider';
import { Sparkles } from 'lucide-react';
import { useProfiles } from '../profiles/ProfileProvider';
import { buildSummary, validateSummaryOrder } from '../../../shared/product-summary';
import type { LabelResult } from '../../../shared/result-view';
import { scoreBasisLabels } from '../profiles/match-score';
import { labelMatch } from '../profiles/manual-score';

function photoList(photos: (number | undefined)[]) {
  return `${photos.length === 1 ? 'Photo' : 'Photos'} ${photos.join(', ')}`;
}

export function ProductSummary({ result, order, imageUrl }: { result: LabelResult; order?: string[]; imageUrl?: string }) {
  const {t:uiText}=useLanguage();
  const { activeProfile } = useProfiles();
  const summary = buildSummary(result, activeProfile?.goals);
  const manual = result.source === 'manual';
  // Ranked IDs belong to the unpersonalized result and are never applied across profiles.
  const preferred = activeProfile || manual ? [] : validateSummaryOrder(order, summary.points);
  const ranked = [...preferred.flatMap((id) => summary.points.filter((point) => point.id === id)),
    ...summary.points.filter(({ id }) => !preferred.includes(id))];
  const reasons = [...ranked.filter(({ kind }) => kind === 'consider').slice(0, 2),
    ...ranked.filter(({ kind }) => kind === 'positive').slice(0, 2)].slice(0, 3);
  const remaining = ranked.filter((point) => !reasons.some((reason) => reason.id === point.id));
  const match = labelMatch(result, activeProfile?.goals ?? []);

  return (
    <div className="product-summary">
      <div className="summary-intro">
        {imageUrl
          ? <img className="summary-product-image" src={imageUrl} alt="" />
          : <span className="summary-icon"><Sparkles size={20} aria-hidden="true" /></span>}
        <div className="summary-intro-text">
          <h3>{summary.name ?? uiText("Product summary")}</h3>
          {(summary.brand || summary.category) && (
            <p className="muted text-sm mt-1">{[summary.brand, summary.category].filter(Boolean).join(' · ')}</p>
          )}
          <p className="summary-verdict">{uiText(summary.verdict)}</p>
          <p className="mt-1">{uiText(summary.overview)}</p>
          <p className="summary-score-line muted">
            {manual && match.status === 'scored'
              ? <>{uiText('Match Score')} <strong>{match.score}/100</strong> · {uiText(scoreBasisLabels[match.basis])} · {uiText('Provisional · Based on your entered values')}</>
              : match.status === 'scored'
              ? <>{uiText('Match Score')} <strong>{match.score}/100</strong> · {uiText('How well this fits your goals')} · {uiText(scoreBasisLabels[match.basis])}{match.provisional ? ` · ${uiText('Based on incomplete information')}` : ''}</>
              : <>{uiText('No Match Score yet')} · {uiText('How well this fits your goals')}</>}
          </p>
        </div>
      </div>
      <div className="summary-guidance">
        <h4>{uiText(manual ? 'Nutrition guidance from your entries' : 'Should you buy it?')}</h4>
        <p>{uiText(manual ? 'Based on the label values you entered.' : summary.guidance)}</p>
        {!manual && <p className="muted mt-1">{uiText('AI-transcribed label. Check the original package.')}</p>}
        {!manual && summary.missingInfo.length > 0 && (
          <p className="muted mt-1">Not visible in this scan: {summary.missingInfo.join(', ')}.</p>
        )}
      </div>
      {reasons.length > 0 && <SummaryList title="Why it matters" points={reasons} />}
      {remaining.length > 0 && (
        <details className="result-disclosure">
          <summary>{uiText('All summary points')} ({remaining.length})</summary>
          <SummaryList title="What the label supports" points={remaining.filter(({ kind }) => kind === 'positive')} />
          <SummaryList title="Why it matters" points={remaining.filter(({ kind }) => kind === 'consider')} />
        </details>
      )}
      {summary.useful && <p>{summary.useful}</p>}
      {summary.ingredientConcern && <SummaryList title="Ingredient note" points={[summary.ingredientConcern]} />}
    </div>
  );
}

function SummaryList({ points, title }: { points: { id: string; text: string; photos: (number | undefined)[] }[]; title: string }) {
  const {t:uiText}=useLanguage();
  if (!points.length) return null;
  return <div><h4 className="font-semibold">{uiText(title)}</h4>
    <ul className="summary-points">{points.map(({ id, text, photos }) => (
      <li key={id}>{text} <span className="muted">{photos.every((photo) => photo === undefined) ? uiText('Entered by you') : photoList(photos)}</span></li>
    ))}</ul>
  </div>;
}
