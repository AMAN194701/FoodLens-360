import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deduplicateReadings, groupNutrients, nutrientView, servingBasis } from '../shared/result-view.ts';
import { buildSummary, validateSummaryOrder } from '../shared/product-summary.ts';

const fact = (field, value, unit = '', photo = 1, evidence = value) => ({field, value, unit, photo, evidence, basis:''});
const amount = (id, value, unit, basis='Per 100 g', operator='=', photo=1) => ({
  id, originalName:id, normalizedName:null, category:'other', value, unit, basis, operator, photo,
  printedValue: `${operator === '=' ? '' : operator}${value}`, evidence:`${id} ${value} ${unit} ${basis}`,
});
const label = (readings, nutrients) => ({readings,nutrients,conflicts:[],nutrientConflicts:[]});

test('identical facts collect all evidence without collapsing disagreements', () => {
  const result = deduplicateReadings([fact('brand','Example'),fact('brand',' example ','',2),fact('brand','Different','',3),
    fact('mrp','50','₹',1),fact('mrp','75','₹',2)]);
  assert.deepEqual(result.map(({ value, sources }) => [value,sources.map(({photo})=>photo)]),
    [['Example',[1,2]],['Different',[3]],['50',[1]],['75',[2]]]);
});

test('sorts compatible mass values by declared bound and leaves dimensions and bases separate', () => {
  const groups = groupNutrients(nutrientView([
    amount('smaller', 800, 'mg'), amount('larger', 2, 'g', 'Per 100 g', '<'),
    amount('micro', 900000, 'mcg'), amount('energy', 400, 'kcal'),
    amount('serving', 20, 'g', 'Per serving'),
  ], 'printed', undefined));
  assert.deepEqual(groups.map(({entries})=>entries.map(({id})=>id)), [['larger','micro','smaller'],['energy'],['serving']]);
});

test('converts only compatible printed bases and preserves bounds, zero and original evidence', () => {
  const serving = servingBasis([fact('serving_size','18.8','g',1,'Serving size 18.8 g')],[]);
  const result = nutrientView([
    amount('energy',462,'kcal'), amount('fat',3,'g','Per 100 g','<'),
    amount('trans_fat',0,'g'), amount('prepared',5,'g','Per 100 g with milk'),
    amount('vitamin',10,'mg','Per 100 mL'), amount('sodium',220,'mg'),
    amount('sodium',40,'mg','Per serving (18.8 g)'),
  ], 'serving', serving);
  assert.deepEqual(result.map(({id,value,operator,calculated})=>[id,value,operator,calculated]), [
    ['energy',86.856,'=',true], ['fat',0.564,'<',true], ['trans_fat',0,'=',true], ['sodium',40,'=',false],
  ]);
  assert.equal(result[0].sources[0].photo,1);
  assert.equal(servingBasis([fact('serving_size','30','g',1,'Serving: 30 g prepared with milk')],[]),undefined);
  assert.equal(servingBasis([fact('serving_size','20','g'),fact('serving_size','30','g',2)],[]),undefined);
});

test('volume conversion never assumes a density and reference percentages never scale', () => {
  const serving = servingBasis([fact('serving_size','250','mL',1,'Serving size 250 mL')],[]);
  const rda = {value:25,operator:'=',printedValue:'25',heading:'% RDA per serving'};
  const result = nutrientView([{...amount('iron',5,'mg','Per serving (250 mL)'),rda},amount('protein',5,'g')], 'hundred_ml', serving);
  assert.equal(result.length,1);
  assert.equal(result[0].value,2);
  assert.equal(result[0].rda,undefined);
});

test('summary prioritization accepts only offered IDs and keeps conclusions backed by sources', () => {
  const data = label([fact('product_name','Example Bites'),fact('declared_allergens','Milk','','2','Contains milk')],
    [amount('fibre',4,'g'),amount('sodium',500,'mg'),amount('energy',250,'kcal')]);
  const summary = buildSummary(data);
  assert.match(summary.caution, /milk/i);
  assert.match(summary.guidance, /same basis/i);
  assert.ok(summary.points.length);
  assert.ok(summary.points.every(({photos})=>photos.length));
  const [point] = summary.points;
  assert.deepEqual(validateSummaryOrder([point.id,'made_up','eat_without_restrictions',point.id],summary.points),[point.id]);
  assert.match(buildSummary(label([],[])).caution,/not assessed/i);
});

// Reference fixtures use selected package-facing data only. Production logic
// has no product-specific constants.
test("Horlicks Women's Plus reference keeps powder values and preparation separate", async () => {
  const { normalizeAnalysis } = await import('../shared/packaged-food.ts');
  // Caramel reference: https://bbnow.bigbasket.com/pd/40186468/womens-horlicks-womens-plus-caramel-750-g/
  const front = { photo:1, quality:'readable', match:'same_product', identityEvidence:'',
    observations:[fact('product_name',"Horlicks Women's Plus"),fact('brand','Horlicks')] };
  const back = { ...front, photo:2, observations:[...front.observations,
    fact('serving_size','30','g',2,'Serving size 30 g'),
    fact('preparation_instructions','Mix with 200 mL milk','','2','Mix with 200 mL milk')],
    nutritionTables:[{headings:['Per 100 g powder'], rows:[
      {label:'Total Fat (g)',unit:'',cells:['<3']},
      {label:'Added Sugars (g)',unit:'',cells:['0']},
      {label:'Calcium (mg)',unit:'',cells:['1000']},
      {label:'Vitamin D (mcg)',unit:'',cells:['16.7']},
      {label:'Vitamin K2 (mcg)',unit:'',cells:['91.7']},
    ]}] };
  const result = normalizeAnalysis({ relationship:'same_product', photos:[front,back] },2);
  assert.equal(result.status,'success');
  assert.equal(deduplicateReadings(result.readings).find(({field})=>field==='brand').sources.length,2);
  assert.deepEqual(nutrientView(result.nutrients,'serving',servingBasis(result.readings,result.conflicts))
    .map(({id,value,operator})=>[id,value,operator]), [['fat',0.9,'<'], ['added_sugars',0,'='],
      ['calcium',300,'='], ['vitamin_d',5.01,'='], ['vitamin_k2',27.51,'=']]);
  const summary = buildSummary(result);
  assert.ok(summary.points.some(({text})=>/vitamin k2/i.test(text)));
  assert.match(summary.overview, /calcium and vitamin D/i);
  assert.match(summary.guidance, /preparation instructions/i);
  assert.doesNotMatch(summary.overview + summary.guidance + summary.useful, /prevent|cure|buy this/i);
});

test('Parle-G Gold reference retains biscuit portion values, wheat and milk evidence', async () => {
  const { normalizeAnalysis } = await import('../shared/packaged-food.ts');
  // Serving size and energy/protein cross-check: https://blinkit.com/prn/parle-g-gold-biscuit/prid/18357
  const result = normalizeAnalysis({ relationship:'same_product', photos:[{
    photo:1, quality:'readable', match:'same_product', identityEvidence:'',
    observations:[fact('product_name','Parle-G Gold'),fact('serving_size','18.8','g',1,'Serving size 18.8 g'),
      fact('declared_allergens','Wheat and milk','',1,'Contains wheat and milk')],
    nutritionTables:[{headings:['Per 100 g'],rows:[
      {label:'Energy (kcal)',unit:'',cells:['462']}, {label:'Protein (g)',unit:'',cells:['6.7']},
      {label:'Added sugars (g)',unit:'',cells:['26.9']}, {label:'Trans fat (g)',unit:'',cells:['0']},
    ]}],
  }] },1);
  assert.equal(result.status,'success');
  assert.deepEqual(nutrientView(result.nutrients,'serving',servingBasis(result.readings,result.conflicts))
    .map(({value})=>value),[86.856,1.2596,5.0572,0]);
  assert.match(buildSummary(result).caution,/wheat and milk/i);
});

test('Gemini may prioritize approved points but cannot insert new conclusions, and quota failure is harmless', async () => {
  const { prioritizeSummary } = await import('../worker/gemini.ts');
  const data = { status:'success', issues:[], ...label([], [amount('fibre',4,'g'),amount('sodium',500,'mg'),amount('energy',250,'kcal')]) };
  const ranked = await prioritizeSummary(data,'test-key', async (_url, options) => {
    const request = JSON.parse(options.body);
    assert.equal(request.contents[0].parts.some(({ inlineData }) => inlineData),false);
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({ids:['amount-1','unapproved','amount-0']})}]}}]});
  });
  assert.deepEqual(ranked,['amount-1','amount-0']);
  assert.deepEqual(await prioritizeSummary(data,'test-key',async () => new Response(null,{status:429})),[]);
});

test('consumer insights respond to nutrients, ingredients and warnings without confusing traces with ingredients', () => {
  const fortified = buildSummary(label([
    fact('product_name','Fortified Powder'),
    fact('ingredients','Milk solids, cocoa','',1,'Ingredients: Milk solids, cocoa'),
    fact('precautionary_allergens','May contain traces of soy','',2),
    fact('warnings','Do not use if seal is broken','',2),
  ], [amount('calcium',300,'mg'),amount('vitamin_d',5,'mcg'),amount('added_sugars',0,'g')]));
  assert.match(fortified.overview,/calcium and vitamin D/i);
  assert.ok(fortified.points.some(({text})=>/build and maintain bones/i.test(text)));
  assert.match(fortified.ingredientConcern.text,/milk solids/i);
  assert.match(fortified.caution,/possible traces.*soy/i);
  assert.equal(fortified.declared,false);

  const snack = buildSummary(label([
    fact('product_name','Oat Bites'),fact('ingredients','Oats, sugar','',1),
    fact('declared_allergens','Wheat','',1,'Contains wheat'),
  ],[amount('carbohydrates',65,'g'),amount('added_sugars',20,'g'),amount('fibre',4,'g')]));
  assert.match(snack.overview,/fibre/i);
  assert.ok(snack.points.some(({text})=>/added sugar/i.test(text)));
  assert.match(snack.useful,/fibre/i);
  assert.doesNotMatch(snack.overview,/calcium/);
  assert.match(snack.caution,/wheat/i);
});

test('bounded or unfamiliar nutrients do not produce invented benefits', () => {
  const result = buildSummary(label([], [amount('calcium',3,'mg','Per serving','<'),
    {...amount('label:mystery',42,'mg'), category:'vitamins'}]));
  assert.equal(result.points.some(({kind})=>kind==='positive'),false);
  assert.doesNotMatch(result.overview,/bones|prevents|treats/i);
});

test('a prepared-only panel does not suggest that the product alone supplies nutrients from added ingredients', () => {
  const data = label([fact('preparation_instructions','Mix with milk')], [
    amount('calcium',250,'mg','Per serving prepared with milk'),
  ]);
  const summary = buildSummary(data);
  assert.match(summary.overview,/prepared product/i);
  assert.doesNotMatch(summary.overview,/provides calcium/i);
  assert.equal(summary.points.some(({kind})=>kind==='positive'),false);
});

test('sugar-heavy confectionery does not get a protein recommendation or duplicate sugar warnings', () => {
  const summary = buildSummary(label([fact('product_name','Example chocolate candy')], [
    amount('energy',468,'kcal'), amount('carbohydrates',75.1,'g'), amount('sugars',70,'g'),
    amount('added_sugars',61.6,'g'), amount('fat',17.5,'g'), amount('protein',3.6,'g'),
  ]), ['high_protein','lower_sugar']);
  assert.equal(summary.verdict,'Best enjoyed occasionally');
  assert.equal(summary.points.filter(({kind})=>kind==='positive').length,0);
  assert.equal(summary.points.filter(({text})=>/sugar/i.test(text)).length,1);
  assert.doesNotMatch(summary.guidance,/additional protein|protein source/i);
});

test('a small printed serving prevents a misleading density-only protein benefit', () => {
  const summary = buildSummary(label([fact('serving_size','5','g')], [amount('protein',15,'g')]));
  assert.equal(summary.points.some(({kind})=>kind==='positive'),false);
  assert.match(summary.verdict,/insufficient/i);
});

test('a chocolate-flavoured powder can show a supported protein benefit', () => {
  const summary = buildSummary(label([fact('product_name','Chocolate protein powder'),fact('serving_size','30','g')], [
    amount('protein',75,'g'), amount('fibre',3,'g'), amount('added_sugars',2,'g'),
  ]), ['high_protein']);
  assert.equal(summary.verdict,'Better aligned with your goals');
  assert.ok(summary.points.some(({kind,text})=>kind==='positive' && /protein/i.test(text)));
});

test('safe basis spellings group by meaning without including prepared or percentage headings', async () => {
  const { extractNutrients } = await import('../shared/nutrients.ts');
  for (const [heading, view] of [
    ['PER 100 GMS','hundred_g'],['PER 100 GM','hundred_g'],['Per 100 g','hundred_g'],
    ['Per 100g','hundred_g'],['Per 100 grams','hundred_g'],['Per serving','serving'],
    ['Amount/serving','serving'],['Per 100 ml','hundred_ml'],
  ]) {
    const nutrients = extractNutrients({ nutritionTables:[{ headings:[heading], rows:[
      {label:'Dietary fibre',unit:'g',cells:['<2,5']},{label:'Added sugar',unit:'g',cells:['0']},
    ] }] },1);
    assert.deepEqual(nutrientView(nutrients,view).map(({value,operator,basis})=>[value,operator,basis]),[[2.5,'<',heading],[0,'=',heading]]);
  }
  for (const heading of ['PER 100 GMS prepared with milk','%RDA per 100 g','Per 100 mg']) {
    assert.equal(nutrientView([amount('protein',10,'g',heading)],'hundred_g').length,0);
  }
});
