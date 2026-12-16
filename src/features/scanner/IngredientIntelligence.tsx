import { useLanguage } from '../i18n/LanguageProvider';
import { useId, useState } from 'react';
import { Leaf, Search } from 'lucide-react';
import type { Reading } from '../../../shared/packaged-food';
import { ingredientInsights, matchesIngredient } from '../../../shared/ingredient-intelligence';
import { DetailPanels } from '../../components/DetailPanels';
import { ResultCollapsible } from './ResultCollapsible';

const additiveCategory = /additiv|colou?r|preservative|antioxidant|emulsifier|stabil|thickener|gelling|acidity|raising|humectant|sweetener|flavours?|flavors?|sequestrant|firming|glazing|leavening|bulking/i;

export function IngredientIntelligence({ readings, manual = false }: { readings: Reading[]; manual?: boolean }) {
  const {t:uiText}=useLanguage();
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<string>();
  const [showAll, setShowAll] = useState(false);
  const id = useId();
  const ingredients = ingredientInsights(readings);
  const visible = ingredients.filter((entry) => matchesIngredient(entry, query));
  const active = visible.find(({ printed }) => printed === selection) ?? visible[0];
  const isAdditive = (entry: (typeof ingredients)[number]) => !!entry.code || additiveCategory.test(entry.info?.category ?? '');
  const mains = ingredients.filter((entry) => !isAdditive(entry));
  const additives = ingredients.filter(isAdditive);
  const summary = ingredients.length
    ? `${mains.length === 1 ? uiText('{count} main ingredient', { count: mains.length }) : uiText('{count} main ingredients', { count: mains.length })} · ${additives.length === 1 ? uiText('{count} additive', { count: additives.length }) : uiText('{count} additives', { count: additives.length })}`
    : uiText(manual ? 'No ingredients entered' : 'No readable ingredients');
  return (
    <ResultCollapsible title="Ingredient Intelligence" summary={summary}>
      {!ingredients.length ? <p className="muted mt-1">{manual ? uiText('No ingredients entered') : 'No readable ingredients or additives. Add a clear photo of the ingredient list.'}</p> : (
        <>
          <p className="muted mt-1">See what each ingredient does and what the label can tell you about it.</p>
          {!showAll && (
            <div className="ingredient-compact">
              <h4 className="font-semibold mt-2">Main ingredients</h4>
              <ol className="ingredient-compact-list">
                {mains.slice(0, 6).map((entry) => <li key={entry.printed}><strong>{entry.info?.name ?? entry.printed}</strong>{entry.info?.category && <span className="muted"> · {entry.info.category}</span>}</li>)}
              </ol>
              {mains.length > 6 && <p className="muted text-sm">+ {mains.length - 6} more in the full list</p>}
              {additives.length > 0 && <>
                <h4 className="font-semibold mt-3">Additives ({additives.length})</h4>
                <ul className="ingredient-compact-list">
                  {additives.slice(0, 6).map((entry) => <li key={entry.printed}><strong>{entry.info?.name ?? entry.printed}</strong><span className="muted"> · {entry.printed}</span></li>)}
                </ul>
                {additives.length > 6 && <p className="muted text-sm">+ {additives.length - 6} more in the full list</p>}
              </>}
              <button type="button" className="button secondary mt-3" onClick={() => setShowAll(true)}>{uiText('Show all ingredients')}</button>
            </div>
          )}
          {showAll && <>
          <DetailPanels selection={active?.printed ?? ""} label="Selected ingredient information" menu={<>
            <label className="field-label ingredient-search">{uiText("Find an ingredient")}<span><Search size={17} aria-hidden="true" /><input type="search" className="field" placeholder="Name, synonym or INS/E code"
                value={query} onChange={(event) => setQuery(event.target.value)} /></span>
            </label>
            <div className="detail-choices ingredient-choices" aria-label={uiText("Ingredients")}>
              {visible.map(({ printed, info, code }) => (
                <button className="result-card nutrition-category" type="button" key={printed}
                  aria-pressed={active?.printed === printed} aria-controls={id} onClick={() => setSelection(printed)}>
                  <span className="summary-icon"><Leaf size={16} aria-hidden="true" /></span>
                  <span><strong>{info?.name ?? printed}</strong><small>{code ? `${printed} · ` : ''}{info?.category ?? 'Not identified'}</small><small>{info?.concern ?? 'Identity unconfirmed'}</small></span>
                </button>
              ))}
            </div>
          </>}>
            <section id={id} className="result-card nutrition-category-panel" aria-label="Selected ingredient details">
              {active ? <IngredientDetail entry={active} /> : <p className="muted">No matching scanned ingredients. Try a different name or a code like 903.</p>}
            </section>
          </DetailPanels>
          <button type="button" className="button secondary mt-3" onClick={() => setShowAll(false)}>{uiText('Show fewer ingredients')}</button>
          </>}
        </>
      )}
    </ResultCollapsible>
  );
}

function IngredientDetail({ entry: { printed, info, sources } }: { entry: ReturnType<typeof ingredientInsights>[number] }) {
  const {t}=useLanguage();
  return <>
    <h4>{info?.name ?? printed}</h4>
    {info ? <>
      <p className="muted">{printed} · {info.category} · {info.status}</p>
      <dl className="ingredient-facts">
        <dt>Why it’s used</dt><dd>{info.purpose}</dd>
        {info.benefit && <><dt>What it provides</dt><dd>{info.benefit}</dd></>}
        <dt>{info.concern}</dt><dd>{info.consideration}</dd>
        <dt>Who should check</dt><dd>{info.caution}</dd>
      </dl>
      <p className="muted mt-2">The scan does not confirm the amount used or which local limits apply.</p>
      <ul className="mt-2 space-y-1">{info.references.map((ref) => (
        <li className="muted" key={ref.url}><a className="underline" href={ref.url} target="_blank" rel="noreferrer">{ref.title}</a> · Reviewed {ref.reviewed}</li>
      ))}</ul>
    </> : <p className="muted mt-2">Identification unresolved for this declaration. The original label text is shown above.</p>}
    <details className="analysis-reading muted mt-2">
      <summary>Label evidence</summary>
      {sources.map(({ photo, evidence }) => <p key={`${photo}:${evidence}`}>{photo === undefined ? t('Entered by you') : `Photo ${photo}`} · {evidence}</p>)}
    </details>
  </>;
}
