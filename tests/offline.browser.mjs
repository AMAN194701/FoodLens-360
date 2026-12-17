import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {sample} from './coach-fixtures.mjs';
import {readCatalogueItem} from '../shared/catalogue.ts';
import {readAssetHeaders} from '../scripts/security-headers.ts';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const fixture=sample('Offline');
fixture.result.readings.push({field:'declared_allergens',value:'દૂધ',evidence:'Contains: દૂધ',photo:1,unit:'',basis:''});
let requests=0;
let catalogueRequests=0;
const alternative=readCatalogueItem({code:'12345687',product_name:'Cached biscuit',brands:'Testing',quantity:'100 g',
  categories_tags:['en:biscuits'],countries_tags:['en:india'],nutrition_data_per:'100g',ingredients_text:'Wheat flour',
  nutriments:{proteins_100g:30,fiber_100g:10,'added-sugars_100g':0,sugars_100g:1,'saturated-fat_100g':1,sodium_100g:0}},Date.now());
let releaseUpload;
let blockUpload=false;
let update=false;
const types={html:'text/html',js:'application/javascript',css:'text/css',svg:'image/svg+xml',webmanifest:'application/manifest+json',png:'image/png',webp:'image/webp'};
const headers=readAssetHeaders(await readFile('dist/_headers','utf8'));
const server=createServer(async (request,response)=>{
  const path=new URL(request.url,'http://localhost').pathname;
  if(path==='/api/packaged-food/analyze' && request.method==='POST'){
    requests++;
    request.resume();
    if(blockUpload) await new Promise((resolve)=>{releaseUpload=resolve;});
    response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(fixture.result));return;
  }
  if(path==='/api/packaged-food/catalogue'){
    catalogueRequests++;
    response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({candidates:[alternative]}));return;
  }
  if(path.startsWith('/api/')){
    response.writeHead(503,{'Content-Type':'application/json'}).end('{"error":"test unavailable"}');return;
  }
  try {
    const file=join('dist',path==='/'?'/index.html':path);
    let result;
    try {result=await readFile(file);} catch {if(path.includes('.'))throw new Error('asset missing');}
    if(!result){response.writeHead(200,{...headers,'Content-Type':'text/html'}).end(await readFile('dist/index.html'));return;}
    if(path==='/sw.js' && update)result=Buffer.from(result.toString().replace(/foodlens-shell-[a-f0-9]+/,'foodlens-shell-test-update'));
    response.writeHead(200,{...headers,'Content-Type':types[(path==='/'?'index.html':path).split('.').at(-1)] ?? 'application/octet-stream','Cache-Control':'no-cache'}).end(result);
  } catch {response.writeHead(404).end();}
});

await new Promise((resolve)=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  const desktop=await browser.newContext({viewport:{width:1280,height:850}});
  const page=await desktop.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(base);
  await page.evaluate(async()=>{
    const registration=await navigator.serviceWorker.ready;
    if(!navigator.serviceWorker.controller)await new Promise((resolve)=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
    if(!registration.active)throw new Error('No active service worker');
  });
  const cacheNames=await page.evaluate(()=>caches.keys());
  assert.equal(cacheNames.filter((name)=>name.startsWith('foodlens-shell-')).length,1);
  const paths=await page.evaluate(async(name)=>(await (await caches.open(name)).keys()).map((request)=>new URL(request.url).pathname),cacheNames[0]);
  let cacheBytes=0;
  for(const path of paths)cacheBytes+=(await stat(join('dist',path))).size;
  assert.ok(paths.includes('/index.html'));
  assert.ok(!paths.includes('/_headers'));
  assert.equal(await page.evaluate(async (name) => (await (await caches.open(name)).match('/index.html')).headers.get('content-security-policy'), cacheNames[0]), headers['content-security-policy']);
  assert.ok(paths.every((path)=>!path.includes('optimizer.worker')));
  assert.ok(paths.every((path)=>!path.startsWith('/api/')));
  const locale=page.locator('.page-header-actions select, .locale-tools select');
  const localeStart=performance.now();
  await locale.selectOption('hi');
  await page.getByRole('navigation',{name:'मुख्य नेविगेशन'}).getByRole('link',{name:'खाद्य स्कैनर'}).waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'),'hi');
  const localeMs=performance.now()-localeStart;
  await page.reload();
  assert.equal(await locale.inputValue(),'hi');
  await locale.selectOption('en');

  await page.evaluate((data)=>{
    const entries=[{id:data.id,product:data,scannedAt:'2026-12-10T12:00:00.000Z'}];
    localStorage.setItem('foodlens.scan-history.v1',JSON.stringify({version:1,entries}));
    localStorage.setItem('foodlens.nutrition-profiles.v1',JSON.stringify({version:1,activeId:'home',profiles:[
      {id:'home',name:'Offline profile',goals:['high_protein'],allergies:['wheat','milk'],custom:''},{id:'neutral',name:'Offline neutral',goals:['lower_sugar'],allergies:[],custom:''}]}));
    localStorage.setItem('foodlens.comparison.v1',JSON.stringify({version:1,products:[data,{...data,id:'second'}]}));
  },fixture);
  await desktop.setOffline(true);
  let start=performance.now();
  await page.goto(base+'/history');
  await page.getByRole('heading',{name:'Scan History'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Edit label values'}).count(),0);
  const offlineMs=performance.now()-start;
  start=performance.now();
  await page.getByRole('button',{name:'Reopen analysis'}).click();
  await page.getByRole('heading',{name:'Ingredient Intelligence'}).waitFor();
  const reopenMs=performance.now()-start;
  await page.getByRole('region',{name:'FoodLens Match Score'}).waitFor();
  await page.getByText(/wheat/i).first().waitFor();
  const personalWarnings=page.getByRole('region',{name:'Personalized allergen warnings'});
  await personalWarnings.getByRole('heading',{name:'Direct matches in declared allergens'}).waitFor();
  assert.match(await personalWarnings.innerText(),/Milk · દૂધ/);
  await page.getByRole('heading',{name:'Marketing Claim Verification'}).waitFor();
  for(const [route,title] of [['/comparison','Which one is better?'],['/coach','A meal plan made for you']]){
    await page.goto(base+route);
    await page.getByRole('heading',{name:title,exact:true}).waitFor();
  }
  await locale.selectOption('gu');
  await page.getByRole('button',{name:'આગળ વધો'}).click();
  await page.getByRole('button',{name:'આગળ વધો'}).click();
  await page.getByRole('button',{name:'મારી ભોજન યોજના બનાવો'}).click();
  await page.getByRole('heading',{name:'સોમવાર'}).waitFor();
  await locale.selectOption('en');

  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const seed=indexedDB.open('foodlens-offline',2);
    seed.onupgradeneeded=()=>{ if(!seed.result.objectStoreNames.contains('scan-drafts')) seed.result.createObjectStore('scan-drafts',{keyPath:['owner','id']}).createIndex('workspace','owner'); };
    seed.onsuccess=()=>{
      const db=seed.result;
      const tx=db.transaction('scan-drafts','readwrite');
      const store=tx.objectStore('scan-drafts');
      const files=[new File(['test'],'test.jpg',{type:'image/jpeg'})];
      store.put({version:1,owner:'other-account',id:'private-other',createdAt:1,updatedAt:1,files,photoCount:1});
      store.put({version:1,owner:'guest',id:'guest-old',createdAt:1,updatedAt:1,files,photoCount:1});
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onerror=()=>reject(tx.error);
    };
    seed.onerror=()=>reject(seed.error);
  }));
  await page.goto(base+'/history');
  await page.locator('summary').filter({hasText:'Saved drafts & storage'}).click();
  await page.getByRole('button',{name:'Open draft',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Open draft',exact:true}).count(),1);
  await page.getByRole('button',{name:'Delete draft',exact:true}).click();
  await page.getByRole('button',{name:'Confirm deletion',exact:true}).click();
  await page.getByText('Draft deleted.').waitFor();
  await page.getByText('You are offline. Saved records and local tools still work.').waitFor();
  await page.goto(base+'/scanner');
  await page.getByLabel('Upload images').setInputFiles('public/packaged-groceries.webp');
  await page.evaluate(()=>{
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(...args){
      IDBObjectStore.prototype.put=put;
      throw new DOMException('Synthetic quota failure','QuotaExceededError');
    };
  });
  await page.getByRole('button',{name:'Save for later',exact:true}).click();
  await page.getByText(/Pending draft storage is unavailable or full/).waitFor();
  assert.equal(await page.locator('.photo-grid img').count(),1);
  const other=await desktop.newPage();
  other.setDefaultTimeout(12000);
  await other.goto(base+'/history');
  await other.locator('summary').filter({hasText:'Saved drafts & storage'}).click();
  await other.getByText('No saved drafts.',{exact:true}).waitFor();
  const draftStart=performance.now();
  await page.getByRole('button',{name:'Save for later',exact:true}).click();
  await page.getByText('Draft saved on this device.',{exact:true}).waitFor();
  await other.getByRole('button',{name:'Open draft',exact:true}).waitFor();
  const draftWriteMs=performance.now()-draftStart;
  assert.ok(await page.getByRole('button',{name:'Check this food',exact:true}).isDisabled());
  assert.equal(requests,0);
  const idb=await page.evaluate(async()=>{
    const values=[];
    for(let iteration=0;iteration<10;iteration++){
      const start=performance.now();
      const result=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('foodlens-offline',2);
        request.onsuccess=()=>{
          const db=request.result;
          const tx=db.transaction('scan-drafts','readonly');
          const list=tx.objectStore('scan-drafts').index('workspace').getAll('guest');
          tx.oncomplete=()=>{db.close();resolve(list.result);};
          tx.onerror=()=>reject(tx.error);
        };
        request.onerror=()=>reject(request.error);
      });
      values.push(performance.now()-start);
      if(!result.length || result[0].files.length!==1)throw new Error('Missing saved draft');
    }
    return values.sort((a,b)=>a-b);
  });
  await page.goto(base+'/history');
  await page.locator('summary').filter({hasText:'Saved drafts & storage'}).click();
  await page.getByRole('button',{name:'Open draft',exact:true}).click();
  await page.locator('.photo-grid img').waitFor();
  const beforeReconnect=requests;
  await desktop.setOffline(false);
  await page.getByRole('button',{name:'Check this food',exact:true}).waitFor();
  assert.equal(requests,beforeReconnect);
  blockUpload=true;
  await page.getByRole('button',{name:'Check this food',exact:true}).dblclick({force:true});
  await page.getByText(/Checking photos and reading the label/).waitFor();
  await other.getByText(/Analysis in progress · Photos:/).waitFor();
  await other.getByRole('button',{name:'Open draft',exact:true}).click();
  await other.getByRole('button',{name:'Check this food',exact:true}).click();
  await other.getByText(/draft is already running/i).waitFor();
  assert.equal(requests,beforeReconnect+1);
  blockUpload=false;releaseUpload?.();
  await page.getByRole('heading',{name:'Label analysis'}).waitFor();
  await other.goto(base+'/history');
  await other.locator('summary').filter({hasText:'Saved drafts & storage'}).click();
  await other.getByText(/Analysis complete · Photos:/).waitFor();
  await page.goto(base+'/history');
  await page.locator('summary').filter({hasText:'Saved drafts & storage'}).click();
  await page.locator('details').filter({hasText:'Saved drafts & storage'}).getByRole('button',{name:'Reopen analysis',exact:true}).click();
  await page.getByRole('heading',{name:'Label analysis'}).waitFor();
  assert.equal(requests,beforeReconnect+1);
  await page.getByRole('button',{name:'Change',exact:true}).click();
  await page.getByLabel('Active nutrition profile').selectOption('neutral');
  assert.equal(await page.getByRole('region',{name:'Better alternatives for you'}).count(),0);
  await desktop.setOffline(true);
  await page.goto(base+'/history');
  await page.locator('summary').filter({hasText:'Saved drafts & storage'}).click();
  await desktop.setOffline(false);
  await page.getByRole('button',{name:'Delete draft',exact:true}).click();
  await page.getByRole('button',{name:'Confirm deletion',exact:true}).click();
  await page.getByText('Draft deleted.').waitFor();

  await other.getByText('No saved drafts.',{exact:true}).waitFor();
  update=true;
  await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update();});
  await page.getByRole('button',{name:'Restart to update'}).waitFor();
  await Promise.all([page.waitForEvent('load'),page.getByRole('button',{name:'Restart to update'}).click()]);
  assert.ok((await page.evaluate(()=>caches.keys())).includes('foodlens-shell-test-update'));

  const mobile=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true,colorScheme:'dark'});
  await mobile.goto(base);
  await mobile.locator('.locale-tools select').selectOption('gu');
  assert.equal(await mobile.locator('html').getAttribute('lang'),'gu');
  assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log(JSON.stringify({cachedFiles:paths.length,cacheBytes,offlineRouteMs:+offlineMs.toFixed(2),savedReopenMs:+reopenMs.toFixed(2),
    medianIdbReadMs:+idb[5].toFixed(2),draftWriteMs:+draftWriteMs.toFixed(2),localeSwitchMs:+localeMs.toFixed(2),verified:'production SW, lazy routes, locale switching, draft persistence, one upload, update activation and dark mobile'}));
} finally {
  releaseUpload?.();
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve)=>server.close(resolve));
}
