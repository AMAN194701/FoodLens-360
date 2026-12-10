import { useAuth } from '../cloud/AuthProvider';
import { workspaceKey } from '../cloud/policy';
import { historyKey,parseHistory } from '../cloud/history';
import { catalogueLifetime } from './catalogue-cache';
import { useLanguage } from '../i18n/LanguageProvider';
import { LogAction } from '../nutrition/LogAction';
import type { NutritionProfile } from '../profiles/profiles';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, Search } from 'lucide-react';
import { Panel } from '../../components/ui';
import { categoryPattern } from '../../../shared/catalogue';
import type { CatalogueItem } from '../../../shared/catalogue';
import { lookupCatalogue } from './catalogue-client';
import { AddToBasket } from '../basket/AddToBasket';
import { nutritionViews } from '../../../shared/result-view';
import { cleanNutrientName } from '../../../shared/nutrients';
import { fieldLabels } from '../../../shared/packaged-food';
import { ingredientInsights } from '../../../shared/ingredient-intelligence';
import { useProfiles } from '../profiles/ProfileProvider';
import { useComparison } from '../comparison/ComparisonProvider';
import { productIdentity } from '../comparison/compare';
import { maxProducts } from '../comparison/store';
import type { SuccessfulScan } from '../comparison/store';
import { inferredCategory, lookupBarcode, rankAlternatives } from './rank';
import type { Candidate } from './rank';

const label = (tag: string) => tag.replace(/^en:/,'').replaceAll('-',' ');
const format = new Intl.NumberFormat('en',{maximumSignificantDigits:4});
export const catalogueLicense = 'https://opendatacommons.org/licenses/odbl/1-0/';
const imageLicense = 'https://creativecommons.org/licenses/by-sa/3.0/';

export function SourceCredit({ product }: { product: Candidate }) {
  const {format}=useLanguage();
  const source = product.source;
  if (!source) return <p className="muted">FoodLens scan · Package photo evidence</p>;
  const date = (value:number) => format.date(new Date(value));
  return <p className="muted">
    <a className="underline" href={source.url} target="_blank" rel="noreferrer">Open Food Facts</a> · <a className="underline" href={catalogueLicense}>ODbL</a>
    {' · Retrieved '}{date(source.retrieved)}{source.modified !== undefined && ` · Updated ${date(source.modified)}`}
    {' · '}{source.india ? 'India catalogue tag' : 'Market unconfirmed'}
    {source.image && <> · Image: <a className="underline" href={source.url}>Open Food Facts contributors</a> · <a className="underline" href={imageLicense}>CC BY-SA 3.0</a></>}
  </p>;
}

export function Alternatives({ scan, profile }: { scan: SuccessfulScan; profile?:NutritionProfile|null }) {
  const {t:uiText}=useLanguage();
  const {owner}=useAuth();
  const [saved,setSaved]=useState<Candidate[]>([]);
  const defaultCategory = inferredCategory(scan);
  const code = lookupBarcode(scan);
  const [category,setCategory] = useState(defaultCategory);
  const [evaluated,setEvaluated] = useState('');
  const [identified,setIdentified] = useState<CatalogueItem>();
  const [external,setExternal] = useState<CatalogueItem[]>([]);
  const [loading,setLoading] = useState(false);
  const [message,setMessage] = useState('');
  const [limit,setLimit] = useState(3);
  const [cooldown,setCooldown] = useState(0);
  const active = useRef<AbortController>(undefined);
  useEffect(()=>()=>active.current?.abort(),[]);
  useEffect(()=>{
    if (!cooldown) return;
    const timer = window.setTimeout(()=>setCooldown(0),cooldown);
    return ()=>window.clearTimeout(timer);
  },[cooldown]);
  const {products,change} = useComparison();
  const {activeProfile} = useProfiles();
  const selectedProfile=profile===undefined?activeProfile:profile;
  const selected = category.trim().toLowerCase().replace(/\s+/g,'-').replace(/^(?!en:)/,'en:');
  const eligible = categoryPattern.test(selected) && selected.length <= 90;
  const ranked = evaluated ? rankAlternatives(scan,[...products.filter((item)=>!item.source || Date.now()-item.source.retrieved<catalogueLifetime),...saved,...external],evaluated,
    selectedProfile ?? {goals:['balanced'],allergies:[]}) : undefined;

  function update(next: string) {
    active.current?.abort();
    setCategory(next);
    setEvaluated('');
    setExternal([]);
    setLoading(false);
    setMessage('');
  }

  async function search() {
    if (!eligible && (!code || category.trim())) { setMessage('Enter an English Open Food Facts category, such as breakfast-cereals.'); return; }
    active.current?.abort();
    const requested = eligible ? selected : '';
    const controller = new AbortController();
    active.current = controller;
    setEvaluated(requested);
    try {setSaved(parseHistory(localStorage.getItem(workspaceKey(historyKey,owner))).map(({product})=>product)
      .filter((item)=>!item.source || Date.now()-item.source.retrieved<catalogueLifetime));} catch {setSaved([]);}
    setExternal([]);
    setLimit(3);
    setMessage('');
    setLoading(true);
    try {
      const {candidates,identified:matched,error,retryAfter} = await lookupCatalogue(requested,code,controller.signal);
      if (controller.signal.aborted) return;
      setExternal(candidates);
      if (matched) setIdentified(matched);
      if (retryAfter) setCooldown(retryAfter*1000);
      if (error) setMessage(error);
      else {
        if (!requested) setMessage(matched ? 'Review the barcode match, then choose the category that fits your package.'
          : 'No identity was confirmed by barcode. Confirm or enter the category printed on your package.');
      }
    } catch {
      if (!controller.signal.aborted) setMessage('Open Food Facts could not be reached. Saved scans can still be evaluated.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return <Panel className="comparison-panel" >
    <section aria-label={uiText("Better alternatives for you")}>
      <h2>{uiText("Better alternatives for you")}</h2>
      <p className="muted mt-1">Compare your saved scans and India-tagged catalogue records. An India tag does not confirm local stock. Only barcode and category are sent for lookup.</p>
      <form className="comparison-toolbar mt-3" onSubmit={(event)=>{event.preventDefault();void search();}}>
        <label className="field-label">{uiText("Comparable category")}<input className="field" value={category} maxLength={85} placeholder="e.g. biscuits" onChange={(event)=>update(event.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="button primary" disabled={loading || !!cooldown} type="submit"><Search size={17} aria-hidden="true" />{uiText("Find alternatives")}</button>
          {loading && <button className="button secondary" type="button" onClick={()=>{active.current?.abort();setLoading(false);}}>Cancel lookup</button>}
        </div>
      </form>
      <p className="muted mt-1">{defaultCategory ? 'Confirm or correct the category before searching.' : 'Choose the category that matches the package.'}
        {code && ' You can look up the printed barcode to find category suggestions.'}</p>
      {identified && <div className="comparison-original">
        <p>Catalogue barcode match: <a className="text-link" href={identified.source.url} target="_blank" rel="noreferrer">{productIdentity(identified.result).name}</a>.
          Verify the variant on your package before choosing a category.</p>
        <div className="flex flex-wrap gap-2 mt-2">{identified.source.categories.slice(-8).reverse().map((tag)=>
          <button className="button secondary" type="button" key={tag} onClick={()=>update(tag)}>{label(tag)}</button>)}</div>
      </div>}
      <p className="muted mt-2" role="status">{uiText(loading ? 'Checking the catalogue…' : message)}</p>
      {!loading && ranked && (ranked.items.length ? <>
        <div className="comparison-grid mt-3">{ranked.items.slice(0,limit).map(({product,score,completeness,basis,improvements,tradeoffs,ingredientTradeoffs})=>{
          const item = productIdentity(product.result);
          const image = product.source?.image ?? ('thumbnail' in product ? product.thumbnail : undefined);
          const added = products.some(({id})=>id===product.id);
          return <article className="panel comparison-product" key={product.id}>
            {image ? <img className="comparison-photo" src={image} alt="" loading="lazy" referrerPolicy="no-referrer" />
              : <span className="comparison-photo" aria-hidden="true"><Package size={22} /></span>}
            <h3 className="font-semibold">{item.name}</h3>
            <p className="muted">{[item.brand,item.variant].filter(Boolean).join(' · ')}</p>
            <p>Match Score {score}/100 · {nutritionViews[basis]} · {completeness}% evidence{completeness < 100 && ' · Provisional'}</p>
            <ul className="summary-points mt-2">{improvements.map((diff)=><li key={diff.id}>{difference(diff)}.</li>)}</ul>
            {!!(tradeoffs.length || ingredientTradeoffs.length) && <details className="comparison-original"><summary>Trade-offs</summary>
              <ul>{tradeoffs.map((diff)=><li key={diff.id}>{difference(diff)}.</li>)}
                {ingredientTradeoffs.map((entry)=><li key={entry}>Review {entry} in the ingredient list.</li>)}</ul></details>}
            <SourceCredit product={product} />
            {product.source && <p className="muted">Community catalogue record. Package details may differ. Verify the actual label and warnings before buying.</p>}
            <details className="comparison-original"><summary>View product details</summary><ProductDetails product={product} /></details>
            <div className="flex flex-wrap gap-2 mt-2">
              <button className="button secondary" type="button" disabled={added || products.length>=maxProducts} onClick={()=>{
                if ('photoCount' in product) change({type:'save',product});
                else change({type:'save',product:{...product,photoCount:1}});
              }}>{added ? 'In comparison' : 'Add to comparison'}</button>
              <AddToBasket product={'photoCount' in product ? product : {...product,photoCount:1}} />
              <LogAction product={'photoCount' in product ? product : {...product,photoCount:1}} profile={profile===null?'unassigned':profile?.id} />
              <Link to="/comparison" className="text-link">View comparison</Link>
            </div>
          </article>;
        })}</div>
        {limit < ranked.items.length && <button className="button secondary mt-3" type="button" onClick={()=>setLimit(limit+3)}>View More</button>}
      </> : <div className="comparison-original">
        <h3>{uiText("No sufficiently supported alternatives found.")}</h3>
        <p className="muted">Try comparing another scanned product, or review the category and search again.</p>
        <Link to="/comparison" className="text-link">Compare another scanned product</Link>
      </div>)}
      {!loading && ranked && !!Object.keys(ranked.rejected).length && <details className="comparison-original"><summary>Why some candidates were excluded</summary>
        <ul>{Object.entries(ranked.rejected).map(([reason,count])=><li key={reason}>{reason} · {count}</li>)}</ul></details>}
    </section>
  </Panel>;
}

function difference(diff: {delta:number;unit:string;label:string;percent?:number}) {
  return `${format.format(Math.abs(diff.delta))} ${diff.unit} ${diff.delta>0?'more':'less'} ${diff.label.toLowerCase()}${diff.percent===undefined?'':` (${format.format(diff.percent)}%)`}`;
}
function ProductDetails({product}:{product:Candidate}) {
  const info = ingredientInsights(product.result.readings);
  return <div className="comparison-evidence">
    <ul>{product.result.nutrients.map((entry,index)=><li key={index}>{entry.normalizedName ?? cleanNutrientName(entry.originalName)} ·
      {' '}{entry.printedValue ?? entry.rda?.printedValue} {entry.unit ?? (entry.rda ? '%' : '')} · {entry.basis}
      {product.source ? '' : ` · Photo ${entry.photo}`}<small className="block muted">{entry.evidence}</small></li>)}</ul>
    <ul>{product.result.readings.filter(({field})=>['ingredients','additives','declared_allergens','precautionary_allergens','warnings','package_weight','serving_size','preparation_instructions','barcode'].includes(field))
      .map((reading,index)=><li key={index}>{fieldLabels[reading.field]} · {reading.value} {reading.unit}
        <small className="block muted">{product.source ? '' : `Photo ${reading.photo} · `}{reading.evidence}</small></li>)}</ul>
    {!product.result.readings.some(({field})=>field==='declared_allergens') && <p>Allergen declaration unavailable.</p>}
    {!product.result.readings.some(({field})=>field==='precautionary_allergens') && <p>Cross-contact information unavailable.</p>}
    {info.filter(({info})=>info?.highlight).map(({info},index)=><p key={index}>{info?.consideration} {info?.references.slice(0,1).map(({title,url})=>
      <a className="underline" href={url} key={url}>{title}</a>)}</p>)}
  </div>;
}
