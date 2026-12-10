import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readCatalogueItem} from '../shared/catalogue.ts';
import {isAnalysis,normalizeAnalysis} from '../shared/packaged-food.ts';
import {matchProfileAllergens} from '../src/features/profiles/allergen-match.ts';
import {safetyProblems,buildProblem} from '../src/features/basket/model.ts';
import {changeBasket,emptyBasket,parseBasket} from '../src/features/basket/store.ts';
import {compareMatches} from '../src/features/comparison/compare.ts';
import {rankAlternatives} from '../src/features/alternatives/rank.ts';
import {answerWithEvidence} from '../src/features/coach/evidence.ts';

const reading=(field,value,evidence=value)=>({field,value,evidence,photo:1,unit:'',basis:''});
const profile={id:'milk',name:'Milk allergy',goals:['lower_sugar'],allergies:['milk'],custom:''};
const observations=[
  reading('declared_allergens','દૂધ','એલર્જન: દૂધ'),
  reading('precautionary_allergens','સોયા','સોયા હોઈ શકે છે'),
];
const scan=(extra=[],ingredientsEvidence='',name='Gujarati biscuit')=>normalizeAnalysis({relationship:'same_product',photos:[{
  photo:1,quality:'readable',match:'same_product',identityEvidence:'',ingredientsEvidence,
  observations:[reading('product_name',name),...extra],nutrientStatements:[
    ['Added sugars','3','g'],['Protein','10','g'],['Fibre','5','g'],['Sodium','120','mg'],
  ].map(([name,amount,unit])=>({name,amount,unit,basis:'Per 100 g',evidence:`${name} ${amount} ${unit} Per 100 g`}))}]},1);

test('AUD-01 retains Gujarati package declarations and excludes an older milk scan across local features',()=>{
  const result=scan(observations,'સામગ્રી: ઘઉંનો લોટ, ખાંડ, દૂધ');
  assert.ok(isAnalysis(result));
  assert.equal(result.readings.find(({field})=>field==='declared_allergens')?.evidence,'એલર્જન: દૂધ');
  assert.equal(result.readings.find(({field})=>field==='ingredients')?.evidence,'સામગ્રી: ઘઉંનો લોટ, ખાંડ, દૂધ');
  const product={id:'gujarati',photoCount:1,result:{...result,readings:[
    ...result.readings.filter(({field})=>field==='product_name'),
    // Legacy snapshots can contain regional values paired with an English heading.
    reading('ingredients','ઘઉંનો લોટ, ખાંડ, દૂધ'),
    reading('declared_allergens','દૂધ','Contains: દૂધ'),
    ...observations.slice(1),
  ]},purchase:{currency:'INR',amount:1}};
  const match=matchProfileAllergens(['milk'],product.result.readings);
  assert.deepEqual(match.declared.map(({allergy})=>allergy),['milk']);
  assert.deepEqual(match.ingredients.map(({allergy})=>allergy),['milk']);
  const basket=parseBasket(JSON.stringify(changeBasket(emptyBasket(),{type:'add',product})));
  assert.match(safetyProblems(basket.items[0].product,[profile]).join(),/confirmed allergy conflict/);
  const problem=buildProblem({...basket,budget:10000,members:[profile.id],shopping:'household'},[profile],[]);
  assert.equal(problem.requirements[0].options.length,0);
  const other={id:'other',photoCount:1,result:scan([],'Ingredients: Rice','Rice biscuit')};
  assert.equal(rankAlternatives(other.result,[product],'en:biscuits',profile).rejected['Confirmed allergy conflict'],1);
  assert.equal(compareMatches([other,product],'hundred_g',profile).preferred,undefined);
  assert.match(answerWithEvidence('product','What is in this product?',{product,profile}).facts.join(' '),/matches an allergy selected/i);
  const coach=answerWithEvidence('product','Does this product contain milk?',{product});
  assert.match(coach.answer,/explicitly names Milk/i);
  assert.ok(coach.evidence.some(({evidence})=>evidence.includes('દૂધ')));
});

test('AUD-01 English, Hindi and Gujarati aliases map to all canonical IDs',()=>{
  const examples={
    milk:['milk solids','दुग्ध','દૂધ'], egg:['albumen','अंडे','ઈંડાં'], wheat:['durum','गेहूँ','ઘઉં'],
    soy:['soya lecithin','सोयाबीन','સોયાબીન'], peanuts:['groundnut','मूँगफली','મગફળી'],
    tree_nuts:['cashews','बादाम','કાજુ'], fish:['sardines','मछली','માછલી'],
    crustaceans:['prawns','झींगा','ઝીંગા'], molluscs:['squid','स्क्विड','સ્ક્વિડ'],
    sesame:['tahini','तिल','તલ'], mustard:['mustard','सरसों','રાઈ'],
    celery:['celeriac','सेलेरी','સેલરી'], lupin:['lupine','ल्यूपिन','લ્યુપિન'],
    sulfites:['sodium metabisulphite','सल्फ़ाइट','સલ્ફાઇટ'],
  };
  for(const [id,values] of Object.entries(examples)) for(const value of values) {
    const result=matchProfileAllergens([id],[reading('ingredients',value)]);
    assert.equal(result.ingredients[0]?.allergy,id,value);
  }
});

test('AUD-01 distinguishes mixed-script cross-contact, absence claims and unassessed evidence',()=>{
  const check=(field,value,evidence=value)=>matchProfileAllergens(['milk'],[reading(field,value,evidence)]);
  assert.equal(check('declared_allergens','दूध','इसमें दूध हो सकता है').precautionary.length,1);
  assert.equal(check('precautionary_allergens','milk','May contain milk, does not contain egg').precautionary.length,1);
  assert.equal(check('declared_allergens','દૂધ','એલર્જન: દૂધ છે, ઈંડું નથી').declared.length,1);
  assert.equal(check('ingredients','whey','સામગ્રી: ખાંડ, whey').ingredients.length,1);
  assert.equal(check('ingredients','દૂધ','બદામનું દૂધ').ingredients.length,0);
  assert.equal(check('declared_allergens','દૂધ','દૂધ નથી').declared.length,0);
  assert.equal(check('declared_allergens','દૂધ','દૂધ નથી').absenceClaims.length,1);
  assert.equal(check('declared_allergens','एलर्जन: दूध नहीं, परंतु दूध का पाउडर है').declared.length,1);
  assert.equal(check('declared_allergens','contains exoticcompound, soy').incomplete,true);
  assert.equal(check('precautionary_allergens','May contain אֱגוֹז').incomplete,true);
  assert.equal(check('ingredients','ખાંડ, મીઠું, ચોખા').incomplete,false);
  assert.equal(check('ingredients','ખાંડ, અસ્પષ્ટપદાર્થ').incomplete,true);
  assert.equal(check('ingredients','[unreadable]').incomplete,true);
  assert.equal(check('declared_allergens','Contains:').incomplete,true);
  assert.equal(check('ingredients','દૂધમાંથી બનાવેલ').ingredients.length,1);
  assert.equal(check('ingredients','दू‍ध').ingredients.length,1);
  assert.equal(check('ingredients','સોયાનું દૂધ').ingredients.length,0);
});

test('AUD-01 catalogue keeps the original regional ingredient declaration alongside English',()=>{
  const product=readCatalogueItem({code:'12345687',product_name:'Catalogue biscuit',quantity:'100 g',ingredients_text:'ખાંડ, દૂધ',
    ingredients_text_en:'sugar',allergens_tags:['en:soybeans'],traces_tags:['en:eggs']},2026);
  assert.ok(product);
  const result=matchProfileAllergens(['milk'],product.result.readings);
  assert.equal(result.ingredients[0].sources[0].evidence,'Open Food Facts: ખાંડ, દૂધ');
  assert.match(safetyProblems(product,[profile]).join(),/confirmed allergy conflict/);
});

test('AUD-01 a complete-looking catalogue record still requires package evidence for an allergic profile',()=>{
  const catalogue=readCatalogueItem({code:'12345687',product_name:'Catalogue biscuit',quantity:'100 g',ingredients_text:'Rice flour',
    categories_tags:['en:biscuits'],countries_tags:['en:india'],allergens_tags:['en:soybeans'],traces_tags:['en:eggs']},2026);
  const baseline=scan([],'Ingredients: Rice','Rice biscuit');
  const ranked=rankAlternatives(baseline,[catalogue],'en:biscuits',profile);
  assert.equal(ranked.rejected['Allergy information is unknown or incomplete'],1);
});

test('AUD-01 an unrecognized declaration header retains uncertain source evidence',()=>{
  const product=scan([reading('declared_allergens','દૂધ','અપરિચિત: દૂધ')],'સામગ્રી: ચોખા, ખાંડ');
  const declaration=product.readings.find(({field})=>field==='declared_allergens');
  assert.equal(declaration.allergenContext,'unassessed');
  const match=matchProfileAllergens(['milk'],product.readings);
  assert.equal(match.declared.length,0);
  assert.equal(match.uncertain[0].sources[0].evidence,'અપરિચિત: દૂધ');
  assert.equal(match.incomplete,true);
});
