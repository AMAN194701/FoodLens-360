import { useLanguage } from '../features/i18n/LanguageProvider';
import { LogAction } from '../features/nutrition/LogAction';
import { HistoryAction } from '../features/cloud/HistoryActions';
import { useAuth } from '../features/cloud/AuthProvider';
import { comparisonBasisKey } from '../features/cloud/datasets';
import { workspaceKey } from '../features/cloud/policy';
import { savedPreference,savePreference } from '../components/appearance';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, Plus } from 'lucide-react';
import { PageHeading, Panel } from '../components/ui';
import { Select } from '../components/Select';
import { ClaimComparison } from '../features/claims/ClaimVerification';
import { AddToBasket } from '../features/basket/AddToBasket';
import { CapturePanel } from '../features/scanner/CapturePanel';
import { ProfileSelector } from '../features/profiles/ProfileSelector';
import { useProfiles } from '../features/profiles/ProfileProvider';
import { useComparison } from '../features/comparison/ComparisonProvider';
import { SaveForComparison } from '../features/comparison/SaveForComparison';
import { comparisonBases, comparisonPrice, productIdentity } from '../features/comparison/compare';
import { ComparisonDetails, formatAmount } from '../features/comparison/ComparisonDetails';
import { currencies, isPurchase, maxProducts } from '../features/comparison/store';
import type { ComparisonProduct, Currency, Purchase } from '../features/comparison/store';
import type { ScoreBasis } from '../features/profiles/match-score';

import { SourceCredit } from '../features/alternatives/Alternatives';

type Editor = { replace?: string };
const money = (value: number, currency: Currency) => new Intl.NumberFormat('en', { style:'currency',currency }).format(value);

export function Comparison() {
  const {t:uiText}=useLanguage();
  const { products, change, storageUnavailable } = useComparison();
  const { activeProfile } = useProfiles();
  const [editor,setEditor] = useState<Editor>();
  const {owner}=useAuth();
  const basisKey=workspaceKey(comparisonBasisKey,owner);
  const [chosen,setBasis] = useState<ScoreBasis>(()=>savedPreference(basisKey) as ScoreBasis);
  function chooseBasis(value:ScoreBasis) {setBasis(value);savePreference(basisKey,value);}
  const [editingPrice,setEditingPrice] = useState<string>();
  const options = comparisonBases(products);
  const basis = chosen && options.includes(chosen) ? chosen : options[0];

  return <>
    <PageHeading title={uiText("Product Comparison")}>{uiText("Compare two to four packaged foods using scanned labels and attributed catalogue records.")}</PageHeading>
    <Panel className="comparison-panel">
      <div className="comparison-toolbar">
        <ProfileSelector manageLink />
        <div className="flex flex-wrap gap-2">
          <button className="button primary" type="button" disabled={!!editor || products.length >= maxProducts} onClick={() => setEditor({})}>
            <Plus size={18} aria-hidden="true" /> Add product
          </button>
          {!!products.length && <button className="button secondary" type="button" onClick={() => { change({type:'clear'}); setEditor(undefined); setEditingPrice(undefined); }}>{uiText("Clear comparison")}</button>}
        </div>
      </div>
      <p className="muted mt-2">{products.length} of {maxProducts} products saved in this browser. Use the front of each pack as its first photo. You can also add a result from the <Link to="/scanner" className="text-link">{uiText("Food Scanner")}</Link>.</p>
      {storageUnavailable && <p role="status">{uiText("Browser storage is unavailable. The last saved comparison is still shown when available.")}</p>}
    </Panel>
    {editor && <section className="comparison-panel" aria-label="Scan a product for comparison">
      <div className="comparison-toolbar mb-3"><h2>{editor.replace ? 'Scan a replacement' : 'Scan a product'}</h2>
        <button className="button secondary" type="button" onClick={() => setEditor(undefined)}>Close scan</button></div>
      <CapturePanel showProfile={false} scanAction={(scan, files) => <SaveForComparison scan={scan} files={files} replace={editor.replace} onSaved={() => setEditor(undefined)} />} />
    </section>}
    {!!products.length && <section className="comparison-grid comparison-panel" aria-label="Saved comparison products">
      {products.map((product) => {
        const {id,result} = product;
        const {name,brand,variant,category} = productIdentity(result);
        return <Panel key={id} className="comparison-product">
          {(product.source?.image || product.thumbnail) ? <img className="comparison-photo" src={product.source?.image ?? product.thumbnail} alt="" referrerPolicy="no-referrer" /> :
            <span className="comparison-photo" aria-hidden="true"><Package size={24} /></span>}
          <h2>{name}</h2>
          <p className="muted">{[brand,variant,category].filter(Boolean).join(' · ') || 'Product category unavailable'}</p>
          {product.source && <SourceCredit product={product} />}
          <div className="mt-2 flex flex-wrap gap-2">
            {product.source ? <button type="button" className="button secondary" disabled={!!editor || products.length >= maxProducts} onClick={() => setEditor({})}>Scan actual package</button> : <button type="button" className="button secondary" aria-label={`Rescan or replace ${name}`} disabled={!!editor}
              onClick={() => setEditor({replace:id})}>Rescan or replace</button>}
            <AddToBasket product={product} />
            <LogAction product={product} />
            <button type="button" className="button secondary" aria-label={`Remove ${name}`} onClick={() => {
              change({type:'remove',id});
              if (editor?.replace === id) setEditor(undefined);
            }}>{uiText("Remove")}</button>
          </div>
          <HistoryAction product={product} />
          <Price product={product} editing={editingPrice === id} edit={() => setEditingPrice(id)} onSave={(purchase) => {
            if (change({ type:'price',id,purchase })) setEditingPrice(undefined);
          }} onCancel={() => setEditingPrice(undefined)} />
        </Panel>;
      })}
    </section>}
    {products.length >= 2 ? <>
      <ComparisonDetails products={products} basis={basis} options={options} chooseBasis={chooseBasis} profile={activeProfile} />
      <ClaimComparison products={products} />
    </>
      : <p className="muted mt-4">Add {products.length === 0 ? 'at least two products' : 'one more product'} to see the comparison.</p>}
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
    <label className="field-label">Amount<input className="field" type="number" required min="0" step="0.01" value={value}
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
