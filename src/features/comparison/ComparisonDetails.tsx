import { useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { AlertTriangle, CheckCircle2, ShieldAlert, Sparkles } from 'lucide-react';
import { Panel, StatusPill } from '../../components/ui';
import { Select } from '../../components/Select';
import { nutritionViews, nutrientView } from '../../../shared/result-view';
import { cleanNutrientName } from '../../../shared/nutrients';
import { fieldLabels } from '../../../shared/packaged-food';
import { classifyWarning } from '../../../shared/warnings';
import type { NutritionProfile } from '../profiles/profiles';
import { allergyLabels } from '../profiles/profiles';
import { matchAllLabelAllergens } from '../profiles/allergen-match';
import { PersonalAllergenAlerts } from '../profiles/PersonalAllergenAlerts';
import { foodLensMatch } from '../profiles/match-score';
import { presentManualScore } from '../profiles/manual-score';
import { manualAllergyMessage } from '../scanner/manual-label';
import type { ScoreBasis } from '../profiles/match-score';
import { assessClaims } from '../claims/verify';
import { ClaimComparison } from '../claims/ClaimVerification';
import {
  buildQuickComparison, compareIngredients, compareMatches, comparisonInsights, comparisonPrice,
  comparisonRows, productIdentity, summaryNutrientIds,
} from './compare';
import type { ComparisonProduct, Currency } from './store';

export const formatAmount = new Intl.NumberFormat('en', { maximumSignificantDigits: 5 });
const amount = (value: number) => formatAmount.format(value);
const money = (value: number, currency: Currency) => new Intl.NumberFormat('en', { style: 'currency', currency }).format(value);

type Row = ReturnType<typeof comparisonRows>[number];
type TabKey = 'key' | 'micro' | 'ingredients' | 'allergens' | 'claims' | 'price';

const directionById: Record<string, 'more' | 'less' | 'neutral'> = {
  protein: 'more', fibre: 'more', added_sugars: 'less', sodium: 'less', saturated_fat: 'less', sugars: 'less', energy: 'less',
  carbohydrates: 'neutral', fat: 'neutral',
};

const microIds = new Set([
  'calcium', 'iron', 'magnesium', 'potassium', 'zinc', 'iodine', 'selenium', 'phosphorus', 'copper',
  'manganese', 'chromium', 'molybdenum', 'chloride', 'biotin', 'folate', 'riboflavin', 'niacin',
  'thiamine', 'pantothenic_acid', 'vitamin_a', 'vitamin_c', 'vitamin_d', 'vitamin_d2', 'vitamin_d3',
  'vitamin_e', 'vitamin_k', 'vitamin_k1', 'vitamin_k2',
]);
const isMicroRow = (row: Row) => microIds.has(row.id) || /^vitamin_/.test(row.id);

function Evidence({ sources, catalogue }: { sources: { photo?: number; evidence: string; capture?: 'nutrition_recovery' }[]; catalogue?: boolean }) {
  const {t}=useLanguage();
  const lines = sources.map(({ photo, evidence, capture }) => {
    if (catalogue) return evidence;
    const prefix = photo === undefined ? t('Entered by you') : `Photo ${photo}`;
    return [prefix, capture && t('Read on a second AI pass. Check the package.'), evidence].filter(Boolean).join(' · ');
  });
  return <ul className="comparison-evidence muted">
    {[...new Set(lines)].map((line) => <li key={line}>{line}</li>)}
  </ul>;
}

function bestIndex(row: Row) {
  const direction = directionById[row.id] ?? 'neutral';
  if (direction === 'neutral') return undefined;
  const exact = row.cells.flatMap((cell, index) => cell?.operator === '=' ? [{ index, amount: cell.amount }] : []);
  if (exact.length < 2) return undefined;
  const sorted = [...exact].sort((a, b) => direction === 'less' ? a.amount - b.amount : b.amount - a.amount);
  return sorted[0]!.amount === sorted[1]!.amount ? undefined : sorted[0]!.index;
}

function differenceText(row: Row, products: ComparisonProduct[]) {
  const best = bestIndex(row);
  if (best === undefined) return <span className="muted">—</span>;
  const direction = directionById[row.id];
  const name = productIdentity(products[best]!.result).name;
  return <span className="comparison-diff comparison-diff--good">
    <span className="comparison-diff-dot" aria-hidden="true" />
    {direction === 'less' ? 'Lower' : 'Higher'} in {name}
  </span>;
}

function NutrientTable({ rows, products, categoriesMatch }: { rows: Row[]; products: ComparisonProduct[]; categoriesMatch: boolean }) {
  if (!rows.length) return <p className="muted mt-2">No usable readings in this category for the available bases.</p>;
  return <div className="comparison-table-wrap comparison-scroll" role="region" aria-label="Side-by-side nutrients" tabIndex={0}>
    <table className="data-table comparison-table">
      <thead><tr>
        <th scope="col">Nutrient</th>
        {products.map(({ id, result }) => <th scope="col" key={id}>{productIdentity(result).name}</th>)}
        <th scope="col">Difference</th>
      </tr></thead>
      <tbody>{rows.map((row) => {
        const { key, name, unit, cells, disputes } = row;
        const exact = cells.filter((cell) => cell?.operator === '=');
        const max = Math.max(0, ...exact.map((cell) => cell?.amount ?? 0));
        const best = bestIndex(row);
        return <tr key={key}>
          <th scope="row">{name}</th>
          {products.map(({ id, source }, index) => {
            const cell = cells[index];
            const disputed = disputes[index];
            return <td key={id} data-best={index === best || undefined}>
              {cell ? <>
                <strong>{cell.operator !== '=' ? cell.operator : ''}{amount(cell.amount)} {unit}</strong>
                {index === best && <span className="comparison-best-tag">Best here</span>}
                {cell.calculated && <small className="block muted">Converted</small>}
                {categoriesMatch && max > 0 && exact.length > 1 && cell.operator === '=' &&
                  <span className="comparison-bar" aria-hidden="true"><span style={{ width: `${100 * cell.amount / max}%` }} /></span>}
                <details className="analysis-reading"><summary>{source ? 'Catalogue evidence' : 'Label evidence'}</summary><Evidence catalogue={!!source} sources={cell.sources} /></details>
              </> : disputed?.length ? <details className="analysis-reading"><summary>Conflicting readings</summary><Evidence catalogue={!!source} sources={disputed} /></details>
                : <span className="muted">Not available</span>}
            </td>;
          })}
          <td>{differenceText(row, products)}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

function OriginalReadings({ products }: { products: ComparisonProduct[] }) {
  return <>
    {products.map(({ id, result, source }) => <details className="comparison-original" key={id}>
      <summary>{productIdentity(result).name} · Original nutritional readings</summary>
      <div className="comparison-scroll comparison-scroll--sm">
        <ul className="row-list">
          {nutrientView(result.nutrients, 'printed').map((entry, index) => (
            <li key={index}><div><strong>{entry.normalizedName ?? cleanNutrientName(entry.originalName)}</strong>
              {entry.value !== null && <p>{entry.printedValue} {entry.unit}{entry.basis && ` · ${entry.basis}`}</p>}
              {entry.rda && <p>Printed percentage: {entry.rda.printedValue.replace(/%$/, '')}% · {entry.rda.heading}</p>}
              <Evidence catalogue={!!source} sources={entry.sources} />
            </div></li>
          ))}
          {result.nutrientConflicts.map(({ sources }, index) => <li key={`conflict:${index}`}><div><strong>Conflicting reading · {sources[0]?.originalName}</strong><Evidence catalogue={!!source} sources={sources} /></div></li>)}
        </ul>
      </div>
    </details>)}
  </>;
}

export function ComparisonDetails({ products, basis, options, chooseBasis, profile }: {
  products: ComparisonProduct[]; basis?: ScoreBasis; options: ScoreBasis[];
  chooseBasis: (basis: ScoreBasis) => void; profile?: NutritionProfile;
}) {
  const { t: uiText } = useLanguage();
  const [tab, setTab] = useState<TabKey>('key');
  const [showAll, setShowAll] = useState(false);
  const hasManual = products.some(({ result }) => result.source === 'manual');
  const claimProducts = products.filter(({ result }) => result.source !== 'manual');
  const comparison = compareMatches(products, basis ?? 'hundred_g', profile);
  const quick = buildQuickComparison(products, basis, profile);
  const insights = comparisonInsights(products, basis, profile);
  const allRows = (basis ? comparisonRows(products, basis) : []).filter(({ cells, disputes }) =>
    cells.some(Boolean) || disputes.some((entry) => entry.length > 0));
  const keyRows = allRows.filter((row) => summaryNutrientIds.includes(row.id));
  const microRows = allRows.filter((row) => !summaryNutrientIds.includes(row.id) && isMicroRow(row));
  const keyTabRows = showAll ? allRows : keyRows;
  const ingredients = compareIngredients(products);
  const hasClaims = claimProducts.some((product) => !product.source && assessClaims(product.result, claimProducts).length > 0);
  const conflictNames = comparison.products.flatMap((item) => {
    const labels = [...item.allergy.declared, ...item.allergy.ingredients].map(({ allergy }) => allergyLabels[allergy]);
    return labels.length ? [`${item.name} — ${[...new Set(labels)].join(', ')}`] : [];
  });

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'key', label: uiText('Key nutrition') },
    { key: 'micro', label: uiText('Vitamins & minerals') },
    { key: 'ingredients', label: uiText('Ingredients & additives') },
    { key: 'allergens', label: uiText('Allergens & warnings') },
    ...(hasClaims ? [{ key: 'claims' as TabKey, label: uiText('Marketing claims') }] : []),
    { key: 'price', label: uiText('Price & value') },
  ];

  return <>
    <Panel className="comparison-panel comparison-summary" aria-live="polite">
      {quick.allergyWarning ? <>
        <div className="comparison-summary-banner comparison-summary-banner--danger" role="alert">
          <ShieldAlert size={22} aria-hidden="true" />
          <div>
            <h2>{uiText('Check allergy before choosing')}</h2>
            <p>{quick.caution}</p>
            {!!conflictNames.length && <p className="mt-1"><strong>{conflictNames.join(' · ')}</strong></p>}
          </div>
        </div>
      </> : quick.preferredName && !hasManual ? <>
        <div className="comparison-summary-head">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={22} aria-hidden="true" className="comparison-summary-icon--good" />
            <h2>{uiText('Better choice')}: {quick.preferredName}</h2>
          </div>
          <StatusPill tone="good">{uiText('Score')} {quick.preferredScore}/100</StatusPill>
        </div>
        {!!quick.reasons.length && <ul className="comparison-summary-reasons">
          {quick.reasons.slice(0, 4).map((reason) => <li key={reason.text}><span className="comparison-diff-dot comparison-diff-dot--good" aria-hidden="true" />{reason.text}</li>)}
        </ul>}
        {quick.tradeOff && <p className="comparison-summary-tradeoff"><AlertTriangle size={16} aria-hidden="true" /> <strong>{uiText('Trade-off:')}</strong> {quick.tradeOff.text}</p>}
        {quick.who && <p className="comparison-summary-who"><strong>{uiText("Who it's for:")}</strong> {quick.who}</p>}
        {quick.caution && <p className="comparison-summary-caution"><AlertTriangle size={16} aria-hidden="true" /> {quick.caution}</p>}
      </> : <>
        <div className="comparison-summary-head">
          <div className="flex items-center gap-2">
            <Sparkles size={20} aria-hidden="true" />
            <h2>{uiText('No clear winner')}</h2>
          </div>
        </div>
        <p className="mt-1">{hasManual ? uiText('Compare the entered amounts on the same basis.') : quick.reasons[0]?.text ?? comparison.reason}</p>
        {!hasManual && !!insights.length && <ul className="comparison-summary-reasons mt-2">
          {insights.slice(0, 3).map((line) => <li key={line}><span className="comparison-diff-dot comparison-diff-dot--warn" aria-hidden="true" />{line}</li>)}
        </ul>}
      </>}
    </Panel>

    <details className="comparison-details-accordion">
      <summary>{uiText('View detailed comparison')}</summary>
      <div className="comparison-details-body">
        <div className="comparison-detail-toolbar">
          <div className="comparison-score-strip" aria-label={uiText('Match Scores')}>
            {comparison.products.map(({ id, name, product, score: comparable }) => {
              const manual = product.result.source === 'manual';
              const standalone = manual || comparable?.status === 'scored' ? undefined : foodLensMatch(product.result, profile?.goals ?? []);
              const score = manual ? comparable && presentManualScore(comparable, profile?.goals ?? [])
                : standalone?.status === 'scored' ? standalone : comparable ?? standalone;
              return <span className="comparison-score-chip" key={id}>
                <strong>{name}</strong>
                {score?.status === 'scored'
                  ? <>{score.score}/100 · {nutritionViews[score.basis]}{score.provisional ? ` · ${uiText('Provisional')}` : ''} · {score.completeness.percent}%</>
                  : ` · ${uiText('Score unavailable')}`}
              </span>;
            })}
          </div>
          <label className="field-label">{uiText('Measurement basis')}
            <Select aria-label={uiText('Measurement basis')} disabled={!basis} value={basis ?? ''} onChange={(event) => chooseBasis(event.target.value as ScoreBasis)}>
              {!basis && <option value="">{uiText('No comparable basis')}</option>}
              {options.map((key) => <option key={key} value={key}>{nutritionViews[key]}</option>)}
            </Select>
          </label>
        </div>
        <p className="muted text-sm mt-1">{uiText('Serving comparison requires equal declared serving sizes. Longer bars indicate larger amounts, not better quality.')}</p>

        <div className="comparison-tabs" role="tablist" aria-label={uiText('Detailed comparison categories')}>
          {tabs.map(({ key, label }) => <button
            key={key} type="button" role="tab" id={`comparison-tab-${key}`} aria-selected={tab === key} aria-controls={`comparison-panel-${key}`}
            className="comparison-tab" data-active={tab === key || undefined} onClick={() => setTab(key)}
          >{label}</button>)}
        </div>

        <section role="tabpanel" id="comparison-panel-key" aria-labelledby="comparison-tab-key" hidden={tab !== 'key'}>
          <NutrientTable rows={keyTabRows} products={products} categoriesMatch={comparison.categoriesMatch} />
          {allRows.length > keyRows.length && <button type="button" className="text-link mt-2" onClick={() => setShowAll((value) => !value)} aria-expanded={showAll}>
            {showAll ? uiText('Show key nutrients only') : uiText('Show all nutrients')}
          </button>}
          <OriginalReadings products={products} />
        </section>

        <section role="tabpanel" id="comparison-panel-micro" aria-labelledby="comparison-tab-micro" hidden={tab !== 'micro'}>
          <NutrientTable rows={microRows} products={products} categoriesMatch={comparison.categoriesMatch} />
        </section>

        <section role="tabpanel" id="comparison-panel-ingredients" aria-labelledby="comparison-tab-ingredients" hidden={tab !== 'ingredients'}>
          <p className="muted mt-2">{uiText('Shared ingredients are recognized in every available list. Ingredients shown on just one label may be present in others with incomplete readings. Additive count does not determine healthfulness.')}</p>
          <div className="comparison-grid mt-3">
            {comparison.products.map((item, index) => <div className="comparison-safety" key={item.id}>
              <h3>{item.name}</h3>
              {ingredients[index]?.length ? <ul className="comparison-ingredient-list">{ingredients[index]?.map(({ printed, code, info, shared, sources }) => (
                <li key={`${printed}:${code ?? ''}`}><details className="analysis-reading">
                  <summary>{info?.name ?? printed} · {shared ? uiText('Shared') : uiText('Not seen on every label')}</summary>
                  {info && <>
                    <p><strong>{info.concern}</strong> · {info.consideration}</p>
                    {info.references.map(({ title, url }) => <a className="text-link block" href={url} key={url} target="_blank" rel="noreferrer">{title}</a>)}
                  </>}
                  <Evidence catalogue={!!item.product.source} sources={sources} />
                </details></li>
              ))}</ul> : <p className="muted">No readable ingredient list.</p>}
            </div>)}
          </div>
        </section>

        <section role="tabpanel" id="comparison-panel-allergens" aria-labelledby="comparison-tab-allergens" hidden={tab !== 'allergens'}>
          <div className="comparison-grid mt-3">
            {comparison.products.map((item) => (
              <div className="comparison-safety" key={item.id}>
                <h3>{item.name}</h3>
                <div className="summary-safety mt-2">
                  <ShieldAlert size={18} aria-hidden="true" />
                  <div>
                    {item.warnings.length ? item.warnings.map((reading) => <details className="analysis-reading" key={`${reading.field}:${reading.value}:${reading.basis}`}>
                      <summary><strong>{reading.field === 'warnings' ? classifyWarning(reading).label : fieldLabels[reading.field]}</strong> · {reading.value}</summary><Evidence catalogue={!!item.product.source} sources={reading.sources} />
                    </details>) : item.product.result.source !== 'manual' && <p>No allergen or manufacturer warning text was read.</p>}
                    {(() => {
                      const detected = matchAllLabelAllergens(item.product.result.readings).ingredients.filter(({ allergy }) =>
                        !item.warnings.some(({ field, value }) => field === 'declared_allergens' && value.toLowerCase().includes(allergy)));
                      return detected.length > 0 ? <p className="mt-1"><strong>Detected in ingredients:</strong> {detected.map(({ allergy }) => allergyLabels[allergy]).join(', ')}.</p> : null;
                    })()}
                    {item.product.result.conflicts.filter(({ field }) => ['warnings', 'declared_allergens', 'precautionary_allergens'].includes(field)).map(({ field, sources }, index) =>
                      <details className="analysis-reading" key={`warning:${index}`}><summary>Conflicting {fieldLabels[field].toLowerCase()}</summary><Evidence catalogue={!!item.product.source} sources={sources} /></details>)}
                    {item.product.result.source === 'manual' ? (() => {
                      const message = manualAllergyMessage(item.product.result, profile?.allergies.length ? item.allergy : undefined);
                      return message && <p>{uiText(message)}</p>;
                    })() : !item.warnings.some(({ field }) => field === 'declared_allergens') && <p>No separate allergen box was read. Check the original package.</p>}
                  </div>
                </div>
                {!!profile?.allergies.length && <PersonalAllergenAlerts catalogue={!!item.product.source} result={item.allergy} allergies={profile.allergies} limited={item.product.result.issues.length > 0} manual={item.product.result.source === 'manual'} />}
              </div>
            ))}
          </div>
        </section>

        {hasClaims && <section role="tabpanel" id="comparison-panel-claims" aria-labelledby="comparison-tab-claims" hidden={tab !== 'claims'}>
          <ClaimComparison products={claimProducts} />
        </section>}

        <section role="tabpanel" id="comparison-panel-price" aria-labelledby="comparison-tab-price" hidden={tab !== 'price'}>
          <div className="comparison-table-wrap comparison-scroll comparison-scroll--sm" role="region" aria-label={uiText('Price and value')} tabIndex={0}>
            <table className="data-table comparison-table">
              <thead><tr><th scope="col">Product</th><th scope="col">Pack</th><th scope="col">Printed MRP</th><th scope="col">Purchase price</th><th scope="col">Per 100</th></tr></thead>
              <tbody>
                {products.map((product) => {
                  const { id, result } = product;
                  const info = comparisonPrice(product);
                  const name = productIdentity(result).name;
                  return <tr key={id}>
                    <th scope="row">{name}</th>
                    <td>{info.pack ? `${info.pack.value} ${info.pack.unit}` : <span className="muted">Unavailable</span>}</td>
                    <td>{info.printed ? money(info.printed.amount, info.printed.currency) : <span className="muted">Unavailable</span>}</td>
                    <td>{info.purchase ? money(info.purchase.amount, info.purchase.currency) : <span className="muted">Not entered</span>}</td>
                    <td>{(info.purchase?.per100 ?? info.printed?.per100) !== undefined
                      ? `${money((info.purchase?.per100 ?? info.printed?.per100)!, (info.purchase ?? info.printed)!.currency)} / 100 ${(info.purchase ?? info.printed)!.unit}`
                      : <span className="muted">Needs pack size</span>}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
          <p className="muted text-sm mt-2">Printed MRP and purchase price are kept separate. Price per 100 uses one unambiguous pack size in a single currency.</p>
        </section>
      </div>
    </details>
  </>;
}
