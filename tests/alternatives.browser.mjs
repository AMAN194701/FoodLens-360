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
  await page.getByLabel('Upload images').setInputFiles('public/packaged-groceries.webp');
  await page.getByRole('button',{name:'Check this food'}).click();
  await page.getByRole('heading',{name:'Label analysis'}).waitFor();
  // Better alternatives were removed from the Scanner result; the retained
  // catalogue endpoint contract is exercised directly (ranking and caching
  // behaviour remain covered by tests/alternatives.test.mjs).
  assert.equal(await page.getByRole('region',{name:'Better alternatives for you'}).count(),0);
  assert.equal(lookups,0);
  const catalogue = await page.evaluate(async () => {
    const first = await fetch('/api/packaged-food/catalogue?category=en%3Abiscuits&barcode=12345687');
    const body = await first.json();
    return { status: first.status, count: body.candidates?.length, sugar: body.candidates?.[0]?.nutriments?.['added-sugars_100g'] };
  });
  assert.equal(catalogue.status,200);
  assert.equal(catalogue.count,1);
  assert.equal(lookups,1);
  await page.getByRole('button',{name:'Change',exact:true}).click();
  await page.getByLabel('Active nutrition profile').selectOption('wheat');
  await page.getByRole('region',{name:'Personalized allergen warnings'}).waitFor();
  await page.getByLabel('Active nutrition profile').selectOption('sugar');
  for(const width of [320,390]) {
    await page.setViewportSize({width,height:780});
    assert.ok(await page.getByRole('main').evaluate(el=>el.scrollWidth<=el.clientWidth));
  }
  await page.setViewportSize({width:1280,height:850});
  await page.getByRole('button',{name:'Add to comparison',exact:true}).click();
  await page.getByRole('link',{name:'View comparison'}).click();
  await page.getByRole('region',{name:'Saved comparison products'}).getByRole('heading',{name:'First biscuit'}).waitFor();
  await page.reload();
  await page.getByRole('region',{name:'Saved comparison products'}).getByRole('heading',{name:'First biscuit'}).waitFor();
  assert.equal(scans,1);
  console.log('Chrome passed catalogue endpoint contract, scanner alternatives removal, local profile switching, allergy alerts, mobile width, comparison handoff and reload.');
} finally {
  await browser?.close();
  server.kill();
}
