import { useState } from 'react';
import { CircleUserRound, CookingPot, Users } from 'lucide-react';
import { IconTile, PageHeading, Panel } from '../components/ui';
import { groceries, meals, nutrition, products } from '../data/demo';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export function Comparison() {
  return (
    <>
      <PageHeading title="Product Comparison">Compare nutrition on the same quantity basis.</PageHeading>
      <Panel className="p-6">
        <h2>Breakfast cereals</h2>
        <p className="muted mt-2">Demonstration data · Illustrative values per 100 g · No verified labels</p>
        <div className="mt-5 overflow-x-auto" role="region" aria-label="Nutrition comparison" tabIndex={0}>
          <table className="data-table">
            <caption className="sr-only">Sample cereal comparison per 100 grams</caption>
            <thead><tr><th scope="col">Product</th><th scope="col">Energy</th><th scope="col">Protein</th><th scope="col">Fiber</th><th scope="col">Allergen information</th></tr></thead>
            <tbody>{products.map((product) => <tr key={product.name}><th scope="row">{product.name}</th><td>{product.energy} kcal</td><td>{product.protein} g</td><td>{product.fiber} g</td><td>{product.allergens}</td></tr>)}</tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

export function Nutrition() {
  return (
    <>
      <PageHeading title="Nutrition Dashboard">Review a sample day of nutrition and meal history.</PageHeading>
      <p className="muted mb-4">Demonstration data · Estimated totals and example goals</p>
      <div className="metric-grid">
        {nutrition.map(({ name, value, target, unit }) => (
          <Panel key={name} className="p-5">
            <h2 className="metric-label">{name}</h2>
            <p className="metric mt-2">{value.toLocaleString('en-IN')} <span>{unit}</span></p>
            <progress className="progress mt-3" aria-label={`${name} towards example goal`} value={value} max={target} />
            <p className="muted mt-2">of {target.toLocaleString('en-IN')} {unit}</p>
          </Panel>
        ))}
      </div>
      <Panel className="mt-5 p-6">
        <h2>Example meal history</h2>
        <ul className="row-list">{meals.map(({ name, energy }) => <li key={name}><span>{name}</span><span className="muted">{energy} kcal · Estimated</span></li>)}</ul>
      </Panel>
    </>
  );
}

export function Basket() {
  const [budget, setBudget] = useState('350');
  const [selected, setSelected] = useState<string[]>(groceries.map(({ name }) => name));
  const total = groceries.reduce((sum, item) => sum + (selected.includes(item.name) ? item.price : 0), 0);
  const limit = Number(budget);
  const hasBudget = budget !== '' && Number.isFinite(limit) && limit >= 0;

  return (
    <>
      <PageHeading title="Smart Grocery Basket">Pick items and compare their total with your budget.</PageHeading>
      <Panel className="p-6">
        <h2>Sample shopping list</h2>
        <p className="muted mt-2">Demonstration data · Illustrative prices</p>
        <label className="field-label mt-5">Budget (₹)<input className="field" type="number" min="0" step="1" value={budget} onChange={(event) => setBudget(event.target.value)} /></label>
        <fieldset className="mt-5">
          <legend className="font-semibold">Basket items</legend>
          <ul className="row-list">{groceries.map(({ name, pack, price }) => (
            <li key={name}><label className="basket-row"><input type="checkbox" checked={selected.includes(name)} onChange={(event) => {
              const checked = event.currentTarget.checked;
              setSelected((previous) => checked ? [...previous, name] : previous.filter((item) => item !== name));
            }} /><span>{name} <small className="muted">· {pack}</small></span><strong>{rupees.format(price)}</strong></label></li>
          ))}</ul>
        </fieldset>
        <div className="budget-summary" role="status">
          <strong>Total {rupees.format(total)}</strong>
          <span>{hasBudget ? total <= limit ? `${rupees.format(limit - total)} remaining` : `${rupees.format(total - limit)} over budget` : 'Enter a non-negative budget.'}</span>
        </div>
      </Panel>
    </>
  );
}

export function Coach() {
  const [meal, setMeal] = useState<(typeof meals)[number]>();
  return (
    <>
      <PageHeading title="AI Meal Coach">Explore sample meal ideas for everyday planning.</PageHeading>
      <Panel className="p-6">
        <div className="flex items-center gap-4"><IconTile icon={CookingPot} /><div><h2>Meal ideas</h2><p className="muted mt-1">Demonstration data · Preset suggestions</p></div></div>
        <div className="mt-5 flex flex-wrap gap-3" aria-label="Sample meals">
          {meals.map((item) => <button key={item.name} type="button" className="button secondary" aria-pressed={meal === item} onClick={() => setMeal(item)}>{item.name}</button>)}
        </div>
        <div className="mt-5" aria-live="polite">
          {meal ? <><h3 className="font-semibold">{meal.name}</h3><p className="muted mt-1">{meal.detail}</p><p className="muted mt-1">{meal.energy} kcal · Estimated per example portion</p></> : <p className="muted">Select a meal to see its ingredients and estimated energy.</p>}
        </div>
      </Panel>
    </>
  );
}

export function Profile() {
  return (
    <>
      <PageHeading title="User Profile">Preview the information kept for a household profile.</PageHeading>
      <div className="profile-grid">
        <Panel className="p-6">
          <IconTile icon={CircleUserRound} />
          <h2 className="mt-4">Demo profile</h2>
          <p className="muted mt-2">Demonstration data</p>
          <dl className="profile-details"><div><dt>Display name</dt><dd>Demo User</dd></div><div><dt>Language</dt><dd>English</dd></div><div><dt>Allergen information</dt><dd>Unknown</dd></div></dl>
        </Panel>
        <Panel className="p-6">
          <IconTile icon={Users} color="lavender" />
          <h2 className="mt-4">Household profiles</h2>
          <p className="muted mt-2">Family profile management is a placeholder.</p>
        </Panel>
      </div>
    </>
  );
}
