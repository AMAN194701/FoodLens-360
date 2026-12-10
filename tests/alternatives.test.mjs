import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readCatalogueItem} from '../shared/catalogue.ts';
import {rankAlternatives} from '../src/features/alternatives/rank.ts';
const raw=(code, sugar, name) => ({code,product_name:name,brands:'Example',quantity:'300 g',categories_tags:['en:biscuits'],countries_tags:['en:india'],nutrition_data_per:'100g',
  nutriments:{proteins_100g:8,fiber_100g:5,'added-sugars_100g':sugar,sugars_100g:12,'saturated-fat_100g':2,sodium_100g:0.2},
  ingredients_text:'Wheat flour',allergens_tags:['en:gluten'], traces_tags:['en:milk']});
test('checks barcode and preserves normalized amounts and added sugar zero',()=>{
  const item=readCatalogueItem(raw('12345670',0,'First biscuit'),1);
  assert.equal(item.result.nutrients.find(x=>x.id==='added_sugars').value,0);
  assert.equal(item.result.nutrients.find(x=>x.id==='sodium').unit,'g');
  assert.equal(readCatalogueItem(raw('12345671',0,'Invalid'),1),undefined);
});
test('ranks a real evidence structure, excludes itself, unknown sugar and allergy conflicts',()=>{
  const source=readCatalogueItem(raw('12345670',8,'First biscuit'),1);
  const better=readCatalogueItem(raw('12345687',2,'Second biscuit'),1);
  const missing=readCatalogueItem(raw('12345694',undefined,'Third biscuit'),1);
  const compare=(allergies)=>rankAlternatives(source.result,[source, better,missing], 'en:biscuits',{goals:['lower_sugar'],allergies});
  assert.deepEqual(compare([]).items.map(x=>x.product.id),[better.id]);
  assert.equal(compare([]).items[0].improvements.find(x=>x.id==='added_sugars').percent,75);
  assert.equal(compare(['milk']).items.length,0);
});

test('preserves volume and bounded evidence without assuming a mass conversion',()=>{
  const record=raw('12345670',0,'Apple juice');
  record.quantity='300 ml';
  record.nutrition_data_per='100ml';
  record.nutriments['fiber_modifier']='<';
  const item=readCatalogueItem(record,1);
  const fibre=item.result.nutrients.find(x=>x.id==='fibre');
  assert.equal(fibre.basis,'Per 100 mL');
  assert.equal(fibre.operator,'<');
  assert.match(fibre.evidence,/Open Food Facts/);
  assert.equal(readCatalogueItem({...record,quantity:'300 g'},1).result.nutrients.length,0);
  assert.equal(readCatalogueItem({...record,product_name:record.code},1),undefined);
});

test('filters the India market, duplicate sizes, incompatible categories, and unknown allergies',()=>{
  const make=(code,name,overrides={})=>readCatalogueItem({...raw(code,0,name),...overrides},1);
  const source=readCatalogueItem(raw('12345670',8,'First biscuit'),1);
  const items=[
    make('12345687','Second biscuit 200g'),
    make('12345694','Second biscuit 400 g'),
    make('12345700','Second cocoa biscuit'),
    make('12345717','Foreign biscuit',{countries_tags:['en:france']}),
    make('12345724','Chocolate',{categories_tags:['en:chocolates']}),
    make('12345731','Unverified biscuit',{allergens_tags:[],traces_tags:[]}),
  ];
  assert.ok(items.every(Boolean));
  const ranked=rankAlternatives(source.result,items,'en:biscuits',{goals:['lower_sugar'],allergies:[]});
  assert.equal(ranked.items.length,3);
  assert.equal(ranked.rejected['Duplicate formulation'],1);
  assert.equal(ranked.rejected['Different or uncertain category or market'],2);
  const allergy=rankAlternatives(source.result,items.slice(-1),'en:biscuits',{goals:['lower_sugar'],allergies:['milk']});
  assert.equal(allergy.rejected['Allergy information is unknown or incomplete'],1);
  assert.equal(rankAlternatives(source.result,items,'en:biscuits',{goals:['high_protein'],allergies:[]}).items.length,0);
});

test('Worker fixes the upstream host, reads matching GTIN and coalesces repeat requests',async()=>{
  const {createCatalogueHandler}=await import('../worker/catalogue.ts');
  const route=createCatalogueHandler();
  const request=new Request('https://example.org/api/packaged-food/catalogue?category=en:biscuits&barcode=12345670');
  const calls=[];
  const data=raw('12345670',0,'First biscuit');
  const send=async(url,options)=>{
    calls.push(url.pathname);
    assert.equal(url.hostname,'world.openfoodfacts.org');
    assert.match(options.headers['User-Agent'],/FoodLens360/);
    return Response.json(url.pathname.endsWith('.json') ? {product:data} : {products:[data]});
  };
  const results=await Promise.all([route(request,send),route(request,send),route(request,send)]);
  for(const response of results) {
    const body=await response.json();
    assert.equal(body.identified.source.url,'https://world.openfoodfacts.org/product/12345670');
    assert.equal(body.candidates.length,1);
  }
  await route(request,send);
  assert.deepEqual(calls,['/api/v2/product/12345670.json','/api/v2/search']);
  assert.equal((await route(new Request(request.url+'&url=https://other.example.com'),send)).status,400);
});

test('handles upstream quota, malformed JSON and bounded network retry',async()=>{
  const {createCatalogueHandler}=await import('../worker/catalogue.ts');
  const request=new Request('https://example.org/api/packaged-food/catalogue?category=en:biscuits');
  const limit=createCatalogueHandler();
  let quotaCalls=0;
  const rate=async()=>{quotaCalls++;return new Response(null,{status:429,headers:{'Retry-After':'17'}});};
  const first=await limit(request,rate);
  assert.equal(first.status,429);
  assert.equal(first.headers.get('Retry-After'),'17');
  assert.equal((await limit(request,rate)).status,429);
  assert.equal(quotaCalls,1);
  const invalid=await createCatalogueHandler()(request,async()=>new Response('not JSON'));
  assert.deepEqual((await invalid.json()).candidates,[]);
  let calls=0;
  const offline=await createCatalogueHandler()(request,async()=>{calls++;throw new Error('offline');});
  assert.equal(calls,2);
  assert.match((await offline.json()).error,/temporarily unavailable/);
});

test('shows an increase in total sugar separately and never resolves a safety conflict with score',()=>{
  const source=readCatalogueItem(raw('12345670',8,'First biscuit'),1);
  const input=raw('12345687',0,'Second biscuit');
  input.nutriments.sugars_100g=15;
  const candidate=readCatalogueItem(input,1);
  const profile={goals:['lower_sugar'],allergies:[]};
  const {items}=rankAlternatives(source.result,[candidate],'en:biscuits',profile);
  assert.ok(items[0].tradeoffs.some(x=>x.label==='Total sugars' && x.delta===3));
  assert.equal(rankAlternatives(source.result,[candidate],'en:biscuits',{...profile,allergies:['wheat']}).rejected['Confirmed allergy conflict'],1);
});
