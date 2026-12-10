import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Panel} from '../../components/ui';
import {Select} from '../../components/Select';
import {normalizeAnalysis} from '../../../shared/packaged-food';
import {workspaceKey} from '../cloud/policy';
import {useAuth} from '../cloud/AuthProvider';
import {historyKey,parseHistory} from '../cloud/history';
import {useComparison} from '../comparison/ComparisonProvider';
import {productIdentity} from '../comparison/compare';
import {useBasket} from '../basket/BasketProvider';
import {useDiary} from './DiaryProvider';

type Row={name:string;amount:string;unit:string};
const blank=():Row=>({name:'',amount:'',unit:'g'});
export function FoodPicker({profile,close}:{profile:string;close:()=>void}) {
  const {owner}=useAuth();
  const {products}=useComparison();
  const {basket}=useBasket();
  const {open}=useDiary();
  const [query,setQuery]=useState('');
  const [name,setName]=useState('');
  const [basis,setBasis]=useState('Per 100 g');
  const [rows,setRows]=useState<Row[]>([blank()]);
  const [source,setSource]=useState('');
  const [error,setError]=useState('');
  const [history]=useState(()=>{
    try{return parseHistory(localStorage.getItem(workspaceKey(historyKey,owner)));}catch{return [];}
  });
  const choices=[...new Map([...history.map(({product})=>product),...products,...basket.items.map(({product})=>product),...basket.library]
    .map((p)=>[p.id,p])).values()].filter((product)=>{
      const {name,brand}=productIdentity(product.result);
      return `${name} ${brand??''}`.toLowerCase().includes(query.trim().toLowerCase());
    }).slice(0,20);
  return <Panel className="comparison-panel">
    <div className="comparison-toolbar"><h2>Add Food</h2><button className="text-link" type="button" onClick={close}>Close</button></div>
    <label className="field-label mt-3">Search saved products<input className="field" value={query} onChange={(event)=>setQuery(event.target.value)}/></label>
    {!choices.length&&<p className="muted mt-2">No saved product matches. <Link className="text-link" to="/scanner">Open Food Scanner</Link>, or enter an ingredient with known nutrition below.</p>}
    <ul className="row-list">{choices.map((product)=><li key={product.id}><span>{productIdentity(product.result).name}</span>
      <button type="button" className="button secondary" onClick={()=>open(product,profile)}>Log Consumption</button></li>)}</ul>
    <details className="comparison-original"><summary>Enter an ingredient or food with known nutrition</summary>
      <p className="muted mt-2">Copy amounts from a known source. For example, log the milk you added as a separate food.</p>
      <form className="account-form mt-3" onSubmit={(event)=>{
        event.preventDefault();setError('');
        const statements=rows.map((row)=>({...row,name:row.name.trim(),amount:row.amount.trim(),unit:row.unit.trim()}));
        if (statements.some(({name,amount,unit})=>!name||!unit||!/^(?:[<≤>≥]\s*)?\d+(?:[.,]\d+)?$/.test(amount))) {
          setError('Enter a nutrient name, amount and unit for every row. A bound such as <0.5 is allowed.');return;
        }
        const title=name.trim();
        if (!title||!source.trim()) {setError('Enter a food name and where you found the nutrition amounts.');return;}
        const result=normalizeAnalysis({relationship:'same_product',photos:[{
          photo:1,quality:'readable',match:'same_product',identityEvidence:'',
          observations:[{field:'product_name',value:title,evidence:title,unit:'',basis:''}],
          nutrientStatements:statements.map((row)=>({...row,basis,evidence:`${row.name} · ${row.amount} ${row.unit} · ${basis} · User-entered source: ${source.trim()}`})),
        }]},1);
        if (result.status!=='success'||result.nutrients.length!==statements.length||result.nutrientConflicts.length) {
          setError('Each row needs a compatible quantity and unit. Remove duplicate or conflicting nutrient readings.');return;
        }
        open({id:crypto.randomUUID(),photoCount:1,result},profile,'manual');
      }}>
        <div className="basket-fields">
          <label className="field-label">Food name<input className="field" required maxLength={120} value={name} onChange={(event)=>setName(event.target.value)}/></label>
          <label className="field-label">Nutrition basis<Select value={basis} onChange={(event)=>setBasis(event.target.value)}>
            {['Per 100 g','Per 100 mL','Per serving'].map((label)=><option key={label}>{label}</option>)}</Select></label>
          <label className="field-label">Nutrition source<input className="field" required maxLength={180} value={source} onChange={(event)=>setSource(event.target.value)}/></label>
        </div>
        {rows.map((row,index)=><div className="basket-fields" key={index}>
          {(['name','amount','unit'] as const).map((field)=><label className="field-label" key={field}>{field==='name'?'Nutrient name':field==='amount'?'Declared amount':'Measurement unit'}
            <input className="field" value={row[field]} required maxLength={80} onChange={(event)=>setRows(rows.map((current,i)=>i===index?{...current,[field]:event.target.value}:current))}/></label>)}
          {rows.length>1&&<button type="button" className="text-link" onClick={()=>setRows(rows.filter((_,i)=>i!==index))}>Remove nutrient row {index+1}</button>}
        </div>)}
        {error&&<p role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2"><button className="button secondary" type="button" disabled={rows.length>=30} onClick={()=>setRows([...rows,blank()])}>Add nutrient</button>
          <button className="button primary" type="submit">Enter consumed portion</button></div>
      </form>
    </details>
  </Panel>;
}
