import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {normalizeAnalysis} from '../shared/packaged-food.ts';
import {readCatalogueItem} from '../shared/catalogue.ts';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const port=5190;
const base=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:['ignore','pipe','inherit']});
const reading=(field,value,unit='',evidence=value)=>({field,value,unit,evidence,basis:''});
const scan=normalizeAnalysis({relationship:'same_product',photos:[{photo:1,quality:'readable',match:'same_product',identityEvidence:'',
  observations:[reading('product_name','Original biscuit'),reading('brand','Test foods'),reading('package_weight','300','g','Net weight 300 g'),
    reading('marketing_claims','Low sugar'),reading('declared_allergens','દૂધ','','એલર્જન: દૂધ'),reading('precautionary_allergens','Soy','','May contain soy')],
  ingredientsEvidence:'સામગ્રી: ઘઉંનો લોટ, ખાંડ, દૂધ.',
  nutrientStatements:[['Protein','8','g'],['Fibre','5','g'],['Added sugars','8','g'],['Total sugars','12','g'],['Sodium','200','mg'],['Saturated fat','2','g']]
    .map(([name,amount,unit])=>({name,amount,unit,basis:'Per 100 g',evidence:`${name} ${amount} ${unit} Per 100 g`}))}]},1);
const alternative=readCatalogueItem({code:'12345687',product_name:'Alternative biscuit',brands:'Test foods',quantity:'150 g',
  categories_tags:['en:biscuits'],countries_tags:['en:india'],nutrition_data_per:'100g',ingredients_text:'Wheat flour',
  nutriments:{proteins_100g:8,fiber_100g:5,'added-sugars_100g':0,sugars_100g:6,sodium_100g:0.2,'saturated-fat_100g':2}},Date.now());

let browser;
try {
  await Promise.race([new Promise((resolve)=>server.stdout.on('data',(chunk)=>{if(chunk.toString().includes(base))resolve();})),
    once(server,'exit').then(()=>{throw new Error('Vite preview did not start.');})]);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(8000);
  let scans=0;
  let catalogues=0;
  await page.route('**/api/packaged-food/analyze',route=>{scans++;return route.fulfill({json:scan});});
  await page.route('**/api/packaged-food/catalogue?*',route=>{
    const url=new URL(route.request().url());
    assert.deepEqual([...url.searchParams.keys()],['category']);
    catalogues++;
    return catalogues===1 ? route.abort() : route.fulfill({json:{candidates:[alternative]}});
  });
  await page.goto(base+'/scanner');
  await page.evaluate(()=>localStorage.setItem('foodlens.nutrition-profiles.v1',JSON.stringify({version:1,activeId:'milk',profiles:[
    {id:'milk',name:'Milk allergy',goals:[],allergies:['milk'],custom:''},
    {id:'sugar',name:'Lower sugar',goals:['lower_sugar'],allergies:[],custom:''},
  ]})));
  await page.reload();
  await page.getByLabel('Choose images').setInputFiles('public/packaged-groceries.webp');
  await page.getByRole('button',{name:'Analyze Product'}).click();
  await page.getByRole('button',{name:'Save scan for later'}).click();
  await page.getByRole('status').getByText('Scan saved in this browser').waitFor();
  await page.getByRole('button',{name:'Add to basket',exact:true}).click();
  await page.getByRole('link',{name:'View basket',exact:true}).click();
  await page.getByRole('heading',{name:'Smart Grocery Basket'}).waitFor();
  const products=page.getByRole('region',{name:'Basket products'});
  await products.getByRole('heading',{name:'Original biscuit'}).waitFor();
  await page.getByText(/full cost and remaining budget are unknown/).waitFor();
  await page.getByLabel('Total grocery budget (INR)').fill('80');
  await products.getByLabel('Purchase price per pack (INR)').fill('60');
  await page.getByLabel('Shopping for').selectOption('household');
  await page.getByRole('checkbox',{name:'Lower sugar'}).check();
  await page.getByText(/Milk allergy: confirmed allergy conflict/).waitFor();
  await page.getByText(/Savings mode also requires a supported nutrition improvement/).waitFor();
  await page.getByRole('button',{name:'Optimize Basket'}).click();
  await page.getByRole('heading',{name:'No feasible basket found'}).waitFor();
  await products.getByText('People who will use this product').click();
  await products.getByRole('checkbox',{name:'Lower sugar'}).check();
  await products.getByText('Intended for Lower sugar.').waitFor();
  await products.getByText('Substitution preferences').click();
  await products.getByRole('checkbox',{name:'Allow different pack sizes'}).check();
  await products.getByRole('button',{name:'Review alternatives'}).click();
  await page.getByRole('button',{name:'Search Open Food Facts'}).click();
  await page.getByText('The catalogue could not be reached. Saved scans remain available.').waitFor();
  await page.getByRole('button',{name:'Search Open Food Facts'}).click();
  await page.getByText('Nutrition-only suggestion until a purchase price is entered.').waitFor();
  await page.getByLabel('Purchase price (INR)',{exact:true}).fill('22');
  await page.getByRole('button',{name:'Save price',exact:true}).click();
  await page.getByText('2 packs · INR 44.00').waitFor();
  await page.getByRole('button',{name:'Optimize Basket'}).click();
  await page.getByText(/₹16\.00 saved/).waitFor();
  await page.getByText('Original biscuit → Alternative biscuit').click();
  await page.getByText('24 g less added sugars (100%)').waitFor();
  assert.equal(await products.getByRole('heading',{name:'Original biscuit'}).count(),1);
  await page.getByText('Save or restore a named basket').click();
  await page.getByLabel('Basket name').fill('First trip');
  await page.evaluate(()=>{
    window.basketSetItem=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='foodlens.basket.v1') throw new DOMException('Quota fixture','QuotaExceededError');
      window.basketSetItem.call(this,key,value);
    };
  });
  await page.getByRole('button',{name:'Save basket',exact:true}).click();
  await page.getByRole('alert').filter({hasText:/last saved basket/}).waitFor();
  assert.equal(await page.getByLabel('Basket name').inputValue(),'First trip');
  assert.equal(await page.getByText('Named basket saved.',{exact:true}).count(),0);
  await page.evaluate(()=>{Storage.prototype.setItem=window.basketSetItem;});
  await page.getByRole('button',{name:'Save basket',exact:true}).click();
  // Saving a plan invalidates old proposals like other basket edits.
  await page.getByRole('button',{name:'Optimize Basket'}).click();
  await page.getByRole('button',{name:'Apply Optimized Basket'}).click();
  await products.getByRole('heading',{name:'Alternative biscuit'}).waitFor();
  assert.equal(await products.getByLabel('Packages').inputValue(),'2');
  await page.reload();
  await products.getByRole('heading',{name:'Alternative biscuit'}).waitFor();
  await page.getByRole('button',{name:'Restore Original Basket'}).click();
  await products.getByRole('heading',{name:'Original biscuit'}).waitFor();
  await page.locator('.claim-comparison > summary').click();
  await page.locator('.claim-comparison').getByText('Potential discrepancy',{exact:true}).waitFor();
  await page.getByLabel('Colour theme').selectOption('dark');
  await page.setViewportSize({width:320,height:780});
  assert.ok(await page.getByRole('main').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.getByRole('button',{name:'Clear basket',exact:true}).click();
  await page.getByRole('button',{name:'Confirm clear'}).click();
  await page.getByRole('heading',{name:'Your basket is empty'}).waitFor();
  await page.getByText('Save or restore a named basket').click();
  await page.getByRole('button',{name:'Restore First trip'}).click();
  await products.getByRole('heading',{name:'Original biscuit'}).waitFor();
  await page.getByRole('button',{name:'Add Product',exact:true}).click();
  await page.getByLabel('Search by product or brand').fill('Alternative');
  await page.getByRole('button',{name:'Add to basket',exact:true}).click();
  await products.getByRole('heading',{name:'Alternative biscuit'}).waitFor();
  assert.equal(scans,1);
  assert.equal(catalogues,2);
  await products.getByRole('button',{name:'Remove Alternative biscuit from basket'}).click();
  await page.getByRole('button',{name:'Open navigation'}).click();
  await page.getByRole('link',{name:'Food Scanner',exact:true}).click();
  await page.getByLabel('Active nutrition profile').selectOption('sugar');
  await page.getByLabel('Choose images').setInputFiles('public/packaged-groceries.webp');
  await page.getByRole('button',{name:'Analyze Product'}).click();
  await page.getByRole('button',{name:'Add to comparison',exact:true}).click();
  const alternatives=page.getByRole('region',{name:'Better alternatives for you'});
  await alternatives.getByRole('button',{name:'Find alternatives'}).click();
  await alternatives.getByRole('button',{name:'Add to basket',exact:true}).click();
  await alternatives.getByRole('link',{name:'In basket',exact:true}).waitFor();
  await alternatives.getByRole('button',{name:'Add to comparison',exact:true}).click();
  await alternatives.getByRole('link',{name:'View comparison',exact:true}).click();
  const comparison=page.getByRole('region',{name:'Saved comparison products'});
  await comparison.getByRole('button',{name:'Add to basket',exact:true}).click();
  await comparison.getByRole('link',{name:'In basket',exact:true}).first().click();
  await products.getByRole('heading',{name:'Alternative biscuit',exact:true}).waitFor();
  assert.equal(await products.getByRole('heading',{name:'Alternative biscuit',exact:true}).count(),1);
  assert.equal(scans,2);
  assert.equal(catalogues,3); // The full reload cleared the in-memory browser cache.
  console.log('Chrome passed grocery scan reuse, missing prices, household allergy constraints, catalogue recovery, integer replacement, proposal review and restore, claim evidence, and mobile dark layout.');
} finally {
  await browser?.close();
  server.kill();
}
