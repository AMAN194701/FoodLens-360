import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { normalizeAnalysis } from '../shared/packaged-food.ts';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const port=5188;
const base=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:['ignore','pipe','inherit']});
const raw=(name,claim,sugar) => normalizeAnalysis({relationship:'same_product',photos:[{
  photo:1,quality:'readable',match:'same_product',identityEvidence:'',
  observations:[{field:'product_name',value:name,evidence:name,unit:'',basis:''},
    {field:'warnings',value:'Do not use if seal is broken',evidence:'Do not use if seal is broken',unit:'',basis:''},
    {field:'marketing_claims',value:claim,evidence:claim,unit:'',basis:'',claimContext:{qualifiers:[],uncertain:false}}],
  nutrientStatements:[{name:'Total sugars',amount:sugar,unit:'g',basis:'Per 100 g',evidence:`Total sugars ${sugar} g Per 100 g`}],
}]},1);
let browser;
try {
  await Promise.race([new Promise(resolve=>server.stdout.on('data',chunk=>{if(chunk.toString().includes(base))resolve();})),
    once(server,'exit').then(()=>{throw new Error('Vite preview did not start.');})]);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(8000);
  let requests=0;
  await page.route('**/api/packaged-food/analyze',route=>route.fulfill({json:requests++ ===0
    ? raw('Test sugar-free biscuit','Sugar-free','0.5')
    : raw('Another biscuit','Low sugar','9')}));
  await page.goto(base+'/scanner');
  await page.getByLabel('Upload images').setInputFiles('public/packaged-groceries.webp');
  await page.getByRole('button',{name:'Check this food'}).click();
  const claims=page.getByRole('region',{name:'Marketing Claim Verification'});
  assert.equal(await claims.getByText('Needs attention').count(),0);
  await claims.getByRole('button',{name:/Marketing Claim Verification/}).click();
  await claims.getByText('Supported by available evidence').waitFor();
  const warning=page.getByRole('complementary',{name:'Important label safety information'});
  assert.match(await warning.innerText(),/seal is broken/);
  await claims.getByText('Assessment details').click();
  await claims.getByRole('link',{name:/Schedule I, row 10/}).waitFor();
  await claims.getByText('Original package evidence').click();
  await claims.getByText('View package photo 1').click();
  await claims.getByRole('img',{name:'Uploaded package photo 1'}).waitFor();
  await page.getByLabel('Colour theme').selectOption('dark');
  await page.setViewportSize({width:320,height:780});
  assert.ok(await claims.evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.match(await warning.innerText(),/seal is broken/);
  await page.getByRole('button',{name:'Add to comparison',exact:true}).click();
  await page.getByRole('link',{name:'View comparison',exact:true}).first().click();
  await page.getByRole('button',{name:'Add product'}).click();
  const capture=page.getByRole('region',{name:'Scan a product for comparison'});
  await capture.getByLabel('Choose images').setInputFiles('public/packaged-groceries.webp');
  await capture.getByRole('button',{name:'Analyze Product'}).click();
  await capture.getByRole('button',{name:'Add to comparison'}).click();
  await page.locator('summary').filter({hasText:'View detailed comparison'}).click();
  await page.getByRole('tab',{name:'Marketing claims'}).click();
  await page.locator('.claim-comparison > summary').click();
  const compared=page.locator('.claim-comparison');
  await compared.getByText('Supported by available evidence').waitFor();
  await compared.getByText('Potential discrepancy',{exact:true}).waitFor();
  assert.ok(await page.getByRole('main').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.goto(base+'/scanner');
  await page.getByLabel('Upload images').setInputFiles('public/packaged-groceries.webp');
  await page.getByRole('button',{name:'Check this food'}).click();
  const claimsAgain=page.getByRole('region',{name:'Marketing Claim Verification'});
  await claimsAgain.getByText('Needs attention').waitFor();
  await claimsAgain.getByRole('button',{name:/Marketing Claim Verification/}).click();
  await claimsAgain.getByText('Potential discrepancy',{exact:true}).waitFor();
  assert.equal(requests,3);
  console.log('Chrome passed desktop claim evidence, mobile dark layout, warning preservation, and mixed assessments in comparison.');
} finally {
  await browser?.close();
  server.kill();
}
