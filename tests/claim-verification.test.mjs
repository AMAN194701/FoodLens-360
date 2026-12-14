import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAnalysis, isAnalysis } from '../shared/packaged-food.ts';
import { assessClaims } from '../src/features/claims/verify.ts';

const read = (field,value) => ({field,value,unit:'',basis:'',evidence:value});
const nutrition = (name,amount,unit='g',basis='Per 100 g') => ({name,amount,unit,basis,evidence:`${name} ${amount} ${unit} ${basis}`});
const make = (claim, nutrients=[], ingredients='', context={}, name='Test biscuit')=>{
  const observations=[read('product_name',name)];
  if (claim) observations.push({...read('marketing_claims',claim),...context});
  return normalizeAnalysis({relationship:'same_product',photos:[{photo:1,quality:'readable',match:'same_product',identityEvidence:'',observations,nutrientStatements:nutrients,ingredientsEvidence:ingredients}]},1);
};
const outcome = (...args)=>assessClaims(make(...args))[0];
test('verifies total sugar against inclusive FSSAI threshold and keeps printed evidence',()=>{
  const result=outcome('Sugar-free',[nutrition('Total sugars','0.5'),nutrition('Added sugars','0')]);
  assert.equal(result.status,'supported');
  assert.match(result.rule.source,/fssai\.gov\.in/);
  assert.equal(result.claim.sources[0].photo,1);
  assert.equal(outcome('Sugar-free',[nutrition('Total sugars','0.51')]).status,'discrepancy');
  assert.equal(outcome('Sugar-free',[nutrition('Added sugars','0')]).status,'insufficient');
});
test('checks a strict bound without turning it into an exact amount',()=>{
  assert.equal(outcome('Zero trans fat',[nutrition('Trans fat','<0.2')]).status,'supported');
  assert.equal(outcome('Zero trans fat',[nutrition('Trans fat','0.2')]).status,'discrepancy');
  assert.equal(outcome('Zero trans fat',[nutrition('Trans fat','≤0.2')]).status,'insufficient');
  assert.equal(outcome('Zero trans fat',[nutrition('Trans fat','0.2')],'',{},'Refined sunflower oil').status,'no-rule');
});
test('fibre can qualify per 100 kcal despite missing its mass-based target',()=>{
  const result=outcome('Rich in fibre',[nutrition('Dietary fibre','3'),nutrition('Energy','100','kcal')]);
  assert.equal(result.status,'supported');
  assert.ok(result.checks.some(x=>x.basis==='hundred_kcal' && x.status==='pass'));
  assert.equal(outcome('High fibre',[nutrition('Dietary fibre','3')]).status,'insufficient');
});
test('requires the right product basis and abstains on preparation and conflicts',()=>{
  assert.equal(outcome('Low sugar',[nutrition('Total sugars','4','g','Per 100 mL')]).status,'discrepancy');
  assert.equal(outcome('Low sugar',[nutrition('Total sugars','4','g','Per 100 g, as prepared')]).status,'insufficient');
  assert.equal(outcome('Low sugar',[nutrition('Total sugars','4','g','Per serving')]).status,'insufficient');
  assert.equal(outcome('Low sugar',[nutrition('Total sugars','4'),nutrition('Total sugars','6')]).status,'insufficient');
});
test('no added sugar needs evidence beyond a printed zero and distinguishes sweeteners',()=>{
  const zero=[nutrition('Added sugars','0'),nutrition('Total sugars','4')];
  const disclosed={claimContext:{uncertain:false,qualifiers:['Contains naturally occurring sugars']},evidence:'No added sugar · Contains naturally occurring sugars'};
  assert.equal(outcome('No added sugar',zero,'Ingredients: Milk, Sucralose.',disclosed).status,'partial');
  assert.equal(outcome('No added sugar',zero,'Ingredients: Milk, Cane sugar.').status,'discrepancy');
  assert.equal(outcome('No added sugar',zero).status,'insufficient');
});
test('classifies dynamic claims, preserves validated qualifying text and abstains on unknowns',()=>{
  const scan=make('50% less sugar',[], '',{evidence:'50% less sugar · Compared with Reference biscuit',claimContext:{uncertain:false,qualifiers:['Compared with Reference biscuit','not printed']}});
  assert.ok(isAnalysis(scan));
  const result=assessClaims(scan)[0];
  assert.equal(result.claim.category,'comparative');
  assert.equal(result.status,'insufficient');
  assert.deepEqual(result.claim.qualifiers,['Compared with Reference biscuit']);
  assert.equal(outcome('Supports bone health').status,'external');
  assert.equal(outcome('Certified organic').status,'external');
  assert.equal(outcome('Festival crunch sensation').status,'no-rule');
  assert.equal(assessClaims(make('Total sugars')).length,0);
});

test('evaluates multiple Indian protein RDA routes and treats percentage of energy as explanatory',()=>{
  const adult={claimContext:{uncertain:false,qualifiers:['For sedentary adults']},evidence:'High protein · For sedentary adults'};
  const weak=outcome('High protein',[nutrition('Protein','3'),nutrition('Energy','450','kcal')]);
  assert.equal(weak.status,'insufficient');
  assert.match(weak.context,/2\.6667% of energy/);
  const result=outcome('High protein',[nutrition('Protein','12','g','Per serving')],'',adult);
  assert.equal(result.status,'supported');
  assert.ok(result.checks.some(x=>x.basis==='serving' && x.status==='pass'));
  const robust=outcome('High protein',[nutrition('Protein','8'),nutrition('Energy','100','kcal')],'',adult);
  assert.equal(robust.status,'supported');
  assert.ok(robust.checks.some(x=>x.basis==='hundred_kcal' && x.status==='pass'));
  const calcium=outcome('Source of calcium',[nutrition('Calcium','150','mg')],'',
    {evidence:'Source of calcium · For sedentary adults',claimContext:adult.claimContext});
  assert.equal(calcium.status,'supported');
});

test('requires both saturated fat conditions on the same basis for cholesterol-free',()=>{
  const withEnergy=[nutrition('Cholesterol','5','mg'),nutrition('Saturated fat','1.5'),nutrition('Energy','135','kcal')];
  assert.equal(outcome('Cholesterol-free',withEnergy).status,'supported');
  assert.equal(outcome('Cholesterol-free',[...withEnergy.slice(0,2),nutrition('Energy','100','kcal')]).status,'discrepancy');
  assert.equal(outcome('Cholesterol-free',withEnergy.slice(0,2)).status,'partial');
  assert.equal(outcome('Sugar-free',[nutrition('Total sugars','≈0.3')]).status,'insufficient');
});

test('compares an explicitly named saved package and preserves reference evidence',()=>{
  const current=make('50% less sugar',[nutrition('Total sugars','5')],'',
    {evidence:'50% less sugar · Compared with Reference biscuit',claimContext:{qualifiers:['Compared with Reference biscuit'],uncertain:false}});
  const reference=make('',[nutrition('Total sugars','10000','mg')],'',{},'Reference biscuit');
  const saved={id:'reference',result:reference,photoCount:1};
  const result=assessClaims(current,[saved])[0];
  assert.equal(result.status,'partial');
  assert.match(result.checks[0].calculation,/= 50%/);
  assert.match(result.context,/Photo 1/);
  assert.equal(assessClaims(current,[saved,{...saved,id:'ambiguous'}])[0].status,'insufficient');
  const different=make('',[nutrition('Total sugars','6')],'',{},'Reference biscuit');
  assert.equal(assessClaims(current,[{...saved,result:different}])[0].status,'discrepancy');
});

test('ingredient claims can flag explicit evidence but cannot establish absence',()=>{
  assert.equal(outcome('No palm oil',[],'Ingredients: Flour, Refined palm oil.').status,'discrepancy');
  assert.equal(outcome('No palm oil',[],'Ingredients: Flour, Sunflower oil.').status,'external');
  assert.equal(outcome('Gluten-free',[],'Ingredients: Rice.').status,'external');
  assert.equal(outcome('No artificial colours',[],'Ingredients: Sugar, Colour (INS 133).').status,'discrepancy');
});

test('validated multi-photo analysis attaches qualifiers to their source and refuses contradictory contexts',()=>{
  const faces=[
    {photo:1,quality:'readable',match:'same_product',identityEvidence:'',observations:[read('product_name','Test biscuit'),read('brand','Test brand'),
      {...read('marketing_claims','Low fat*'),evidence:'Low fat* · As sold',claimContext:{uncertain:false,qualifiers:['As sold']}}]},
    {photo:2,quality:'readable',match:'same_product',identityEvidence:'',observations:[read('product_name','Test biscuit'),read('brand','Test brand')],
      nutrientStatements:[nutrition('Fat','2')]},
  ];
  const scan=normalizeAnalysis({relationship:'same_product',photos:faces},2);
  assert.equal(scan.status,'success');
  const [claim]=assessClaims(scan);
  assert.equal(claim.status,'supported');
  assert.equal(claim.claim.sources[0].photo,1);
  assert.equal(claim.checks[0].evidence[0].photo,2);
  faces[1].observations.push({...read('marketing_claims','Low fat*'),evidence:'Low fat* · As prepared',claimContext:{uncertain:false,qualifiers:['As prepared']}});
  const contradictory=normalizeAnalysis({relationship:'same_product',photos:faces},2);
  assert.equal(assessClaims(contradictory)[0].status,'insufficient');
  scan.readings.find(x=>x.field==='marketing_claims').claimContext.qualifiers.push('Invented quote');
  assert.equal(isAnalysis(scan),false);
});

test('Worker extraction uses one image request and sanitizes linked claim text',async()=>{
  const {analyzeImages}=await import('../worker/gemini.ts');
  const raw={relationship:'same_product',photos:[{photo:1,quality:'readable',match:'same_product',identityEvidence:'',
    observations:[read('product_name','Test biscuit'), {...read('marketing_claims','Low sugar'),claimContext:{qualifiers:['invented'],uncertain:true}}],
    nutrientStatements:[nutrition('Total sugars','2')]}]};
  let calls=0;
  const send=async(_url,init)=>{
    calls++;
    const request=JSON.parse(init.body);
    assert.ok(request.generationConfig.responseJsonSchema.properties.photos.items.properties.observations.items.properties.claimContext);
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(raw)}]}}]});
  };
  const result=await analyzeImages([{mimeType:'image/jpeg',bytes:Uint8Array.of(255,216,255)}],'test-only-key',send);
  assert.equal(calls,1);
  const [claim]=assessClaims(result);
  assert.equal(claim.status,'insufficient');
  assert.deepEqual(claim.claim.qualifiers,[]);
});

test('brand-name disclaimers are not nutrition claims or promotional slogans', () => {
  const result = outcome('This product does not contain gold');
  assert.equal(result.claim.category, 'disclaimer');
  assert.equal(result.status, 'no-rule');
  assert.match(result.verdict, /disclaimer/i);
  assert.equal(outcome('Hand made with love').claim.category, 'promotional');
  assert.equal(outcome('No preservatives').claim.category, 'absence');
  assert.equal(outcome('Does not contain milk').claim.category, 'disclaimer');
});
