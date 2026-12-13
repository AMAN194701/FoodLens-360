import { useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { Package } from 'lucide-react';
import { Panel, StatusPill } from '../../components/ui';
import { NumericField } from '../../components/NumericField';
import { comparisonPrice, productIdentity } from '../comparison/compare';
import type { ComparisonProduct, Currency } from '../comparison/store';
import { SourceCredit } from '../alternatives/Alternatives';
import { matchProfileAllergens } from '../profiles/allergen-match';
import { PersonalAllergenAlerts } from '../profiles/PersonalAllergenAlerts';
import { assessClaims } from '../claims/verify';
import { fieldLabels } from '../../../shared/packaged-food';
import { scoreRules } from '../profiles/match-score';
import { basketCost, basketNutrition, categoryName, proposalChanges, proposedLines } from './model';
import type { BasketOption, HouseholdProfile } from './model';
import type { Basket, BasketItem } from './store';
import type { Solution } from './solver';
import { toMinor } from './store';

export const quantityFormat=new Intl.NumberFormat('en',{maximumSignificantDigits:5});
const amount=(value:number)=>quantityFormat.format(value);
export function money(value:number,currency:Currency) {
  return new Intl.NumberFormat(currency==='INR'?'en-IN':'en',{style:'currency',currency}).format(value/100);
}
export function MoneyField({label,value,onChange}:{label:string;value?:number;onChange:(value:number|undefined)=>void}) {
  const major = value === undefined ? undefined : Number((value / 100).toFixed(2));
  return <label className="field-label">{label}<NumericField allowDecimal min={0} max={100_000_000} value={major}
    onValueChange={(entered)=>onChange(entered===undefined?undefined:toMinor(entered))} /></label>;
}
export function ProductThumb({product}:{product:ComparisonProduct}) {
  const image=product.source?.image??product.thumbnail;
  return image?<img className="comparison-photo" alt="" src={image} referrerPolicy="no-referrer" loading="lazy"/>
    :<span className="comparison-photo" aria-hidden="true"><Package size={24}/></span>;
}
export function PrintedPrice({product}:{product:ComparisonProduct}) {
  const {printed,price}=comparisonPrice(product);
  const minor=printed?toMinor(printed.amount):undefined;
  return <p className="muted">Printed MRP · {printed && minor!==undefined?money(minor,printed.currency):price?`${price.value} ${price.unit}`:'Unavailable'}</p>;
}
export function BasketCost({basket}:{basket:Basket}) {
  const total=basketCost(basket.items,basket.currency);
  const budget=basket.budget;
  const pct=budget&&budget>0?Number((100*total.subtotal/budget).toFixed(1)):undefined;
  return <Panel className="comparison-panel">
    <div className="section-header-row">
      <h2>Basket summary</h2>
      <StatusPill tone={!basket.items.length ? 'neutral' : !total.complete ? 'warn' : budget !== undefined && total.subtotal > budget ? 'danger' : 'good'}>
        {!basket.items.length ? 'Empty' : !total.complete ? `${total.missing} price(s) needed` : budget !== undefined && total.subtotal > budget ? 'Over budget' : 'Prices complete'}
      </StatusPill>
    </div>
    <div className="basket-overview-grid mt-3" aria-live="polite">
      <div className="summary-metric"><span>Total budget</span><strong>{budget!==undefined?money(budget,basket.currency):'Not set'}</strong></div>
      <div className="summary-metric"><span>{total.complete?'Basket total':'Known subtotal'}</span><strong>{money(total.subtotal,basket.currency)}</strong></div>
      <div className="summary-metric"><span>Remaining budget</span><strong>{budget===undefined?'Set a budget':total.complete?`${money(Math.abs(budget-total.subtotal),basket.currency)} ${total.subtotal>budget?'over budget':'remaining'}`:'Enter missing prices'}</strong></div>
      <div className="summary-metric"><span>Items in basket</span><strong>{basket.items.length} products · {total.packages} packs</strong></div>
    </div>
    {!total.complete && <p className="muted text-sm mt-2">{total.missing} products have no purchase price in {basket.currency}. The full cost and remaining budget are unknown.</p>}
    {budget!==undefined && <div className="mt-3">
      {budget>0 && <progress className="progress" aria-label={total.complete?'Budget used':'Known spending against budget'} value={Math.min(total.subtotal,budget)} max={budget}/>}
      <p className="mt-1">{total.complete ? `${money(Math.abs(budget-total.subtotal),basket.currency)} ${total.subtotal>budget?'over budget':'remaining'}`
        : total.subtotal>budget?'Known spending already exceeds the budget.':'Check all prices before confirming the basket budget.'}
        {pct!==undefined && ` · ${pct}% ${total.complete?'of budget used':'of budget accounted for by known prices'}`}</p>
    </div>}
    {!!Object.keys(total.categories).length && <details className="comparison-original"><summary>Spending by category</summary>
      <ul className="basket-chart">{Object.entries(total.categories).map(([category,value])=><li key={category}>
        <span>{categoryName(category)} · {money(value,basket.currency)}</span>
        {total.subtotal>0 && <progress className="progress" aria-label={`${categoryName(category)} share of known spending`} value={value} max={total.subtotal}/>}
      </li>)}</ul></details>}
  </Panel>;
}
export function BasketNutrition({items}:{items:BasketItem[]}) {
  const nutrients=basketNutrition(items);
  return <Panel className="comparison-panel">
    <div className="section-header-row">
      <div>
        <h2>Nutrition in the basket</h2>
        <p className="muted text-sm mt-1">Combined nutrients for packaged items in this basket.</p>
      </div>
      {nutrients.length > 0 && <StatusPill>{nutrients.length} nutrients</StatusPill>}
    </div>
    {nutrients.length ? <details className="comparison-original"><summary>View {nutrients.length} nutrient totals and coverage</summary>
      <ul className="row-list">{nutrients.map((entry)=>{
        const {minimum,maximum,openMin,openMax}=entry;
        const printed=minimum===maximum?amount(minimum):maximum===Infinity?`${openMin?'>':'≥'}${amount(minimum)}`
          : minimum===0?`${openMax?'<':'≤'}${amount(maximum)}`:`${openMin?'(':'['}${amount(minimum)}–${amount(maximum)}${openMax?')':']'}`;
        return <li key={`${entry.id}:${entry.unit}`}><span>{entry.name}</span><span>{printed} {entry.unit}
          <small className="muted block">{entry.covered===entry.total?'All products covered':`Known amounts · ${entry.covered} of ${entry.total} products`}</small></span></li>;
      })}</ul></details>:<p className="muted mt-2">Readable package quantities and compatible nutrient amounts are needed.</p>}
  </Panel>;
}
export function ProductEvidence({product,consumers}:{product:ComparisonProduct;consumers:HouseholdProfile[]}) {
  const claimCount=product.source?0:assessClaims(product.result).filter(({status})=>status==='discrepancy').length;
  return <>
    <SourceCredit product={product}/>
    <p className="muted">{product.result.nutrients.length} nutrient readings · {product.result.issues.length?'Some photo areas were unclear':'See each reading for coverage'}</p>
    {claimCount>0 && <p>{claimCount} potential marketing claim {claimCount===1?'discrepancy':'discrepancies'} · See Marketing claims below.</p>}
    <details className="comparison-original"><summary>Nutrition, ingredients and label evidence</summary>
      <ul className="basket-evidence">{product.result.nutrients.map((entry,index)=><li key={index}><strong>{entry.originalName}</strong>
        {entry.printedValue!==null && ` · ${entry.printedValue} ${entry.unit} · ${entry.basis}`}
        <p className="muted">{!product.source&&`Photo ${entry.photo} · `}{entry.evidence}</p></li>)}
        {product.result.nutrientConflicts.map(({sources},index)=><li key={`nutrient-conflict:${index}`}><strong>Conflicting nutrient readings</strong>
          {sources.map((source,key)=><p className="muted" key={key}>{!product.source&&`Photo ${source.photo} · `}{source.evidence}</p>)}</li>)}
        {[...product.result.readings,...product.result.conflicts.flatMap(({sources})=>sources)].map((item,index)=><li key={`reading:${index}`}>
          <strong>{fieldLabels[item.field]}</strong> · {item.value} {item.unit}
          <p className="muted">{!product.source&&`Photo ${item.photo} · `}{item.evidence}</p></li>)}</ul>
      {consumers.filter(({allergies})=>allergies.length).map((person)=><div key={person.id} className="mt-3">
        <strong>{person.name}</strong><PersonalAllergenAlerts result={matchProfileAllergens(person.allergies,product.result.readings)}
          allergies={person.allergies} limited={!!product.source||product.result.issues.length>0} catalogue={!!product.source}/></div>)}
    </details>
  </>;
}
export function BasketProposal({solution,basket,apply}:{solution:Solution<BasketOption>;basket:Basket;apply:(lines:BasketItem[])=>void}) {
  const {t:uiText}=useLanguage();
  const [rejected,setRejected]=useState<ReadonlySet<string>>(new Set());
  if (solution.status==='infeasible') return <Panel className="comparison-panel">
    <h2>No feasible basket found</h2><p role="status">{solution.reason}</p>
    <p className="muted mt-2">The original basket is unchanged. Review prices, locks, pack requirements and budget limits. Allergy constraints remain in effect.</p>
  </Panel>;
  // Unchecked swaps keep their original product; nothing changes until the shopper applies accepted swaps.
  const acceptedSelected=solution.selected.map((option,index)=>{
    const line=basket.items[index];
    return line && rejected.has(line.id) ? {...option,substitution:false} : option;
  });
  const lines=proposedLines(basket.items,acceptedSelected);
  const acceptedCost=basketCost(lines,basket.currency);
  const original=basketCost(basket.items,basket.currency);
  const gain=original.complete&&acceptedCost.complete?original.subtotal-acceptedCost.subtotal:undefined;
  const replaced=acceptedSelected.filter(({substitution})=>substitution).length;
  const changes=proposalChanges(basket.items,lines);
  const max=Math.max(original.subtotal,acceptedCost.subtotal);
  return <Panel className="comparison-panel">
    <h2>Basket proposal</h2>
    <p className="muted mt-1">{solution.status==='exact'?'Best result within the evaluated choices.':'Feasible result from a limited search. A better combination may exist.'}
      {' '}{solution.feasible} feasible evaluations.</p>
    <div className="comparison-grid mt-3">
      {([{name:'Original basket',cost:original.subtotal,items:basket.items,complete:original.complete},
        {name:'Proposed basket',cost:acceptedCost.subtotal,items:lines,complete:acceptedCost.complete}]).map(({name,cost,items,complete})=><div className="basket-summary-card" key={name}>
        <h3>{name}</h3><strong>{complete?'Total':'Known subtotal'} {money(cost,basket.currency)}</strong>
        {max>0 && <progress className="progress mt-2" aria-label={`${name} spending`} value={cost} max={max}/>}
        <ul className="mt-2">{items.map((line)=><li key={line.id}>{line.quantity} × {productIdentity(line.product.result).name}</li>)}</ul>
      </div>)}
    </div>
    <p className="mt-2">{gain===undefined?'Savings are unknown until every original price is available.':
      gain===0?'No change in total price.':`${money(Math.abs(gain),basket.currency)} ${gain>0?'saved':'in additional cost'}.`}
      {' '}{replaced} substitutions · {lines.length-replaced} retained.
      {basket.budget ? ` Uses ${Number((acceptedCost.subtotal/basket.budget*100).toFixed(1))}% of the budget.` : ' Fits the entered budget.'}
    </p>
    {solution.selected.map((option,index)=>{
      if (!option.substitution) return null;
      const previous=basket.items[index]!;
      const baseline=basketCost([previous],basket.currency);
      const delta=option.cost-baseline.subtotal;
      return <details key={previous.id} className="comparison-original">
        <summary>{productIdentity(previous.product.result).name} → {productIdentity(option.product.result).name}</summary>
        <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={!rejected.has(previous.id)} onChange={(event)=>{
          setRejected((prev)=>{const next=new Set(prev); if(event.target.checked) next.delete(previous.id); else next.add(previous.id); return next;});
        }}/>{uiText("Use this swap")}</label>
        <p className="mt-2">{option.reason} Buy {option.quantity} {option.quantity===1?'pack':'packs'}.
          {baseline.complete?` ${money(Math.abs(delta),basket.currency)} ${delta>0?'more':delta<0?'less':'difference'}.`:' Original price unavailable.'}</p>
        {!!option.goals?.length && <p>Profile priorities considered · {option.goals.map((goal)=>scoreRules[goal].label).join(', ')}</p>}
        <ul className="basket-chart">{option.changes.map((item)=><li key={`${item.id}:${item.unit}`}>
          {amount(Math.abs(item.difference))} {item.unit} {item.difference>0?'more':'less'} {item.name.toLowerCase()}
          {item.percent!==undefined&&` (${amount(Math.abs(item.percent))}%)`}</li>)}</ul>
        {!!option.ingredientTradeoffs?.length && <p>Ingredient considerations · {option.ingredientTradeoffs.join(', ')}</p>}
        <SourceCredit product={option.product}/>
      </details>;
    })}
    {!replaced && <p className="muted mt-2">Your current basket already satisfies the selected budget, household safety, and package requirements, and no better eligible swap is needed.</p>}
    {!!changes.length && <details className="comparison-original"><summary>Changes in complete, comparable nutrient totals</summary>
      <ul className="basket-chart">{changes.map(({id,name,unit,original,proposed})=><li key={`${id}:${unit}`}>
        <strong>{name}</strong> · {amount(original)} → {amount(proposed)} {unit}
        <progress className="progress" aria-label={`Original ${name}`} value={original} max={Math.max(original,proposed)}/>
        <progress className="progress" aria-label={`Proposed ${name}`} value={proposed} max={Math.max(original,proposed)}/>
      </li>)}</ul></details>}
    <p className="muted mt-2">Aggregate changes use complete, exact readings in both baskets. Purchase prices come from your entries. Stock and allergy safety are not certified.</p>
    {replaced>0 && <button type="button" className="button primary mt-3" onClick={()=>apply(lines)}>{uiText("Apply Optimized Basket")}</button>}
  </Panel>;
}
