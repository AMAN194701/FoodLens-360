import { useLanguage } from '../i18n/LanguageProvider';
import { ShieldAlert } from 'lucide-react';
import { Panel } from '../../components/ui';
import { Select } from '../../components/Select';
import { nutritionViews, nutrientView } from '../../../shared/result-view';
import { cleanNutrientName } from '../../../shared/nutrients';
import { fieldLabels } from '../../../shared/packaged-food';
import type { NutritionProfile } from '../profiles/profiles';
import { goalLabels } from '../profiles/profiles';
import { PersonalAllergenAlerts } from '../profiles/PersonalAllergenAlerts';
import { scoreRing } from '../profiles/score-ring';
import { foodLensMatch } from '../profiles/match-score';
import type { ScoreBasis } from '../profiles/match-score';
import { compareIngredients, compareMatches, comparisonRows, productIdentity } from './compare';
import type { ComparisonProduct } from './store';

export const formatAmount = new Intl.NumberFormat('en', { maximumSignificantDigits: 5 });
const amount = (value: number) => formatAmount.format(value);

function Evidence({ sources, catalogue }: { sources: { photo: number; evidence: string }[]; catalogue?: boolean }) {
  return <ul className="comparison-evidence muted">
    {[...new Set(sources.map(({ photo, evidence }) => catalogue ? evidence : `Photo ${photo} · ${evidence}`))].map((line) => <li key={line}>{line}</li>)}
  </ul>;
}

export function ComparisonDetails({ products, basis, options, chooseBasis, profile }: {
  products: ComparisonProduct[]; basis?: ScoreBasis; options: ScoreBasis[];
  chooseBasis: (basis: ScoreBasis) => void; profile?: NutritionProfile;
}) {
  const {t:uiText}=useLanguage();
  const comparison = compareMatches(products, basis ?? 'hundred_g', profile);
  const rows = basis ? comparisonRows(products, basis) : [];
  const ingredients = compareIngredients(products);

  return <>
    <Panel className="comparison-panel">
      <h2>Nutrition comparison</h2>
      <label className="field-label mt-3">Measurement basis
        <Select aria-label="Measurement basis" disabled={!basis} value={basis ?? ''} onChange={(event) => chooseBasis(event.target.value as ScoreBasis)}>
          {!basis && <option value="">No comparable basis</option>}
          {options.map((key) => <option key={key} value={key}>{nutritionViews[key]}</option>)}
        </Select>
      </label>
      <p className="muted mt-2">Serving comparison requires equal declared serving amounts. Values for prepared products and printed daily percentages remain in the original readings.</p>
      {rows.length > 0 ? <>
        <p className="muted mt-1">Bars show amounts for the same nutrient and basis. A longer bar does not mean a better choice.</p>
        <div className="comparison-table-wrap" role="region" aria-label="Side-by-side nutrients" tabIndex={0}>
          <table className="data-table comparison-table">
            <thead><tr><th scope="col">{uiText("Nutrient")}</th>{products.map(({id,result}) => <th scope="col" key={id}>{productIdentity(result).name}</th>)}</tr></thead>
            <tbody>{rows.map(({key,name,unit,cells,disputes}) => {
              const exact = cells.filter((cell) => cell?.operator === '=');
              const max = Math.max(0,...exact.map((cell)=>cell?.amount ?? 0));
              return <tr key={key}><th scope="row">{name}</th>{products.map(({ id }, index) => {
                const cell = cells[index];
                const disputed = disputes[index];
                return <td key={id}>
                  {cell ? <>
                    <strong>{cell.operator !== '=' ? cell.operator : ''}{amount(cell.amount)} {unit}</strong>
                    {cell.calculated && <small className="block muted">Converted</small>}
                    {comparison.categoriesMatch && max > 0 && exact.length > 1 && cell.operator === '=' &&
                      <span className="comparison-bar" aria-hidden="true"><span style={{width:`${100 * cell.amount / max}%`}} /></span>}
                    <details className="analysis-reading"><summary>{products[index]?.source ? 'Catalogue evidence' : 'Label evidence'}</summary><Evidence catalogue={!!products[index]?.source} sources={cell.sources} /></details>
                  </> : disputed?.length ? <details className="analysis-reading"><summary>Conflicting readings</summary><Evidence catalogue={!!products[index]?.source} sources={disputed} /></details>
                    : <span className="muted">Not available on this basis</span>}
                </td>;
              })}</tr>;
            })}</tbody>
          </table>
        </div>
      </> : <p className="muted mt-2">There are no usable nutrition readings for the available bases.</p>}
      {products.map(({ id, result, source }) => <details className="comparison-original" key={id}>
        <summary>{productIdentity(result).name} · Original nutritional readings</summary>
        <ul className="row-list">
          {nutrientView(result.nutrients,'printed').map((entry, index) => (
            <li key={index}><div><strong>{entry.normalizedName ?? cleanNutrientName(entry.originalName)}</strong>
              {entry.value !== null && <p>{entry.printedValue} {entry.unit}{entry.basis && ` · ${entry.basis}`}</p>}
              {entry.rda && <p>Printed percentage: {entry.rda.printedValue.replace(/%$/, '')}% · {entry.rda.heading}</p>}
              <Evidence catalogue={!!source} sources={entry.sources} />
            </div></li>
          ))}
          {result.nutrientConflicts.map(({ sources }, index) => <li key={`conflict:${index}`}><div><strong>Conflicting reading · {sources[0]?.originalName}</strong><Evidence catalogue={!!source} sources={sources} /></div></li>)}
        </ul>
      </details>)}
    </Panel>
    <Panel className="comparison-panel">
      <h2>Ingredients, allergens and package warnings</h2>
      <p className="muted mt-1">Shared ingredients are recognized in every available list. Ingredients shown on just one label may be present in others with incomplete readings. Additive count does not determine healthfulness.</p>
      <div className="comparison-grid mt-3">
        {comparison.products.map((item,index) => (
          <div className="comparison-safety" key={item.id}>
            <h3>{item.name}</h3>
            <div className="summary-safety mt-2">
              <ShieldAlert size={18} aria-hidden="true" />
              <div>
                {item.warnings.length ? item.warnings.map((reading) => <details className="analysis-reading" key={`${reading.field}:${reading.value}:${reading.basis}`}>
                  <summary><strong>{fieldLabels[reading.field]}</strong> · {reading.value}</summary><Evidence catalogue={!!item.product.source} sources={reading.sources} />
                </details>) : <p>No allergen or manufacturer warning text was read.</p>}
                {item.product.result.conflicts.filter(({ field }) => ['warnings','declared_allergens','precautionary_allergens'].includes(field)).map(({ field, sources }, index) =>
                  <details className="analysis-reading" key={`warning:${index}`}><summary>Conflicting {fieldLabels[field].toLowerCase()}</summary><Evidence catalogue={!!item.product.source} sources={sources} /></details>)}
                {!item.warnings.some(({field})=>field==='declared_allergens') && <p>Allergens were not fully assessed. Check the original package.</p>}
              </div>
            </div>
            {!!profile?.allergies.length && <PersonalAllergenAlerts catalogue={!!item.product.source} result={item.allergy} allergies={profile.allergies} limited={item.product.result.issues.length > 0} />}
            <details className="comparison-original">
              <summary>Compare ingredient lists</summary>
              {ingredients[index]?.length ? <ul className="comparison-ingredient-list">{ingredients[index]?.map(({printed,code,info,shared,sources}) => (
                <li key={`${printed}:${code ?? ''}`}><details className="analysis-reading">
                  <summary>{info?.name ?? printed} · {shared ? 'Shared' : 'Not seen on every label'}</summary>
                  {info && <>
                    <p><strong>{info.concern}</strong> · {info.consideration}</p>
                    {info.references.map(({title,url}) => <a className="text-link block" href={url} key={url} target="_blank" rel="noreferrer">{title}</a>)}
                  </>}
                  <Evidence catalogue={!!item.product.source} sources={sources} />
                </details></li>
              ))}</ul> : <p className="muted">No readable ingredient list.</p>}
            </details>
          </div>
        ))}
      </div>
    </Panel>
    <Panel className="comparison-panel">
      <h2>{profile ? `Match for ${profile.name}` : 'Match Scores'}</h2>
      <p className="muted mt-1">Scores describe nutrition preferences. Allergen and manufacturer warnings take priority.</p>
      <div className="comparison-grid mt-3">
        {comparison.products.map(({id,name,product,score: comparable}) => {
          const standalone = comparable?.status === 'scored' ? undefined : foodLensMatch(product.result, profile?.goals ?? []);
          const score = standalone?.status === 'scored' ? standalone : comparable ?? standalone;
          const differentBasis = standalone?.status === 'scored' && standalone.basis !== basis;
          const ring = scoreRing(score?.score ?? null);
          return <div className="comparison-score" key={id}>
            <div className="match-score-ring" aria-hidden="true" data-tone={ring.tone}>
              <svg viewBox="0 0 76 76" aria-hidden="true"><circle className="match-ring-track" cx="38" cy="38" r="34" />
                <circle className="match-ring-value" cx="38" cy="38" r="34" pathLength="100" strokeDasharray="100"
                  strokeDashoffset={ring.offset} transform="rotate(-90 38 38)" /></svg><span>{score?.score ?? '—'}</span>
            </div>
            <div><h3>{name}</h3>
              {score ? <><p>{score.status === 'scored' ? <>{score.score}/100 · {nutritionViews[score.basis]}{score.provisional ? ' · Provisional' : ''}</> : score.reason}</p>
                <p className="muted">{score.completeness.percent}% data completeness</p>
                {differentBasis && <p className="muted">This score uses a different basis and does not enter the recommendation.</p>}
                {score.unassessedGoals.length > 0 && <p className="muted">Could not assess: {score.unassessedGoals.map((goal) => goalLabels[goal]).join(', ')}</p>}
              </> : <p className="muted">No usable comparison basis.</p>}
            </div>
          </div>;
        })}
      </div>
      <div className="comparison-recommendation" aria-live="polite">
        <h3>{comparison.preferred ? `Better match: ${comparison.preferred.name}` : 'No overall recommendation'}</h3>
        <p>{comparison.reason}</p>
        {!!comparison.reasons?.length && <ul>
          {comparison.reasons.map((item) => <li key={item.label}>{item.label}: {amount(item.amount)} {item.unit} versus {amount(item.other)} {item.unit} in {comparison.runnerUp?.name}, a closer fit for this profile.</li>)}
        </ul>}
      </div>
    </Panel>
  </>;
}
