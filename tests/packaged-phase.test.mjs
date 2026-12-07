import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {extractNutrients, isNutrient} from '../shared/nutrients.ts';
import {foodLensMatch} from '../src/features/profiles/match-score.ts';
import {addProfile, editProfile, parseProfileStore, profileInitials} from '../src/features/profiles/profiles.ts';
import {ingredientInsights} from '../shared/ingredient-intelligence.ts';
import {navigation} from '../src/data/navigation.ts';

const label = (nutrients) => ({nutrients, readings:[], conflicts:[], nutrientConflicts:[]});
const table = (basis, values) => extractNutrients({nutritionTables:[{headings:[basis],rows:values.map(([name, cell='']) => ({label:name,unit:'',cells:[cell]}))}]},1);
const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const draft = (name,picture) => ({name,goals:['balanced'],allergies:[],custom:'', ...(picture ? { picture } : {})});

test('three profiles persist pictures and create/edit workflows cannot overwrite the wrong profile',()=>{
  let store = parseProfileStore(null);
  store = addProfile(store,'one',draft('Asha Singh',photo));
  store = addProfile(store,'two',draft('Dev Patel'));
  store = addProfile(store,'three',draft('Casey'));
  assert.equal(addProfile(store,'one',draft('Wrong')),store);
  assert.equal(editProfile(store,'missing',draft('Wrong')),store);
  store = editProfile(store,'two',draft('Dev Updated',photo));
  store = parseProfileStore(JSON.stringify(store));
  assert.deepEqual(store.profiles.map(({name,picture})=>[name,picture]),[['Asha Singh',photo],['Dev Updated',photo],['Casey',undefined]]);
  assert.equal(store.activeId,'three');
  assert.equal(profileInitials('Asha Singh'),'AS');
  assert.equal(editProfile(store,'two',draft('Dev Updated')).profiles[1].picture,undefined);
});

test('embedded quantities, abbreviations, zero and original evidence survive normalization',()=>{
  const entries=table('Per serving',[['Protein 3g'],['Total Carb. 15g'],['Incl 13g Added Sugars'],['Sat. Fat 4.5g'],['Fibre (g)','0'],['Sodium (mg)','65']]);
  assert.deepEqual(entries.map(({id,value,unit})=>[id,value,unit]),[
    ['protein',3,'g'],['carbohydrates',15,'g'],['added_sugars',13,'g'],['saturated_fat',4.5,'g'],['fibre',0,'g'],['sodium',65,'mg']]);
  assert.ok(entries[2].evidence.includes('Incl 13g Added Sugars'));
  assert.ok(entries.every(entry=>isNutrient(entry,()=>true)));
  const result=foodLensMatch(label(entries),[]);
  assert.equal(result.status,'scored');
  assert.equal(result.completeness.percent,100);
});

test('per-100-g and per-100-mL scores stay separate and partial evidence is labeled',()=>{
  const solid=table('Per 100 g',[['Protein 8g'],['Fibre 4g'],['Sat. Fat 2g'],['Sodium (mg)','100']]);
  const drink=table('Per 100 mL',[['Incl 2g Added Sugars']]);
  const result=foodLensMatch(label([...solid,...drink]),[]);
  assert.equal(result.basis,'hundred_g');
  assert.equal(result.status,'scored');
  assert.equal(result.provisional,true);
  assert.equal(result.completeness.percent,80);
  assert.equal(foodLensMatch(label(drink),['lower_sugar']).status,'insufficient');
});

test('a manually confirmed zero contributes only on its stated basis and stays provisional',()=>{
  const entries=table('Per serving',[['Protein 3g'],['Fibre 2g'],['Sat. Fat 1g'],['Sodium (mg)','65']]);
  const result=label(entries);
  const manual={id:'added_sugars',value:0};
  assert.equal(foodLensMatch(result,['lower_sugar'],[{...manual,basis:'hundred_g'}]).criteria.find(({id})=>id==='added_sugars').impact,'unavailable');
  const match=foodLensMatch(result,['lower_sugar'],[{...manual,basis:'serving'}]);
  assert.equal(match.status,'scored');
  assert.equal(match.completeness.percent,100);
  assert.equal(match.provisional,true);
  assert.equal(match.criteria.find(({id})=>id==='added_sugars').confirmed,true);
  assert.ok(!entries.some(({id})=>id==='added_sugars'));
});

test('ingredient codes retain evidence and unknowns never invent names or effects',()=>{
  const reading={field:'ingredients',value:'Sugar, emulsifier (INS 322(i)), E 211, E9999, Example botanical',evidence:'Ingredients: Sugar, emulsifier (INS 322(i)), E 211, E9999, Example botanical',photo:2,unit:'',basis:''};
  const results=ingredientInsights([reading]);
  assert.ok(results.some(x=>x.info?.name==='Lecithin' && x.sources[0].photo===2));
  assert.ok(results.some(x=>x.info?.name==='Sodium benzoate' && x.info.references.length>0));
  assert.ok(results.some(x=>x.printed.includes('E9999') && !x.info));
  assert.ok(results.some(x=>x.printed==='Example botanical' && !x.info));
});

test('navigation and scanner routes retain packaged features only',()=>{
  assert.deepEqual(navigation.map(({to})=>to),['/','/scanner','/comparison','/nutrition','/basket','/coach','/profile']);
  const source=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
  assert.doesNotMatch(source,/path="(?:freshness|cooked)"/);
});
