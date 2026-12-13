import { useLanguage } from '../features/i18n/LanguageProvider';
import { AskCoach } from '../features/coach/handoff';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, ShieldAlert, ShoppingBasket } from 'lucide-react';
import { EmptyState, PageHeading, Panel, StatusPill } from '../components/ui';
import { NumericField } from '../components/NumericField';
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
import { partitionWarnings } from '../../shared/warnings';
import { BasketCost, BasketNutrition, BasketProposal, MoneyField, PrintedPrice, ProductEvidence, ProductThumb, money } from '../features/basket/BasketDetails';
import { basketReadiness, categoryName, intendedProfiles, lineCategory, lineCost, lineOptions, packageMeasure, proposedLines, safetyProblems } from '../features/basket/model';
import type { BasketOption, HouseholdProfile } from '../features/basket/model';
import { modeLabels } from '../features/basket/solver';
import type { Mode, Solution } from '../features/basket/solver';
import { maxLines, maxPackages, periods, priorities, toMinor } from '../features/basket/store';
import type { Basket, BasketItem, Priority } from '../features/basket/store';

const goalChoices: {mode:Mode; priority:Priority; title:string; text:string}[] = [
  {mode:'savings', priority:'savings', title:'Save More Money', text:'Lowest-cost eligible swaps that still improve nutrition.'},
  {mode:'nutrition', priority:'profile', title:'Make Healthier Choices', text:'Prioritizes the biggest supported nutrition improvement within budget.'},
  {mode:'balanced', priority:'balanced', title:'Balance Health and Budget', text:'A mix of savings and nutrition improvements.'},
];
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
  const readiness=useMemo(()=>basketReadiness(basket,profiles,pool),[basket,profiles,pool]);
  const proposal=solution&&solution.status!=='infeasible'?proposedLines(basket.items,solution.selected):[];
  void proposal;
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
    <PageHeading
      title={uiText("Smart Grocery Basket")}
      actions={<>
        <button className="button primary" type="button" onClick={()=>setAdding(adding?undefined:'saved')} disabled={basket.items.length>=maxLines}>
          <Plus size={18} aria-hidden="true"/> Add Product</button>
        {basket.undo && <button className="button secondary" type="button" onClick={()=>{if (change({type:'restore'})) setSolverMessage('Original basket restored.');}}>Restore Original Basket</button>}
        {basket.items.length>0 && !clear && <button className="button secondary" type="button" onClick={()=>setClear(true)}>Clear basket</button>}
      </>}
    >
      {uiText("Set your budget, review your products, and find smarter swaps for your household.")}
    </PageHeading>
    <div className="comparison-toolbar mb-3">
      <StatusPill tone={unavailable ? 'warn' : 'neutral'} role={unavailable ? 'alert' : undefined}>{uiText(unavailable?'Browser storage is unavailable. The last saved basket is still shown when available.':'Basket and prices saved in this browser')}</StatusPill>
    </div>
    {clear && <Panel className="comparison-panel"><div className="comparison-toolbar"><p>Clear this shopping list? Saved products stay available.</p><div className="flex gap-2">
      <button className="button secondary" type="button" onClick={()=>{if (change({type:'clear'})) {setClear(false);inspect('');}}}>Confirm clear</button>
      <button className="button secondary" type="button" onClick={()=>setClear(false)}>{uiText("Cancel")}</button>
    </div></div></Panel>}
    <details className="comparison-original mb-4"><summary>Save or restore a named basket</summary>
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
        <button className="button secondary" type="button" aria-pressed={adding==='saved'} onClick={()=>setAdding('saved')}>{uiText("Search saved products")}</button>
        <button className="button secondary" type="button" aria-pressed={adding==='capture'} onClick={()=>setAdding('capture')}>Scan a package</button>
        <button className="button secondary" type="button" onClick={()=>setAdding(undefined)}>{uiText("Close")}</button>
      </div></div>
      {adding==='capture' ? <CapturePanel showProfile={false} scanAction={(scan,files)=><ScanBasketActions scan={scan} files={files} onAdded={()=>setAdding(undefined)}/>}/>
        : <><label className="field-label mt-3">Search by product or brand<input className="field" value={query} onChange={(event)=>setQuery(event.target.value)}/></label>
          {selectable.length?<ul className="row-list mt-2">{selectable.map((product)=><li key={product.id}>
            <div><strong>{productIdentity(product.result).name}</strong><p className="muted">{productIdentity(product.result).brand} · {product.source?'Catalogue':'Saved scan'}</p></div>
            <AddToBasket product={product}/>
          </li>)}</ul>:<p className="muted mt-2">No saved products match. Scan a package or add one from <Link to="/comparison" className="text-link">{uiText("Product Comparison")}</Link>.</p>}</>}
    </Panel>}
    <div className="basket-config-grid mb-4">
      <Panel className="comparison-panel mb-0">
        <h2>{uiText("Budget configuration")}</h2>
        <p className="muted text-sm mt-1">Optional spending cap in your selected currency.</p>
        <div className="basket-fields mt-3">
          <MoneyField key={`${basket.currency}:${restoreVersion}`} label={`Total grocery budget (${basket.currency})`} value={basket.budget} onChange={(budget)=>change({type:'settings',patch:{budget}})}/>
          <label className="field-label">{uiText("Currency")}<Select value={basket.currency} onChange={(event)=>change({type:'settings',patch:{currency:event.target.value as Currency,budget:undefined,caps:{}}})}>
            {currencies.map((code)=><option key={code}>{code}</option>)}</Select></label>
          <label className="field-label">Budget period<Select value={basket.period} onChange={(event)=>change({type:'settings',patch:{period:event.target.value as keyof typeof periods}})}>
            {Object.entries(periods).map(([key,value])=><option key={key} value={key}>{value}</option>)}</Select></label>
        </div>
        <p className="muted text-sm mt-2">Changing currency clears budget limits.</p>
        {!!categories.length && <details className="comparison-original"><summary>Category spending limits</summary>
          <div className="basket-fields mt-3">{categories.map((category)=><MoneyField key={`${basket.currency}:${category}:${restoreVersion}`} label={`${categoryName(category)} limit`} value={basket.caps[category]} onChange={(value)=>{
            const caps={...basket.caps};
            if (value===undefined) delete caps[category]; else caps[category]=value;
            change({type:'settings',patch:{caps}});
          }}/>)}</div></details>}
      </Panel>
      <Panel className="comparison-panel mb-0">
        <div className="section-header-row">
          <div>
            <h2>{uiText("Shopping profiles")}</h2>
            <p className="muted text-sm mt-1">Checks allergies and nutrition goals for who you are buying for.</p>
          </div>
          <Link className="text-link text-sm" to="/profile">Manage profiles</Link>
        </div>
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
          <legend className="text-sm font-medium mb-1">Household members</legend>{profiles.map((person)=><label key={person.id}><input type="checkbox" checked={basket.members.includes(person.id)}
            onChange={(event)=>change({type:'settings',patch:{members:event.target.checked?[...basket.members,person.id]:basket.members.filter((id)=>id!==person.id)}})}/>{person.name}</label>)}
          {!profiles.length&&<p className="muted">Create a profile to plan for a household.</p>}
        </fieldset>}
        {basket.members.some((id)=>!profiles.some((profile)=>profile.id===id)) && <button className="text-link mt-2" type="button" onClick={()=>change({type:'settings',
          patch:{members:basket.members.filter((id)=>profiles.some((profile)=>profile.id===id))}})}>Remove deleted profiles from selection</button>}
      </Panel>
    </div>
    <BasketCost basket={basket}/>
    {!!basket.items.length && <BasketOverview basket={basket} profiles={profiles}/>}
    {basket.items.length ? <section className="comparison-panel" aria-label={uiText("Basket products")}>
      <div className="section-header-row">
        <div>
          <h2>{uiText("Basket products")}</h2>
          <p className="muted text-sm mt-1">Adjust pack counts and purchase prices. Advanced controls and evidence sit inside each card.</p>
        </div>
      </div>
      <div className="basket-product-grid mt-3">
        {basket.items.map((item)=><BasketLine key={`${item.id}:${item.product.id}:${restoreVersion}`} item={item} profiles={profiles} selected={selectedLine===item.id}
          choose={()=>inspect(item.id)}/>)}
      </div>
    </section> : (
      <div className="mb-5">
        <EmptyState
          icon={ShoppingBasket}
          title={uiText("Your basket is empty")}
          description="Add a saved or newly scanned package to set its quantity and purchase price."
          actions={<button className="button secondary" type="button" onClick={()=>setAdding('saved')} disabled={basket.items.length>=maxLines}>{uiText("Search saved products")}</button>}
        />
      </div>
    )}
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
      <div className="section-header-row">
        <div>
          <h2>{uiText("Optimize your basket")}</h2>
          <p className="muted text-sm mt-1">Find eligible swaps within your budget, safety rules, and package limits.</p>
        </div>
        {!!basket.items.length && (
          <StatusPill tone={readiness.ready ? 'good' : 'warn'}>
            {readiness.ready ? 'Ready to optimize' : `${readiness.blockers.length} item(s) need attention`}
          </StatusPill>
        )}
      </div>
      <div className="planner-choice-grid mt-4" role="group" aria-label={uiText("Optimization goal")}>
        {goalChoices.map(({mode,priority,title,text})=>(
          <button key={mode} type="button" className="planner-choice-card" aria-pressed={basket.mode===mode}
            onClick={()=>change({type:'settings',patch:{mode,priority}})}>
            <strong>{uiText(title)}</strong><span>{uiText(text)}</span>
          </button>
        ))}
      </div>
      <p className="muted text-sm mt-2">{uiText("Savings mode also requires a supported nutrition improvement. A cheaper product with equivalent nutrition may be excluded.")}</p>
      <details className="comparison-original mt-3"><summary>{uiText("Advanced settings")}</summary>
        <div className="basket-fields mt-3">
          <label className="field-label">Optimization mode<Select value={basket.mode} onChange={(event)=>change({type:'settings',patch:{mode:event.target.value as Mode}})}>
            {Object.entries(modeLabels).map(([key,label])=><option value={key} key={key}>{label}</option>)}</Select></label>
          <label className="field-label">Shopping priority<Select value={basket.priority} onChange={(event)=>{
            const priority=event.target.value as Priority;
            change({type:'settings',patch:{priority,...(priority==='savings'?{mode:'savings' as const}:{})}});
          }}>{Object.entries(priorities).map(([key,label])=><option value={key} key={key}>{label}</option>)}</Select></label>
        </div>
      </details>
      {!!basket.items.length && (readiness.blockers.length > 0 || readiness.notices.length > 0) && (
        <div className="comparison-insight-box mt-3" aria-label="Pre-optimization readiness check">
          <p><strong>{readiness.ready ? 'Ready to optimize' : 'Before you optimize'}</strong></p>
          {readiness.blockers.length > 0 && <ul className="insight-reasons mt-1">{readiness.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>}
          {readiness.notices.length > 0 && <ul className="muted text-sm mt-1">{readiness.notices.map((notice) => <li key={notice}>{notice}</li>)}</ul>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 mt-4">
        <button className="button primary" type="button" disabled={working||!basket.items.length} onClick={optimize}>{uiText("Optimize Basket")}</button>
        {working && <button className="button secondary" type="button" onClick={()=>{job.current?.terminate();job.current=undefined;setWorking(false);setSolverMessage('Optimization cancelled.');}}>Cancel optimization</button>}
        <span role="status" className="muted text-sm">{working?'Finding a feasible combination…':solverMessage}</span>
      </div>
    </Panel>
    {solution && <BasketProposal solution={solution} basket={basket} apply={(items)=>{
      if (change({type:'apply',items})) setSolverMessage('Applied the proposed basket. You can restore the original.');
    }}/>}
    <ClaimComparison products={basket.items.map(({product})=>product)}/>
  </>;
}

function BasketOverview({basket,profiles}:{basket:Basket;profiles:HouseholdProfile[]}) {
  const {t:uiText}=useLanguage();
  const safetyIssues: string[] = [];
  let missingPrices = 0;
  let missingPacks = 0;
  let missingNutrition = 0;
  for (const item of basket.items) {
    const name = productIdentity(item.product.result).name;
    const {consumers} = intendedProfiles(item, basket, profiles);
    for (const issue of safetyProblems(item.product, consumers)) safetyIssues.push(`${name}: ${issue}`);
    if (lineCost(item.product, basket.currency, item.quantity) === undefined) missingPrices++;
    if (!packageMeasure(item.product, item.packOverride)) missingPacks++;
    if (!item.product.result.nutrients.length) missingNutrition++;
  }
  return <Panel className="comparison-panel">
    <h2>{uiText("Basket overview")}</h2>
    <p className="muted text-sm mt-1">{uiText("Only assessments supported by readable label evidence are shown. Missing information is never treated as safe or zero.")}</p>
    <ul className="insight-reasons mt-2">
      <li>{safetyIssues.length ? `${safetyIssues.length} ${uiText("product(s) need an allergy or label review")}` : uiText("No allergy or manufacturer conflicts found in readable label evidence")}</li>
      {missingPrices > 0 && <li>{missingPrices} {uiText("product(s) still need a purchase price before totals are complete")}</li>}
      {missingPacks > 0 && <li>{missingPacks} {uiText("product(s) still need a pack size for size-matched swaps")}</li>}
      {missingNutrition > 0 && <li>{missingNutrition} {uiText("product(s) have no readable nutrition amounts, so health swaps cannot be judged for them")}</li>}
    </ul>
    {!!safetyIssues.length && <ul className="insight-reasons mt-1">{safetyIssues.map((issue)=><li key={issue}>{issue}</li>)}</ul>}
  </Panel>;
}

function Quote({product,currency,save}:{product:ComparisonProduct;currency:Currency;save:(amount:number)=>void}) {
  return <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event)=>{
    event.preventDefault();
    const input=new FormData(event.currentTarget).get('quote');
    const price=typeof input==='string'&&input.trim()?toMinor(Number(input)):undefined;
    if (price!==undefined) save(price);
  }}>
    <label className="field-label">Purchase price ({currency})<input className="field" name="quote" type="text" inputMode="decimal" required
      defaultValue={product.purchase?.amount ?? ''}/></label>
    <button className="button secondary" type="submit">Save price</button>
  </form>;
}

function BasketLine({item,profiles,selected,choose}:{item:BasketItem;profiles:HouseholdProfile[];selected:boolean;choose:()=>void}) {
  const {t:uiText}=useLanguage();
  const {basket,change}=useBasket();
  const {product}=item;
  const name=productIdentity(product.result);
  const scannedPack=packageMeasure(product);
  const pack=packageMeasure(product, item.packOverride);
  const {consumers,unresolved}=intendedProfiles(item,basket,profiles);
  const safety=safetyProblems(product,consumers);
  const { safety: safetyWarnings, commercial: distributionNotices } = partitionWarnings(product.result.readings);
  const set=(patch:Partial<BasketItem>)=>change({type:'update',id:item.id,patch});
  const purchase=product.purchase?.currency===basket.currency?toMinor(product.purchase.amount):undefined;
  const totalCost=lineCost(product,basket.currency,item.quantity);
  const statusTone = safety.length > 0 ? 'danger' : purchase === undefined || !pack ? 'warn' : 'good';
  const statusText = safety.length > 0 ? 'Safety review' : item.locked ? 'Locked' : purchase === undefined ? 'Needs price' : !pack ? 'Needs pack size' : 'Ready';
  return <Panel className="comparison-product basket-card">
    <div className="basket-card-header">
      <ProductThumb product={product}/>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{name.name}</h3>
          <StatusPill tone={statusTone}>{statusText}</StatusPill>
        </div>
        <p className="muted text-sm">{[name.brand, categoryName(lineCategory(item))].filter(Boolean).join(' · ')}</p>
        <p className="muted text-sm">{pack?`${pack.amount} ${pack.unit} per pack`:'Pack size unavailable'}{item.packOverride && !scannedPack ? ' (entered manually)' : ''}</p>
      </div>
      <div className="basket-card-total">
        <span className="muted text-sm">Total cost</span>
        <strong>{totalCost!==undefined?money(totalCost,basket.currency):'Price needed'}</strong>
      </div>
    </div>
    <div className="basket-fields mt-3 card-divider">
      <div className="field-label">
        <label htmlFor={`qty-${item.id}`}>Packages</label>
        <div className="stepper-control">
          <button className="button secondary stepper-btn" type="button" aria-label={`Decrease ${name.name} quantity`}
            disabled={item.quantity<=1} onClick={()=>set({quantity:Math.max(1,item.quantity-1)})}>−</button>
          <NumericField id={`qty-${item.id}`} className="field stepper-input" integer clearable={false} required min={1} max={maxPackages} value={item.quantity}
            onValueChange={(n)=>{if (n!==undefined) set({quantity:n});}}/>
          <button className="button secondary stepper-btn" type="button" aria-label={`Increase ${name.name} quantity`}
            disabled={item.quantity>=maxPackages} onClick={()=>set({quantity:Math.min(maxPackages,item.quantity+1)})}>+</button>
        </div>
      </div>
      <MoneyField key={basket.currency} label={`Purchase price per pack (${basket.currency})`} value={purchase}
        onChange={(price)=>change({type:'update',id:item.id,purchase:price===undefined?null:{amount:price/100,currency:basket.currency}})}/>
    </div>
    {purchase===undefined && product.purchase && <p className="muted">Saved price is in {product.purchase.currency}.</p>}
    {!!safety.length && <div className="summary-safety mt-2"><ShieldAlert size={18} aria-hidden="true"/><div><strong>Needs safety review</strong>
      <ul>{safety.map((issue)=><li key={issue}>{issue}</li>)}</ul>
      {safetyWarnings.map(({reading},index)=><p key={index}>{reading.value}</p>)}
    </div></div>}
    <div className="accordion-group mt-3">
    {basket.shopping==='household' && <details className="comparison-original"><summary>People who will use this product ({consumers.length})</summary>
      <p className="muted mt-2">Clear individual assignments to share this item with the selected household.</p>
      <div className="basket-choices mt-2">{profiles.filter(({id})=>basket.members.includes(id)).map((person)=><label key={person.id}>
        <input type="checkbox" checked={item.members.includes(person.id)} onChange={(event)=>{
          const current=item.members.filter((id)=>basket.members.includes(id));
          set({members:event.target.checked?[...current,person.id]:current.filter((id)=>id!==person.id)});
        }}/>{person.name}</label>)}</div>
      {!!item.members.length && <button className="text-link mt-2" type="button" onClick={()=>set({members:[]})}>Share with household</button>}
      <p className="muted mt-2">{unresolved?'Review household assignments.':consumers.length?`Intended for ${consumers.map(({name})=>name).join(', ')}.`:'No nutrition profile selected for this product.'}</p>
    </details>}
    <details className="comparison-original"><summary>Substitution preferences</summary>
      <div className="basket-choices mt-2">
        <label><input type="checkbox" checked={item.locked} onChange={(event)=>set({locked:event.target.checked})}/>Lock product</label>
        <label><input type="checkbox" disabled={item.locked} checked={item.substitute} onChange={(event)=>set({substitute:event.target.checked})}/>Allow replacement</label>
        <label><input type="checkbox" disabled={item.locked} checked={item.resize} onChange={(event)=>set({resize:event.target.checked})}/>Allow different pack sizes</label>
        <label><input type="checkbox" disabled={item.locked} checked={item.preferBrand} onChange={(event)=>set({preferBrand:event.target.checked})}/>Prefer this brand</label>
      </div>
      <div className="basket-fields mt-2">
        <label className="field-label">Minimum original-pack equivalent<NumericField integer clearable={false} required min={1} max={item.quantity} value={item.minimum}
          onValueChange={(n)=>{if (n!==undefined) set({minimum:n});}}/></label>
        <label className="field-label">Maximum replacement packs<NumericField integer clearable={false} required min={1} max={maxPackages} value={item.maximum}
          onValueChange={(n)=>{if (n!==undefined) set({maximum:n});}}/></label>
      </div>
    </details>
    <details className="comparison-original"><summary>View details, nutrition &amp; evidence</summary>
      <div className="mt-2">
        <PrintedPrice product={product}/>
        {!scannedPack && <div className="basket-fields mt-2">
          <label className="field-label">Confirm pack size<NumericField allowDecimal min={0.1} max={100000}
            placeholder="e.g. 200" value={item.packOverride?.amount}
            onValueChange={(val)=>set({ packOverride: val !== undefined && val > 0 ? { amount: val, unit: item.packOverride?.unit ?? 'g' } : undefined })}/></label>
          <label className="field-label">Pack unit<Select value={item.packOverride?.unit ?? 'g'}
            onChange={(event)=>item.packOverride && set({ packOverride: { ...item.packOverride, unit: event.target.value === 'mL' ? 'mL' : 'g' } })}>
            <option value="g">g</option><option value="mL">mL</option></Select></label>
        </div>}
        {distributionNotices.map(({reading},index)=><p key={index} className="muted mt-1">Distribution / administrative notice (not nutritional): {reading.value}</p>)}
        <ProductEvidence product={product} consumers={consumers}/>
      </div>
    </details>
    </div>
    <div className="flex flex-wrap gap-2 mt-3">
      <button className="button secondary" type="button" disabled={item.locked||!item.substitute} aria-expanded={selected} onClick={choose}>
        {selected?'Hide alternatives':'Find Better Alternative'}</button>
      <AskCoach attachment={{ product }}>Ask Coach</AskCoach>
      <button className="button secondary" type="button" aria-label={`Remove ${name.name} from basket`} onClick={()=>change({type:'remove',id:item.id})}>{uiText("Remove")}</button>
    </div>
  </Panel>;
}
