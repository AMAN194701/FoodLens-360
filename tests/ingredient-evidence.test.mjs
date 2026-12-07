import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ingredientInsights, matchesIngredient } from '../shared/ingredient-intelligence.ts';

const label = (value, field='ingredients') => ({ field, value, evidence:value, photo:1 });

test('ordinary ingredients resolve to stable identities inside groups and keep printed evidence', () => {
  const value = 'Coating (Milk solids 12%, Cocoa solids (4%), Liquid Glucose, refined wheat flour), Lactose-rich deproteinized whey permeate powder, Whey permeate powder, Maltodextrin, Natural flavourings, Palm oil';
  const ingredients = ingredientInsights([label(value)]);
  for (const name of ['Milk solids','Cocoa solids','Glucose syrup','Refined wheat flour (maida)','Whey permeate powder','Maltodextrin','Flavouring agent','Palm oil']) {
    const entry = ingredients.find(({info})=>info?.name===name);
    assert.ok(entry,name);
    assert.equal(entry.sources[0].evidence,value);
  }
  assert.equal(ingredients.filter(({info})=>info?.name==='Whey permeate powder').length,1);
});

test('priority additives have specific references and no product-level exposure claim', () => {
  const codes = ['171','102','133','124','127','122','132','110','414','442','476','903'];
  const ingredients = ingredientInsights([label(codes.join(', '),'additives')]);
  for (const code of codes) {
    const info = ingredients.find((entry)=>entry.code===code)?.info;
    assert.ok(info,code);
    assert.notEqual(info.concern,'Health impact not assessed');
    assert.match(info.references[0].title,new RegExp(code === '127' ? 'Red No. 3' : code === '171' ? 'titanium dioxide' : code,'i'));
    assert.ok(info.references.length<=2);
    assert.doesNotMatch(info.consideration,/this product exceeds|this product is safe/i);
  }
  assert.ok(matchesIngredient(ingredients.find(({code})=>code==='414'),'acacia gum'));
  assert.ok(matchesIngredient(ingredients.find(({code})=>code==='133'),'INS-133'));
});

test('recognizes edible iodized salt and unquantified nutrient declarations', () => {
  const ingredients = ingredientInsights([label('Edible iodized salt, Iodised salt, Minerals, Vitamins')]);
  assert.deepEqual(ingredients.map(({info})=>info?.name),['Iodized salt','Minerals','Vitamins']);
  assert.ok(ingredients.slice(1).every(({info})=>/specific.*quantit/i.test(info.consideration)));
});
