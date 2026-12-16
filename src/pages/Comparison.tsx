import { useLanguage } from '../features/i18n/LanguageProvider';
import { languages, languageFrom } from '../features/i18n/locale';
import { HistoryAction } from '../features/cloud/HistoryActions';
import { useAuth } from '../features/cloud/AuthProvider';
import { comparisonBasisKey } from '../features/cloud/datasets';
import { workspaceKey } from '../features/cloud/policy';
import { savedPreference,savePreference } from '../components/appearance';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, Plus, Scale } from 'lucide-react';
import { EmptyState, PageHeading, Panel, StatusPill } from '../components/ui';
import { Select } from '../components/Select';
import { CapturePanel } from '../features/scanner/CapturePanel';
import { ManualLabelForm } from '../features/scanner/ManualLabelForm';
import { ResultSafety } from '../features/scanner/ResultSafety';
import { ProfileSelector } from '../features/profiles/ProfileSelector';
import { AskCoach } from '../features/coach/handoff';
import { useProfiles } from '../features/profiles/ProfileProvider';
import { labelMatch } from '../features/profiles/manual-score';
import { useComparison } from '../features/comparison/ComparisonProvider';
import { SaveForComparison } from '../features/comparison/SaveForComparison';
import { comparisonBases, comparisonPrice, productIdentity } from '../features/comparison/compare';
import { ComparisonDetails, formatAmount } from '../features/comparison/ComparisonDetails';
import { currencies, isPurchase, maxProducts } from '../features/comparison/store';
import type { ComparisonProduct, Currency, Purchase } from '../features/comparison/store';
import type { ScoreBasis } from '../features/profiles/match-score';
import type { ManualAnalysis } from '../../shared/packaged-food';

import { SourceCredit } from '../features/alternatives/Alternatives';

type Editor = { replace?: string; manual?: 'entry' | 'save-failed' };
const money = (value: number, currency: Currency) => new Intl.NumberFormat('en', { style:'currency',currency }).format(value);

export function Comparison() {
  const {t:uiText, language, select}=useLanguage();
  const { products, change, storageUnavailable } = useComparison();
  const { activeProfile } = useProfiles();
  const [editor,setEditor] = useState<Editor>();
  const manualForm = useRef<HTMLDivElement>(null);
  const manualAction = useRef<HTMLButtonElement>(null);
  const {owner}=useAuth();
  const basisKey=workspaceKey(comparisonBasisKey,owner);
  const [chosen,setBasis] = useState<ScoreBasis>(()=>savedPreference(basisKey) as ScoreBasis);
  function chooseBasis(value:ScoreBasis) {setBasis(value);savePreference(basisKey,value);}
  const [editingPrice,setEditingPrice] = useState<string>();
  const options = comparisonBases(products);
  const basis = chosen && options.includes(chosen) ? chosen : options[0];

  function saveManual(result: ManualAnalysis) {
    const id = globalThis.crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint32Array(4))].join('-');
    if (change({ type: 'save', product: { id, result, photoCount: 0 } })) setEditor(undefined);
    else setEditor({ manual: 'save-failed' });
  }

  return <>
    <PageHeading
      icon={Scale}
      label="Product Comparison"
      title={uiText("Which one is better?")}
      actions={<>
        <Select aria-label={uiText("Language")} value={language} onChange={(event) => select(languageFrom(event.target.value))}>
          {Object.entries(languages).map(([key,name]) => <option key={key} value={key} lang={key}>{name}</option>)}
        </Select>
        <button className="button primary" type="button" disabled={!!editor || products.length >= maxProducts} onClick={() => setEditor({})}>
          <Plus size={18} aria-hidden="true" /> {uiText('Add product')}
        </button>
        {!!products.length && <button className="button secondary" type="button" onClick={() => { change({type:'clear'}); setEditor(undefined); setEditingPrice(undefined); }}>{uiText("Clear comparison")}</button>}
      </>}
    >
      {uiText("Put up to four packets side by side.")}
    </PageHeading>
    <Panel className="comparison-panel">
      <div className="comparison-toolbar">
        <ProfileSelector manageLink />
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill role="status" tone={products.length >= 2 ? 'good' : 'neutral'}>{uiText('{count} of {max} products', { count: products.length, max: maxProducts })}</StatusPill>
          <Link to="/scanner" className="text-link text-sm">{uiText("Open Food Scanner")}</Link>
        </div>
      </div>
      {storageUnavailable && <p role="status" className="muted mt-2">{uiText("Browser storage is unavailable. The last saved comparison is still shown when available.")}</p>}
    </Panel>
    {editor && <Panel className="comparison-panel"><section aria-label={uiText('Scan a product for comparison')}>
      <div hidden={!!editor.manual}>
        <div className="comparison-toolbar mb-3"><h2>{uiText(editor.replace ? 'Scan a replacement' : 'Scan a product')}</h2>
          <button className="button secondary" type="button" onClick={() => setEditor(undefined)}>{uiText('Close scan')}</button></div>
        <CapturePanel showProfile={false}
          manualAction={!editor.replace && <button className="button secondary" type="button" ref={manualAction} onClick={() => {
            setEditor({ manual: 'entry' });
            requestAnimationFrame(() => manualForm.current?.focus());
          }}>{uiText('Enter label values')}</button>}
          scanAction={(scan, files) => <SaveForComparison scan={scan} files={files} replace={editor.replace} onSaved={() => setEditor(undefined)} />} />
      </div>
      {editor.manual && <div ref={manualForm} tabIndex={-1}>
        <ManualLabelForm onAnalyze={saveManual} onExit={() => {
          setEditor({});
          requestAnimationFrame(() => manualAction.current?.focus());
        }} />
        {editor.manual === 'save-failed' && <p className="upload-errors mt-3" role="alert">{uiText('Could not save this product. Check browser storage and available comparison slots, then try again.')}</p>}
      </div>}
    </section></Panel>}
    {!!products.length && <section className="comparison-grid comparison-panel" aria-label="Saved comparison products">
      {products.map((product) => {
        const {id,result} = product;
        const {name,brand,variant,category} = productIdentity(result);
        const {pack,printed,purchase} = comparisonPrice(product);
        const match = labelMatch(result, activeProfile?.goals ?? []);
        const manual = result.source === 'manual';
        const missingNutrients = !result.nutrients.some((entry) => entry.value !== null);
        const incomplete = !manual && (missingNutrients || name === 'Unnamed product' || result.issues.length > 0);
        const price = purchase ?? printed;
        const metaLine = [pack ? `${pack.value} ${pack.unit}` : undefined, price ? money(price.amount, price.currency) : undefined]
          .filter(Boolean).join(' · ') || 'Pack size and price unavailable';
        return <Panel key={id} className="comparison-product comparison-product--compact">
          <div className="flex items-start gap-3">
            {(product.source?.image || product.thumbnail) ? <img className="comparison-photo" src={product.source?.image ?? product.thumbnail} alt="" referrerPolicy="no-referrer" /> :
              <span className="comparison-photo" aria-hidden="true"><Package size={24} /></span>}
            <div className="min-w-0 flex-1">
              <h2>{name}</h2>
              {manual && <p className="muted">{uiText('Manual entry')}</p>}
              {!manual && !product.source && <p className="muted">{uiText('AI-transcribed label. Check the original package.')}</p>}
              <p className="muted text-sm">{[brand,variant].filter(Boolean).join(' · ') || 'Brand unavailable'}</p>
              <p className="comparison-card-meta">{metaLine}</p>
              {match.status === 'scored' && <div className="mt-1"><StatusPill tone={manual ? 'warn' : match.score >= 70 ? 'good' : match.score >= 45 ? 'warn' : 'danger'}>Score {match.score}/100{manual && ` · ${uiText('Provisional')}`}</StatusPill></div>}
            </div>
          </div>
          {products.length === 1 && result.source === 'manual' && <ResultSafety result={result} />}
          <div className="comparison-card-actions">
            {product.source ? <button type="button" className="button secondary" disabled={!!editor || products.length >= maxProducts} onClick={() => setEditor({})}>Scan actual package</button> : <button type="button" className="button secondary" aria-label={`Rescan or replace ${name}`} disabled={!!editor}
              onClick={() => setEditor({replace:id})}>{uiText("Replace")}</button>}
            <button type="button" className="button secondary" aria-label={`Remove ${name}`} onClick={() => {
              change({type:'remove',id});
              if (editor?.replace === id) setEditor(undefined);
            }}>{uiText("Remove")}</button>
          </div>
          <details className="comparison-original comparison-card-more">
            <summary>{uiText("More details")}</summary>
            <div className="mt-2 grid gap-2">
              {(category || variant) && <p className="muted text-sm">{[variant,category].filter(Boolean).join(' · ')}</p>}
              {incomplete && <div><StatusPill tone="warn">Incomplete scan · {missingNutrients ? 'Nutrition missing' : name === 'Unnamed product' ? 'Name missing' : 'Check photo quality'}</StatusPill></div>}
              {product.source && <SourceCredit product={product} />}
              <Price product={product} editing={editingPrice === id} edit={() => setEditingPrice(id)} onSave={(purchase) => {
                if (change({ type:'price',id,purchase })) setEditingPrice(undefined);
              }} onCancel={() => setEditingPrice(undefined)} />
              <div className="flex flex-wrap gap-2">
                <AskCoach attachment={{ product }}>Ask the Nutrition Coach</AskCoach>
              </div>
              <HistoryAction product={product} />
            </div>
          </details>
        </Panel>;
      })}
    </section>}
    {products.length >= 2 ? <>
      <ComparisonDetails products={products} basis={basis} options={options} chooseBasis={chooseBasis} profile={activeProfile} />
    </> : (
      <EmptyState
        icon={Scale}
        title={products.length === 0 ? 'Compare up to four products' : 'Add one more product to compare'}
        description={`Add ${products.length === 0 ? 'at least two products' : 'one more product'} to see a quick summary with the better choice, key differences, and detailed readings on demand.`}
        actions={<Link to="/scanner" className="button secondary">{uiText("Open Food Scanner")}</Link>}
      />
    )}
  </>;
}

function Price({product,editing,edit,onSave,onCancel}: {product:ComparisonProduct;editing:boolean;edit:()=>void;onSave:(purchase?:Purchase)=>void;onCancel:()=>void}) {
  const {t:uiText}=useLanguage();
  const {printed,purchase,price,pack} = comparisonPrice(product);
  return <div className="comparison-price">
    <h3>{uiText("Price")}</h3>
    {printed ? <p>Printed MRP: {money(printed.amount,printed.currency)}
      {printed.per100 !== undefined && ` · ${money(printed.per100,printed.currency)} / 100 ${printed.unit}`}</p>
      : <p className="muted">{price ? `Printed MRP: ${price.value} ${price.unit} · Currency or amount unavailable for comparison` : 'Printed MRP unavailable'}</p>}
    {purchase && <p>Actual purchase price: {money(purchase.amount,purchase.currency)}
      {purchase.per100 !== undefined && ` · ${money(purchase.per100,purchase.currency)} / 100 ${purchase.unit}`}</p>}
    {pack && <p className="muted">Net quantity: {pack.value} {pack.unit}</p>}
    {((printed && printed.per100 === undefined) || (purchase && purchase.per100 === undefined)) &&
      <p className="muted">Price per 100 requires a reliable net weight or volume.</p>}
    {(price || pack) && <details className="analysis-reading"><summary>Price and quantity evidence</summary>
      {[price,pack].flatMap((reading) => reading?.sources ?? []).map(({photo,evidence},index) => <p className="muted" key={index}>{!product.source && `Photo ${photo} · `}{evidence}</p>)}
    </details>}
    {editing ? <PriceForm purchase={product.purchase} onSave={onSave} onCancel={onCancel} /> :
      <button className="text-link mt-2" type="button" onClick={edit}>{purchase ? 'Edit purchase price' : 'Enter purchase price'}</button>}
  </div>;
}

function PriceForm({purchase,onSave,onCancel}: {purchase?:Purchase;onSave:(purchase?:Purchase)=>void;onCancel:()=>void}) {
  const {t:uiText}=useLanguage();
  const [value,setValue] = useState(purchase ? String(purchase.amount) : '');
  const [currency,setCurrency] = useState<Currency>(purchase?.currency ?? 'INR');
  const next = { amount:Number(value),currency };
  return <form className="comparison-price-form" onSubmit={(event) => {
    event.preventDefault();
    if (value.trim() && isPurchase(next)) onSave(next);
  }}>
    <label className="field-label">Amount<input className="field" type="text" inputMode="decimal" required value={value}
      onChange={(event) => setValue(event.target.value)} placeholder={purchase ? formatAmount.format(purchase.amount) : undefined} /></label>
    <label className="field-label">{uiText("Currency")}<Select aria-label={uiText("Currency")} value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>
      {currencies.map((code) => <option key={code}>{code}</option>)}
    </Select></label>
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="button secondary">Save price</button>
      <button type="button" className="button secondary" onClick={onCancel}>{uiText("Cancel")}</button>
      {purchase && <button type="button" className="button secondary" onClick={() => onSave(undefined)}>Remove price</button>}
    </div>
  </form>;
}
