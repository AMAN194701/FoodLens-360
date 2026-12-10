import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {normalizeAnalysis} from '../shared/packaged-food.ts';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const port=5192;
const base=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:['ignore','pipe','inherit']});
let browser;
try {
  await Promise.race([new Promise(resolve=>server.stdout.on('data',chunk=>{if(chunk.toString().includes(base))resolve();})),
    once(server,'exit').then(()=>{throw new Error('Preview unavailable');})]);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(10000);
  let scans=0;
  await page.route('**/api/packaged-food/analyze',route=>{
    scans++;
    return route.fulfill({json:normalizeAnalysis({relationship:'same_product',photos:[{
      photo:1,quality:'readable',match:'same_product',identityEvidence:'',
      observations:[{field:'product_name',value:'Test biscuit',evidence:'Test biscuit',basis:'',unit:''}],
    }]},1)});
  });
  await page.goto(base+'/signin');
  await page.getByText(/Cloud accounts are unavailable/).waitFor();
  await page.getByRole('link',{name:'Continue as Guest'}).click();
  await page.getByRole('link',{name:'Food Scanner',exact:true}).click();
  await page.getByLabel('Choose images').setInputFiles('public/packaged-groceries.webp');
  await page.getByRole('button',{name:'Analyze Product'}).click();
  await page.getByRole('button',{name:'Save to scan history'}).click();
  await page.getByText('Saved to history on this device.').waitFor();
  await page.getByRole('link',{name:'Scan History',exact:true}).click();
  await page.getByLabel('Search saved products').fill('biscuit');
  await page.getByRole('button',{name:'Reopen analysis'}).click();
  await page.getByRole('region',{name:'Packaged food analysis'}).waitFor();
  await page.getByRole('button',{name:'Add to comparison',exact:true}).click();
  await page.getByRole('button',{name:'Add to basket',exact:true}).click();
  await page.setViewportSize({width:320,height:780});
  assert.ok(await page.getByRole('main').evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.equal(scans,1);
  await page.reload();
  await page.getByText('Test biscuit',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Clear device history'}).click();
  await page.getByRole('button',{name:'Confirm deletion'}).click();
  await page.getByText('Save a product from the scanner to start your history.').waitFor();
  assert.equal(scans,1);
  console.log('Chrome passed unconfigured guest mode and saved-history search, reopen, reuse, reload, and deletion without another analysis request.');
} finally {
  await browser?.close();
  server.kill();
}
