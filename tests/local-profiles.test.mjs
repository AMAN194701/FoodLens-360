import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseProfileStore, saveProfile, selectProfile, removeProfile } from '../src/features/profiles/profiles.ts';
import { profileLabelNotes } from '../src/features/profiles/profile-label-notes.ts';

const options = (name, goals = [], allergies = [], custom = '') => ({name, goals, allergies, custom});
const reading = (field,value) => ({field,value,unit:'',basis:'',photo:1,evidence:value});

test('profiles save several goals and allergies, and switching preserves each profile’s own choices', () => {
  let store = saveProfile(parseProfileStore(null), 'a', options(' Sample ', ['balanced','high_protein','lower_sugar'], ['milk','wheat'], 'Prefer oats'));
  store = saveProfile(store, 'b', options('Other', ['fitness','higher_fibre','vegetarian'], ['peanuts']));
  store = selectProfile(store,'a');
  const restored = parseProfileStore(JSON.stringify(store));
  assert.equal(restored.activeId,'a');
  assert.deepEqual(restored.profiles[0], { id:'a', ...options('Sample',['balanced','high_protein','lower_sugar'],['milk','wheat'],'Prefer oats')});
  assert.deepEqual(restored.profiles[1].allergies,['peanuts']);
  assert.equal(removeProfile(restored,'a').activeId,'');
  assert.equal(selectProfile(restored,'invalid').activeId,'a');
  const edited = saveProfile(restored, 'b', options('Updated', ['weight_management'], ['soy'], 'Prefer less salt'));
  assert.equal(edited.activeId, 'b');
  assert.deepEqual(edited.profiles[0], restored.profiles[0]);
  assert.equal(edited.profiles[1].name, 'Updated');
});

test('bad data and unknown selections are handled without treating them as preferences', () => {
  assert.deepEqual(parseProfileStore('{bad').profiles,[]);
  const stored = parseProfileStore(JSON.stringify({version:1,activeId:'missing',profiles:[
    {id:'a',name:' Valid ',goals:['lower_sodium','lower_sodium','not_a_goal'],allergies:['sesame','fake'],custom:42},
    {id:'a',name:'Duplicate'}, {id:'b',name:'  '},
  ]}));
  assert.equal(stored.activeId,'');
  assert.deepEqual(stored.profiles,[{id:'a',...options('Valid',['lower_sodium'],['sesame'],'')}]);
});

test('local profile notes distinguish matching declared and precautionary text, never a safety clearance', () => {
  const local = {id:'a',...options('Example',['high_protein','vegetarian','weight_management'],['milk','tree_nuts','wheat'],'Prefer oats')};
  const notes = profileLabelNotes(local, [
    reading('declared_allergens','Contains milk'), reading('precautionary_allergens','May contain almond'),
    reading('ingredients','Ingredients: wheat flour, oats'),
  ], [{
    id:'protein',value:8,printedValue:'8',unit:'g',basis:'Per 100 g',photo:2,
  }]);
  assert.deepEqual(notes.allergens.declared.map(({allergy})=>allergy),['milk']);
  assert.deepEqual(notes.allergens.precautionary.map(({allergy})=>allergy),['tree_nuts']);
  assert.deepEqual(notes.allergens.ingredients.map(({allergy})=>allergy),['wheat']);
  assert.ok(notes.goals.some(({text})=>text.includes('8 g')));
  assert.ok(notes.goals.some(({text})=>/vegetarian/i.test(text)));
  assert.ok(notes.goals.some(({text})=>/energy amount was not readable/i.test(text)));
  const missing = profileLabelNotes(local, [], []);
  assert.deepEqual(missing.allergens.declared,[]);
  assert.deepEqual(missing.allergens.precautionary,[]);
  assert.doesNotMatch(JSON.stringify(missing), /safe to eat|allergen-free|medically suitable/i);
});

test('allergy text matching skips negated or unrelated words', () => {
  const local = {id:'a',...options('Example',[],['milk','egg','peanuts'])};
  const notes = profileLabelNotes(local, [reading('ingredients','Eggplant, peanut-free chocolate, non-dairy flavour, oat milk'),
    reading('declared_allergens','Does not contain milk')], []);
  assert.deepEqual(notes.allergens.declared.map(({allergy})=>allergy),[]);
  assert.deepEqual(notes.allergens.ingredients.map(({allergy})=>allergy),[]);
});

test('matches ingredient and declared synonyms independently and preserves source photo evidence', async () => {
  const { matchProfileAllergens } = await import('../src/features/profiles/allergen-match.ts');
  const result = matchProfileAllergens(['milk','peanuts','sesame','wheat'], [
    { ...reading('ingredients','Sodium caseinate, tahini, wheat flour'), photo:2 },
    { ...reading('declared_allergens','Contains groundnuts'), photo:3 },
    { ...reading('precautionary_allergens','May contain milk'), photo:4 },
  ]);
  assert.deepEqual(result.ingredients.map(({allergy})=>allergy), ['milk','sesame','wheat']);
  assert.deepEqual(result.declared.map(({allergy})=>allergy), ['peanuts']);
  assert.deepEqual(result.precautionary.map(({allergy})=>allergy), ['milk']);
  assert.deepEqual(result.ingredients[0].sources, [{photo:2,evidence:'Sodium caseinate, tahini, wheat flour',terms:['caseinate']}]);
  assert.deepEqual(result.missing, []);
});

test('shared equipment in ingredient text is precautionary and keeps direct matches distinct', async () => {
  const { matchProfileAllergens } = await import('../src/features/profiles/allergen-match.ts');
  const result = matchProfileAllergens(['milk','egg','tree_nuts'], [
    reading('ingredients','Egg yolk, whey powder. Packed on shared equipment with almonds'),
    { ...reading('declared_allergens','milk'), evidence:'May contain milk' },
  ]);
  assert.deepEqual(result.ingredients.map(({allergy})=>allergy), ['milk','egg']);
  assert.deepEqual(result.declared, []);
  assert.deepEqual(result.precautionary.map(({allergy})=>allergy), ['milk','tree_nuts']);
  assert.ok(result.missing.includes('declared'));
});

test('ambiguous group terms and missing label sections never become direct matches or clearance', async () => {
  const { matchProfileAllergens } = await import('../src/features/profiles/allergen-match.ts');
  const result = matchProfileAllergens(['wheat','peanuts','tree_nuts','crustaceans','molluscs'], [
    reading('precautionary_allergens','May contain nuts and shellfish'),
  ]);
  assert.deepEqual(result.precautionary, []);
  assert.deepEqual(result.uncertain.map(({allergy})=>allergy), ['peanuts','tree_nuts','crustaceans','molluscs']);
  assert.deepEqual(result.missing, ['ingredients','declared']);
  assert.deepEqual(matchProfileAllergens(['milk'], []).missing, ['ingredients','declared','precautionary']);
});

test('aliases respect word boundaries, explicit negation and plant ingredient names', async () => {
  const { matchProfileAllergens } = await import('../src/features/profiles/allergen-match.ts');
  const result = matchProfileAllergens(['milk','egg','wheat','soy','peanuts','tree_nuts'], [
    reading('ingredients','Eggplant, peanut-free chocolate, oat milk, rice semolina, lecithin. Contains wheat starch. No egg, milk or nuts.'),
    reading('declared_allergens','Does not contain milk, soy or peanuts'),
    reading('precautionary_allergens','May contain soybeans, not peanuts'),
  ]);
  assert.deepEqual(result.ingredients.map(({allergy})=>allergy), ['wheat']);
  assert.deepEqual(result.declared, []);
  assert.deepEqual(result.precautionary.map(({allergy})=>allergy), ['soy']);
});

test('unreadable markers and negated cross-contact terms do not become direct evidence', async () => {
  const { matchProfileAllergens } = await import('../src/features/profiles/allergen-match.ts');
  const result = matchProfileAllergens(['milk','peanuts','tree_nuts'], [
    reading('ingredients','[unreadable]'),
    reading('declared_allergens','Made in a facility that does not handle milk'),
    reading('precautionary_allergens','May contain peanuts, but not almonds'),
  ]);
  assert.equal(result.incomplete,true);
  assert.deepEqual(result.missing,['ingredients','declared']);
  assert.deepEqual(result.precautionary.map(({allergy})=>allergy),['peanuts']);
});

test('source quotes preserve compound context for a shortened ingredient transcription', async () => {
  const { matchProfileAllergens } = await import('../src/features/profiles/allergen-match.ts');
  const result = matchProfileAllergens(['milk','wheat'], [
    { ...reading('ingredients','milk'), evidence:'Ingredients: oat milk' },
    { ...reading('ingredients','semolina'), evidence:'Ingredients: rice semolina' },
  ]);
  assert.deepEqual(result.ingredients,[]);
});
