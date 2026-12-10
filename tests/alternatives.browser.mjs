import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readCatalogueItem } from '../shared/catalogue.ts';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const port = 5186;
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:['ignore','pipe','inherit']});
const fixture = (code,name,sugar) => readCatalogueItem({code,product_name:name,brands:'Testing',quantity:'300 g',categories_tags:['en:biscuits'],countries_tags:['en:india'],nutrition_data_per:'100g',ingredients_text:'Wheat flour',
  nutriments:{proteins_100g:8,fiber_100g:5,'added-sugars_100g':sugar,sugars_100g:12,'saturated-fat_100g':2,sodium_100g:0.2}},Date.now());
let browser;
try {
  await Promise.race([new Promise(resolve=>server.stdout.on('data',chunk=>{if(chunk.toString().includes(base))resolve();})),
    once(server,'exit').then(()=>{throw new Error('Vite preview did not start.');})]);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(8000);
  await page.goto(base+'/scanner');
  await page.evaluate(()=>localStorage.setItem('foodlens.nutrition-profiles.v1',JSON.stringify({version:1,activeId:'sugar',profiles:[
    {id:'sugar',name:'Lower sugar',goals:['lower_sugar'],allergies:[],custom:''},
    {id:'wheat',name:'Wheat allergy',goals:['lower_sugar'],allergies:['wheat'],custom:''},
  ]})));
  await page.reload();
  let lookups=0;
  let scans=0;
  await page.route('**/api/packaged-food/analyze',route=>{
    scans++;
    return route.fulfill({json:fixture('12345670','First biscuit',8).result});
  });
  await page.route('**/api/packaged-food/catalogue?*',route=>{
    lookups++;
    assert.deepEqual([...new URL(route.request().url()).searchParams.keys()],['category','barcode']);
    return route.fulfill({json:{candidates:[fixture('12345687','Alternative biscuit',2)]}});
  });
  await page.getByLabel('Choose images').setInputFiles('public/packaged-groceries.webp');
  await page.getByRole('button',{name:'Analyze Product'}).click();
  const alternatives=page.getByRole('region',{name:'Better alternatives for you'});
  await alternatives.waitFor();
  assert.equal(lookups,0);
  await alternatives.getByRole('button',{name:'Find alternatives'}).click();
  await alternatives.getByRole('heading',{name:'Alternative biscuit'}).waitFor();
  await alternatives.getByText(/75%/).waitFor();
  await alternatives.getByText('View product details').click();
  await alternatives.getByText('Allergen declaration unavailable.').waitFor();
  await page.getByLabel('Active nutrition profile').selectOption('wheat');
  await alternatives.getByRole('heading',{name:'No sufficiently supported alternatives found.'}).waitFor();
  await page.getByLabel('Active nutrition profile').selectOption('sugar');
  await alternatives.getByRole('heading',{name:'Alternative biscuit'}).waitFor();
  for(const width of [320,390]) {
    await page.setViewportSize({width,height:780});
    assert.ok(await page.getByRole('main').evaluate(el=>el.scrollWidth<=el.clientWidth));
  }
  await alternatives.getByRole('button',{name:'Add to comparison'}).click();
  await page.getByRole('button',{name:'Add to comparison',exact:true}).click();
  await alternatives.getByRole('link',{name:'View comparison'}).click();
  await page.getByRole('heading',{name:'Nutrition comparison'}).waitFor();
  await page.getByRole('button',{name:'Scan actual package'}).waitFor();
  await page.getByRole('link',{name:'Open Food Facts',exact:true}).waitFor();
  await page.reload();
  await page.getByRole('region',{name:'Saved comparison products'}).getByRole('heading',{name:'Alternative biscuit'}).waitFor();
  assert.equal(lookups,1);
  assert.equal(scans,1);
  console.log('Chrome passed opt-in discovery, catalogue evidence, local profile switching, allergy filtering, mobile width, mixed comparison and reload.');
} finally {
  await browser?.close();
  server.kill();
}
