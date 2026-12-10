import { useLanguage } from '../features/i18n/LanguageProvider';
import { AskCoach } from '../features/coach/handoff';
import { LogAction } from '../features/nutrition/LogAction';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, ShieldAlert } from 'lucide-react';
import { PageHeading, Panel } from '../components/ui';
import { Select } from '../components/Select';
import { CapturePanel } from '../features/scanner/CapturePanel';
import { useProfiles } from '../features/profiles/ProfileProvider';
import { useComparison } from '../features/comparison/ComparisonProvider';
import { productIdentity } from '../features/comparison/compare';
import { currencies } from '../features/comparison/store';
import type { ComparisonProduct, Currency } from '../features/comparison/store';
import { ClaimComparison } from '../features/claims/ClaimVerification';
import { lookupCatalogue } from '../features/alternatives/catalogue-client';
import { SourceCredit } from '../features/alternatives/Alternatives';
import { useBasket } from '../features/basket/BasketProvider';
import { AddToBasket, ScanBasketActions } from '../features/basket/AddToBasket';
import { BasketCost, BasketNutrition, BasketProposal, MoneyField, PrintedPrice, ProductEvidence, ProductThumb } from '../features/basket/BasketDetails';
import { categoryName, intendedProfiles, lineCategory, lineOptions, packageMeasure, proposedLines, safetyProblems } from '../features/basket/model';
import type { BasketOption, HouseholdProfile } from '../features/basket/model';
import { modeLabels } from '../features/basket/solver';
import type { Mode, Solution } from '../features/basket/solver';
import { maxLines, maxPackages, periods, priorities, toMinor } from '../features/basket/store';
import type { BasketItem, Priority } from '../features/basket/store';

function unique(products:ComparisonProduct[]) {
  const byId=new Map<string,ComparisonProduct>();
  for (const product of products) {
    const existing=byId.get(product.id);
    if (!existing || (!existing.purchase && product.purchase)) byId.set(product.id,product);
  }
  return [...byId.values()];
}
export function Basket() {
  const {t:uiText}=useLanguage();
  const {basket,change,unavailable}=useBasket();
  const {store,activeProfile}=useProfiles();
  const {products:comparison}=useComparison();
  const [adding,setAdding]=useState<'saved'|'capture'>();
  const [planName,setPlanName]=useState('');
  const [restoreVersion,setRestoreVersion]=useState(0);
  const [query,setQuery]=useState('');
  const [clear,setClear]=useState(false);
  const [selectedLine,setSelectedLine]=useState<string>();
  const [external,setExternal]=useState<ComparisonProduct[]>([]);
  const [catalogueMessage,setCatalogueMessage]=useState('');
  const [catalogueLoading,setCatalogueLoading]=useState(false);
  const [solution,setSolution]=useState<Solution<BasketOption>>();
  const [working,setWorking]=useState(false);
  const [solverMessage,setSolverMessage]=useState('');
  const request=useRef<AbortController>(undefined);
  const job=useRef<Worker>(undefined);
  const profiles=useMemo(()=>store.profiles.map(({id,name,goals,allergies,custom})=>({id,name,goals,allergies,custom})),[store.profiles]);
  const pool=useMemo(()=>unique([...basket.library,...comparison,...basket.items.map(({product})=>product),...external]),[basket.library,basket.items,comparison,external]);
  const selectable=pool.filter((product)=>{
    const {name,brand}=productIdentity(product.result);
    return `${name} ${brand??''}`.toLowerCase().includes(query.trim().toLowerCase());
  });
  const categories=[...new Set([...basket.items.map(lineCategory),...Object.keys(basket.caps)])].sort();
  const line=basket.items.find(({id})=>id===selectedLine);
  const choices=line&&!line.locked&&line.substitute?lineOptions(basket,line,profiles,pool):undefined;
  const proposal=solution&&solution.status!=='infeasible'?proposedLines(basket.items,solution.selected):[];
  useEffect(()=>{
    job.current?.terminate();
    job.current=undefined;
    setWorking(false);
    setSolution(undefined);
    return ()=>{job.current?.terminate();job.current=undefined;};
  },[basket,pool,profiles]);
  useEffect(()=>()=>request.current?.abort(),[]);

  function inspect(id:string) {
    request.current?.abort();
    setCatalogueLoading(false);
    setCatalogueMessage('');
    setSelectedLine(id===selectedLine?undefined:id);
  }
  async function discover(item:BasketItem) {
    const category=lineCategory(item);
    if (category==='uncategorized') {setCatalogueMessage('This product category is unclear. Save another scan of a comparable package to review.');return;}
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    setCatalogueLoading(true);
    setCatalogueMessage('');
    try {
      const result=await lookupCatalogue(category,'',controller.signal);
      if (controller.signal.aborted) return;
      setExternal((previous)=>unique([...result.candidates.map((item)=>({...item,photoCount:1})),...previous]).slice(0,36));
      setCatalogueMessage(result.error??`${result.candidates.length} catalogue records retrieved. Only eligible products are listed below. Catalogue entries do not confirm store stock.`);
    } catch {
      if (!controller.signal.aborted) setCatalogueMessage('The catalogue could not be reached. Saved scans remain available.');
    } finally { if (!controller.signal.aborted) setCatalogueLoading(false); }
  }
  function optimize() {
    job.current?.terminate();
    setWorking(true);
    setSolution(undefined);
    setSolverMessage('');
    try {
      const worker=new Worker(new URL('../features/basket/optimizer.worker.ts',import.meta.url),{type:'module'});
      job.current=worker;
      const dispose=()=>{
        worker.terminate();
        if (job.current===worker) {job.current=undefined;setWorking(false);}
      };
      worker.onmessage=(event:MessageEvent<Solution<BasketOption>>)=>{
        if (job.current===worker) setSolution(event.data);
        dispose();
      };
      worker.onerror=()=>{
        if (job.current===worker) setSolverMessage('Optimization could not finish. Your original basket is unchanged.');
        dispose();
      };
      window.setTimeout(()=>{
        if (job.current!==worker) return;
        setSolverMessage('The optimizer reached its time limit. Your original basket is unchanged.');
        dispose();
      },8000);
      worker.postMessage({basket:{...basket,library:[],undo:undefined,savedPlans:undefined},profiles,products:pool});
    } catch {setWorking(false);setSolverMessage('This browser could not start the optimizer. Your original basket is unchanged.');}
  }
  return <>
    <PageHeading title={uiText("Smart Grocery Basket")}>{uiText("Plan household purchases with scanned products, known prices, and comparable nutrition.")}</PageHeading>
    <div className="comparison-toolbar">
      <div className="flex flex-wrap gap-2">
        <button className="button primary" type="button" onClick={()=>setAdding(adding?undefined:'saved')} disabled={basket.items.length>=maxLines}>
          <Plus size={18} aria-hidden="true"/> Add Product</button>
        {basket.items.length>0 && !clear && <button className="button secondary" type="button" onClick={()=>setClear(true)}>Clear basket</button>}
        {basket.undo && <button className="button secondary" type="button" onClick={()=>{if (change({type:'restore'})) setSolverMessage('Original basket restored.');}}>Restore Original Basket</button>}
      </div>
      <p className="muted" role={unavailable?'alert':undefined}>{uiText(unavailable?'Browser storage is unavailable. The last saved basket is still shown when available.':'Basket and prices saved in this browser')}</p>
    </div>
    {clear && <div className="comparison-toolbar mt-2"><p>Clear this shopping list? Saved products stay available.</p><div className="flex gap-2">
      <button className="button secondary" type="button" onClick={()=>{if (change({type:'clear'})) {setClear(false);inspect('');}}}>Confirm clear</button>
      <button className="button secondary" type="button" onClick={()=>setClear(false)}>{uiText("Cancel")}</button>
    </div></div>}
    <details className="comparison-original"><summary>Save or restore a named basket</summary>
      <form className="comparison-toolbar mt-2" onSubmit={(event)=>{
        event.preventDefault();
        if (planName.trim() && change({type:'save-plan',title:planName})) {setPlanName('');setSolverMessage('Named basket saved.');}
      }}>
        <label className="field-label">Basket name<input className="field" value={planName} maxLength={60} required onChange={(event)=>setPlanName(event.target.value)}/></label>
        <button className="button secondary" type="submit" disabled={!basket.items.length}>Save basket</button>
      </form>
      {!!basket.savedPlans?.length && <ul className="row-list mt-2">{basket.savedPlans.map(({title,plan})=><li key={title}>
        <span>{title} · {plan.items.length} products</span><div className="flex flex-wrap gap-2">
          <button className="button secondary" type="button" onClick={()=>{if (change({type:'load-plan',title})) {inspect('');setRestoreVersion((number)=>number+1);setSolverMessage(`Restored ${title}.`);}}}>Restore {title}</button>
          <button className="text-link" type="button" onClick={()=>change({type:'delete-plan',title})}>Remove saved {title}</button>
        </div>
      </li>)}</ul>}
    </details>
    {adding && <Panel className="comparison-panel">
      <div className="comparison-toolbar"><h2>{uiText("Add products")}</h2><div className="flex flex-wrap gap-2">
        <button className="button secondary" type="button" onClick={()=>setAdding('saved')}>{uiText("Search saved products")}</button>
        <button className="button secondary" type="button" onClick={()=>setAdding('capture')}>Scan a package</button>
        <button className="button secondary" type="button" onClick={()=>setAdding(undefined)}>{uiText("Close")}</button>
      </div></div>
      {adding==='capture' ? <CapturePanel showProfile={false} scanAction={(scan,files)=><ScanBasketActions scan={scan} files={files} onAdded={()=>setAdding(undefined)}/>}/>
        : <><label className="field-label mt-3">Search by product or brand<input className="field" value={query} onChange={(event)=>setQuery(event.target.value)}/></label>
          {selectable.length?<ul className="row-list mt-2">{selectable.map((product)=><li key={product.id}>
            <div><strong>{productIdentity(product.result).name}</strong><p className="muted">{productIdentity(product.result).brand} · {product.source?'Catalogue':'Saved scan'}</p></div>
            <AddToBasket product={product}/>
          </li>)}</ul>:<p className="muted mt-2">No saved products match. Scan a package or add one from <Link to="/comparison" className="text-link">{uiText("Product Comparison")}</Link>.</p>}</>}
    </Panel>}
    <div className="basket-config-grid">
      <Panel className="comparison-panel">
        <h2>{uiText("Budget configuration")}</h2>
        <div className="basket-fields mt-3">
          <MoneyField key={`${basket.currency}:${restoreVersion}`} label={`Total grocery budget (${basket.currency})`} value={basket.budget} onChange={(budget)=>change({type:'settings',patch:{budget}})}/>
          <label className="field-label">{uiText("Currency")}<Select value={basket.currency} onChange={(event)=>change({type:'settings',patch:{currency:event.target.value as Currency,budget:undefined,caps:{}}})}>
            {currencies.map((code)=><option key={code}>{code}</option>)}</Select></label>
          <label className="field-label">Budget period<Select value={basket.period} onChange={(event)=>change({type:'settings',patch:{period:event.target.value as keyof typeof periods}})}>
            {Object.entries(periods).map(([key,value])=><option key={key} value={key}>{value}</option>)}</Select></label>
        </div>
        <p className="muted mt-2">Changing currency clears budget limits. Enter purchase prices in the selected currency.</p>
        {!!categories.length && <details className="comparison-original"><summary>Category spending limits</summary>
          <div className="basket-fields mt-3">{categories.map((category)=><MoneyField key={`${basket.currency}:${category}:${restoreVersion}`} label={`${categoryName(category)} limit`} value={basket.caps[category]} onChange={(value)=>{
            const caps={...basket.caps};
            if (value===undefined) delete caps[category]; else caps[category]=value;
            change({type:'settings',patch:{caps}});
          }}/>)}</div></details>}
      </Panel>
      <Panel className="comparison-panel">
        <h2>{uiText("Shopping profiles")}</h2>
        <div className="basket-fields mt-3">
          <label className="field-label">Shopping for<Select value={basket.shopping} onChange={(event)=>{
            const household=event.target.value==='household';
            const members=household?basket.members:basket.members.slice(0,1);
            change({type:'settings',patch:{shopping:household?'household':'individual',members:members.length?members:activeProfile?[activeProfile.id]:[]}});
          }}><option value="individual">Individual</option><option value="household">Household</option></Select></label>
          {basket.shopping==='individual'&&<label className="field-label">{uiText("Nutrition profile")}<Select value={basket.members[0]??''} onChange={(event)=>change({type:'settings',patch:{members:event.target.value?[event.target.value]:[]}})}>
            <option value="">No profile selected</option>{profiles.map((person)=><option value={person.id} key={person.id}>{person.name}</option>)}</Select></label>}
        </div>
        {basket.shopping==='household' && <fieldset className="basket-choices mt-3">
          <legend>Household members</legend>{profiles.map((person)=><label key={person.id}><input type="checkbox" checked={basket.members.includes(person.id)}
            onChange={(event)=>change({type:'settings',patch:{members:event.target.checked?[...basket.members,person.id]:basket.members.filter((id)=>id!==person.id)}})}/>{person.name}</label>)}
          {!profiles.length&&<p className="muted">Create a profile to plan for a household.</p>}
        </fieldset>}
        {basket.members.some((id)=>!profiles.some((profile)=>profile.id===id)) && <button className="text-link mt-2" type="button" onClick={()=>change({type:'settings',
          patch:{members:basket.members.filter((id)=>profiles.some((profile)=>profile.id===id))}})}>Remove deleted profiles from selection</button>}
        <p className="muted mt-2">Shared items use every selected member’s restrictions. Assign a product to specific consumers in its card.</p>
        <Link className="text-link" to="/profile">Manage profiles</Link>
      </Panel>
    </div>
    <BasketCost basket={basket}/>
    {basket.items.length ? <section className="comparison-panel" aria-label={uiText("Basket products")}>
      <h2>{uiText("Basket products")}</h2>
      <div className="basket-product-grid mt-3">
        {basket.items.map((item)=><BasketLine key={`${item.id}:${item.product.id}:${restoreVersion}`} item={item} profiles={profiles} selected={selectedLine===item.id}
          choose={()=>inspect(item.id)}/>)}
      </div>
    </section>:<Panel className="comparison-panel"><h2>{uiText("Your basket is empty")}</h2><p className="muted mt-2">Add a saved or newly scanned package to set its quantity and purchase price.</p></Panel>}
    {line && choices && <Panel className="comparison-panel">
      <div className="comparison-toolbar"><h2>Alternatives for {productIdentity(line.product.result).name}</h2>
        <button className="button secondary" type="button" disabled={catalogueLoading} onClick={()=>void discover(line)}>Search Open Food Facts</button></div>
      <p role="status" className="muted mt-2">{catalogueLoading?'Checking catalogue records…':catalogueMessage}</p>
      <div className="comparison-grid mt-3">
        {choices.unpriced.map((product)=><div className="basket-summary-card" key={product.id}>
          <h3>{productIdentity(product.result).name}</h3>
          <p className="muted">Nutrition-only suggestion until a purchase price is entered.</p><SourceCredit product={product}/>
          <Quote product={product} currency={basket.currency} save={(price)=>change({type:'save',product:{...product,purchase:{amount:price/100,currency:basket.currency}}})}/>
        </div>)}
        {choices.eligible.filter(({substitution})=>substitution).map(({product,quantity,cost})=><div className="basket-summary-card" key={product.id}>
          <h3>{productIdentity(product.result).name}</h3><p>{quantity} packs · {basket.currency} {(cost/100).toFixed(2)}</p><SourceCredit product={product}/>
          <Quote product={product} currency={basket.currency} save={(price)=>change({type:'save',product:{...product,purchase:{amount:price/100,currency:basket.currency}}})}/>
        </div>)}
      </div>
      {!choices.unpriced.length && !choices.eligible.some(({substitution})=>substitution) && <p className="muted">No alternatives meet the current evidence, safety, and quantity requirements.</p>}
    </Panel>}
    <BasketNutrition items={basket.items}/>
    <Panel className="comparison-panel">
      <h2>{uiText("Optimize your basket")}</h2>
      <div className="basket-fields mt-3">
        <label className="field-label">Optimization mode<Select value={basket.mode} onChange={(event)=>change({type:'settings',patch:{mode:event.target.value as Mode}})}>
          {Object.entries(modeLabels).map(([key,label])=><option value={key} key={key}>{label}</option>)}</Select></label>
        <label className="field-label">Shopping priority<Select value={basket.priority} onChange={(event)=>{
          const priority=event.target.value as Priority;
          change({type:'settings',patch:{priority,...(priority==='savings'?{mode:'savings' as const}:{})}});
        }}>{Object.entries(priorities).map(([key,label])=><option value={key} key={key}>{label}</option>)}</Select></label>
      </div>
      <p className="muted mt-2">Uses eligible saved products and retrieved catalogue alternatives. Prices come from your entries. Changing an input cancels the current run.</p>
      <p className="muted mt-2">{uiText("Savings mode also requires a supported nutrition improvement. A cheaper product with equivalent nutrition may be excluded.")}</p>
      <div className="flex flex-wrap gap-2 mt-3">
        <button className="button primary" type="button" disabled={working||!basket.items.length} onClick={optimize}>{uiText("Optimize Basket")}</button>
        {working && <button className="button secondary" type="button" onClick={()=>{job.current?.terminate();job.current=undefined;setWorking(false);setSolverMessage('Optimization cancelled.');}}>Cancel optimization</button>}
      </div>
      <p role="status" className="muted mt-2">{working?'Finding a feasible combination…':solverMessage}</p>
    </Panel>
    {solution && <BasketProposal solution={solution} basket={basket} lines={proposal} apply={()=>{
      if (change({type:'apply',items:proposal})) setSolverMessage('Applied the proposed basket. You can restore the original.');
    }}/>}
    {solution && solution.status !== 'infeasible' && <AskCoach attachment={{
      proposal: { original: basket, lines: proposal, status: solution.status, reasons: solution.selected.filter(({substitution})=>substitution).map(({reason})=>reason) },
    }}>Ask about this proposal</AskCoach>}
    <ClaimComparison products={basket.items.map(({product})=>product)}/>
  </>;
}

function Quote({product,currency,save}:{product:ComparisonProduct;currency:Currency;save:(amount:number)=>void}) {
  return <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event)=>{
    event.preventDefault();
    const input=new FormData(event.currentTarget).get('quote');
    const price=typeof input==='string'&&input.trim()?toMinor(Number(input)):undefined;
    if (price!==undefined) save(price);
  }}>
    <label className="field-label">Purchase price ({currency})<input className="field" name="quote" type="number" min="0" max="10000000000" step="0.01" required
      defaultValue={product.purchase?.amount}/></label>
    <button className="button secondary" type="submit">Save price</button>
  </form>;
}

function BasketLine({item,profiles,selected,choose}:{item:BasketItem;profiles:HouseholdProfile[];selected:boolean;choose:()=>void}) {
  const {t:uiText}=useLanguage();
  const {basket,change}=useBasket();
  const {product}=item;
  const name=productIdentity(product.result);
  const pack=packageMeasure(product);
  const {consumers,unresolved}=intendedProfiles(item,basket,profiles);
  const safety=safetyProblems(product,consumers);
  const set=(patch:Partial<BasketItem>)=>change({type:'update',id:item.id,patch});
  const purchase=product.purchase?.currency===basket.currency?toMinor(product.purchase.amount):undefined;
  return <Panel className="comparison-product">
    <ProductThumb product={product}/>
    <h3 className="font-semibold">{name.name}</h3>
    <p className="muted">{[name.brand,name.variant,categoryName(lineCategory(item))].filter(Boolean).join(' · ')} · {pack?`${pack.amount} ${pack.unit} per pack`:'Pack size unavailable'}</p>
    <div className="basket-fields mt-2">
      <label className="field-label">Packages<input className="field" type="number" min="1" max={maxPackages} step="1" value={item.quantity}
        onChange={(event)=>{const n=event.target.valueAsNumber;if (Number.isInteger(n)&&n>=1&&n<=maxPackages) set({quantity:n});}}/></label>
      <MoneyField key={basket.currency} label={`Purchase price per pack (${basket.currency})`} value={purchase}
        onChange={(price)=>change({type:'update',id:item.id,purchase:price===undefined?null:{amount:price/100,currency:basket.currency}})}/>
    </div>
    <PrintedPrice product={product}/>
    {purchase===undefined && product.purchase && <p className="muted">Saved price is in {product.purchase.currency}.</p>}
    <div className="basket-choices mt-2"><label><input type="checkbox" checked={item.locked} onChange={(event)=>set({locked:event.target.checked})}/>Lock product</label></div>
    {basket.shopping==='household' && <details className="comparison-original"><summary>People who will use this product</summary>
      <p className="muted mt-2">Clear individual assignments to share this item with the selected household.</p>
      <div className="basket-choices mt-2">{profiles.filter(({id})=>basket.members.includes(id)).map((person)=><label key={person.id}>
        <input type="checkbox" checked={item.members.includes(person.id)} onChange={(event)=>{
          const current=item.members.filter((id)=>basket.members.includes(id));
          set({members:event.target.checked?[...current,person.id]:current.filter((id)=>id!==person.id)});
        }}/>{person.name}</label>)}</div>
      {!!item.members.length && <button className="text-link mt-2" type="button" onClick={()=>set({members:[]})}>Share with household</button>}
    </details>}
    <p className="muted mt-2">{unresolved?'Review household assignments.':consumers.length?`Intended for ${consumers.map(({name})=>name).join(', ')}.`:'No nutrition profile selected for this product.'}</p>
    {!!safety.length && <div className="summary-safety mt-2"><ShieldAlert size={18} aria-hidden="true"/><div><strong>Needs safety review</strong>
      <ul>{safety.map((issue)=><li key={issue}>{issue}</li>)}</ul>
      {product.result.readings.filter(({field})=>field==='warnings').map(({value},index)=><p key={index}>{value}</p>)}
    </div></div>}
    <details className="comparison-original"><summary>Substitution preferences</summary>
      <div className="basket-choices mt-2">
        <label><input type="checkbox" disabled={item.locked} checked={item.substitute} onChange={(event)=>set({substitute:event.target.checked})}/>Allow replacement</label>
        <label><input type="checkbox" disabled={item.locked} checked={item.resize} onChange={(event)=>set({resize:event.target.checked})}/>Allow different pack sizes</label>
        <label><input type="checkbox" disabled={item.locked} checked={item.preferBrand} onChange={(event)=>set({preferBrand:event.target.checked})}/>Prefer this brand</label>
      </div>
      <div className="basket-fields mt-2">
        <label className="field-label">Minimum original-pack equivalent<input className="field" type="number" min="1" max={item.quantity} value={item.minimum}
          onChange={(event)=>{const n=event.target.valueAsNumber;if (Number.isInteger(n)&&n>=1&&n<=item.quantity) set({minimum:n});}}/></label>
        <label className="field-label">Maximum replacement packs<input className="field" type="number" min={1} max={maxPackages} value={item.maximum}
          onChange={(event)=>{const n=event.target.valueAsNumber;if (Number.isInteger(n)&&n>=1&&n<=maxPackages) set({maximum:n});}}/></label>
      </div>
    </details>
    <ProductEvidence product={product} consumers={consumers}/>
    <div className="flex flex-wrap gap-2 mt-2">
      <button className="button secondary" type="button" disabled={item.locked||!item.substitute} aria-expanded={selected} onClick={choose}>
        {selected?'Hide alternatives':'Review alternatives'}</button>
      <LogAction product={product}/>
      <button className="button secondary" type="button" aria-label={`Remove ${name.name} from basket`} onClick={()=>change({type:'remove',id:item.id})}>{uiText("Remove")}</button>
    </div>
  </Panel>;
}
