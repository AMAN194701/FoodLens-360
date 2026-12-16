// Run with the same optional local Playwright/Chromium setup as premium.browser.mjs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { imageDimensions } from '../shared/image-format.ts';
import { normalizeAnalysis } from '../shared/packaged-food.ts';
import { inspectUploadImage, prepareProviderImage } from '../worker/image-validation.ts';
import { jpegBytes, jpegImageDescription, syntheticImageNote } from './image-fixtures.mjs';
import { roleLines } from './label-evidence-fixtures.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const port = 5184;
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],
  {stdio:['ignore','pipe','inherit']});
const picture = 'public/packaged-groceries.webp';
const obs=(field,value,unit='',evidence=value)=>({field,value,unit,evidence,basis:''});
function fixture(name, protein, sugar, count) {
  const rows = [['Protein','g',protein],['Fibre','g','6'],['Added sugars','g',sugar],['Sodium','mg','110'],
    ['Saturated fat','g','1'],['Zinc','mg','<5'],['Energy','kcal','400']];
  const observations = [obs('product_name',name),obs('serving_size','50','g','Serving size 50 g'),
    obs('mrp','120','₹','MRP ₹120'),obs('package_weight','500','g','Net quantity 500 g')];
  if (name==='First biscuit') observations.push(obs('declared_allergens','no milk','','Contains: no milk'));
  const one = {photo:1,quality:'readable',match:'same_product',identityEvidence:'',observations,
    ingredientsEvidence:'Ingredients: Refined wheat flour, Sugar.',
    nutritionTables:[{headings:['Per 100 g'],rows:rows.map(([label,unit,value])=>({label,unit,cells:[value]}))}]};
  return normalizeAnalysis({relationship:'same_product',photos:count===1 ? [one] : [
    {...one,identityLinks:[{photo:2,evidence:'Same name and blue emblem printed above product details on both angles.'}]},
    {photo:2,quality:'readable',match:'same_product',identityEvidence:'',observations:[obs('product_name',name)],
      identityLinks:[{photo:1,evidence:'Same name and blue emblem printed above product details on both angles.'}]},
  ]},count);
}
let browser;
try {
  await Promise.race([new Promise((resolve)=>server.stdout.on('data',(chunk)=>{if(chunk.toString().includes(base))resolve();})),
    once(server,'exit').then(()=>{throw new Error('Vite preview did not start.');})]);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,
    args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const page=await browser.newPage({viewport:{width:1280,height:850}, reducedMotion:'reduce'});
  page.setDefaultTimeout(8000);
  await page.goto(base+'/scanner');
  await page.evaluate(()=>localStorage.setItem('foodlens.nutrition-profiles.v1',JSON.stringify({version:1,activeId:'protein',profiles:[
    {id:'protein',name:'Protein goal',goals:['high_protein'],allergies:[],custom:''},
    {id:'sugar',name:'Lower sugar',goals:['lower_sugar'],allergies:[],custom:''},
    {id:'wheat',name:'Wheat allergy',goals:['high_protein'],allergies:['wheat'],custom:''},
  ]})));
  await page.reload();
  await page.getByText('Checking this food for Protein goal').waitFor();
  const requests = [];
  const batches = [{name:'First biscuit',protein:'3',sugar:'0',count:1},
    {name:'Second biscuit',protein:'10',sugar:'8',count:2},{name:'Replacement biscuit',protein:'10',sugar:'0',count:1}];
  await page.route('**/api/packaged-food/analyze', async (route) => {
    const batch = batches[requests.length];
    const body = route.request().postDataBuffer();
    const posted = body.toString('latin1');
    const fields = [...posted.matchAll(/content-disposition: form-data; name="([^"]+)"; filename="([^"]+)"/gi)]
      .map((entry)=>[entry[1],entry[2]]);
    assert.deepEqual(fields,Array.from({length:batch.count},(_,index)=>['images',`photo-${index+1}.jpg`]));
    const form=await new Response(body,{headers:{'Content-Type':route.request().headers()['content-type']}}).formData();
    for (const image of form.getAll('images')) {
      const bytes=new Uint8Array(await image.arrayBuffer());
      assert.equal(inspectUploadImage(bytes,image.type,()=>{}).status,'ok');
      assert.equal(Buffer.from(bytes).includes(syntheticImageNote),false,'the browser should strip the source EXIF description');
      assert.equal(Buffer.from(bytes).includes('Exif\0\0'),false);
      // Canvas can add its own color profile during encoding. The Worker removes it before provider transmission.
      const outgoing=prepareProviderImage(bytes,image.type,()=>{});
      assert.equal(Buffer.from(outgoing.bytes).includes('ICC_PROFILE\0'),false);
      if (requests.length===0) assert.deepEqual(imageDimensions(bytes),{width:2400,height:1800});
    }
    requests.push(fields.length);
    const result = fixture(batch.name,batch.protein,batch.sugar,batch.count);
    assert.equal(result.status,'success');
    await route.fulfill({json:result});
  });
  const tooLarge=Buffer.from(jpegBytes);
  const frame=tooLarge.indexOf(Buffer.of(255,192));
  tooLarge.writeUInt16BE(12001,frame+7);
  await page.getByLabel('Upload images').setInputFiles({name:'excessive.jpg',mimeType:'image/jpeg',buffer:tooLarge});
  await page.getByText(/photo has too many pixels/i).waitFor();
  assert.deepEqual(requests,[]);
  const drop=await page.evaluateHandle(async({metadata, snippets})=>{
    const canvas=document.createElement('canvas');
    canvas.width=8000;
    canvas.height=6000;
    const context=canvas.getContext('2d');
    context.fillStyle='#23456b';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.fillStyle='#fff';
    context.font='170px sans-serif';
    ['Synthetic biscuit label', 'Contains: no milk', 'Ingredients: wheat flour, sugar', ...snippets]
      .forEach((line,index)=>context.fillText(line,220,320+index*205));
    const photo=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.9));
    canvas.width=canvas.height=0;
    const data=new DataTransfer();
    data.items.add(new File([photo.slice(0,2),new Uint8Array(metadata),photo.slice(2)],'48MP-synthetic.jpg',{type:'image/jpeg'}));
    return data;
  },{metadata:[...jpegImageDescription()],snippets:roleLines});
  await page.getByTestId('photo-drop-zone').dispatchEvent('drop',{dataTransfer:drop});
  await drop.dispose();
  await page.getByRole('heading',{name:'Selected photos (1 of 5)'}).waitFor();
  await page.getByRole('button',{name:'Check this food'}).click();
  await page.getByText('AI-transcribed label. Check the original package.',{exact:true}).waitFor();
  const safety = page.getByRole('complementary',{name:'Important label safety information'});
  await safety.getByText('Printed allergen statement (unverified):',{exact:true}).waitFor();
  assert.equal(await safety.getByText('Contains:',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Add to comparison'}).click();
  await page.getByRole('status').getByText('Added to comparison').waitFor();
  await page.getByRole('link',{name:'View comparison'}).click();
  assert.equal(requests.length,1);
  const saved = page.getByRole('region',{name:'Saved comparison products'});
  await saved.getByRole('heading',{name:'First biscuit'}).waitFor();
  assert.equal(await saved.locator('img').count(),1);
  await page.getByRole('button',{name:'Add product'}).click();
  const editor = page.getByRole('region',{name:'Scan a product for comparison'});
  await editor.getByRole('button',{name:'Open camera'}).click();
  await editor.getByRole('button',{name:/take photo/i}).click();
  await editor.getByLabel('Choose images').setInputFiles(picture);
  await editor.getByRole('heading',{name:'Selected photos (2)'}).waitFor();
  await editor.getByRole('button',{name:'Enter label values'}).click();
  await editor.getByRole('button',{name:'Back to photos'}).click();
  await editor.getByRole('heading',{name:'Selected photos (2)'}).waitFor();
  assert.deepEqual(requests,[1]);
  await editor.getByRole('button',{name:'Analyze Product'}).click();
  await page.evaluate(()=>{
    window.comparisonSetItem=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value) {
      if (key==='foodlens.comparison.v1') throw new DOMException('Quota fixture','QuotaExceededError');
      return window.comparisonSetItem.call(this,key,value);
    };
  });
  await editor.getByRole('button',{name:'Add to comparison'}).click();
  await editor.getByRole('alert').filter({hasText:/could not save this product/i}).waitFor();
  assert.equal(await saved.getByRole('heading',{name:'Second biscuit'}).count(),0);
  await page.evaluate(()=>{Storage.prototype.setItem=window.comparisonSetItem;});
  await editor.getByRole('button',{name:'Add to comparison'}).click();
  await saved.getByRole('heading',{name:'Second biscuit'}).waitFor();
  await page.getByRole('heading',{name:'Better choice: Second biscuit'}).waitFor();
  assert.equal(await page.getByRole('region',{name:'Side-by-side nutrients'}).count(),0);
  assert.deepEqual(requests,[1,2]);
  await page.getByLabel('Active nutrition profile').selectOption('sugar');
  await page.getByRole('heading',{name:'Better choice: First biscuit'}).waitFor();
  assert.deepEqual(requests,[1,2]);
  await page.getByLabel('Active nutrition profile').selectOption('wheat');
  await page.getByRole('heading',{name:'Check allergy before choosing'}).waitFor();
  assert.equal(await page.getByRole('heading',{name:/Better choice/}).count(),0);
  await page.locator('summary').filter({hasText:'View detailed comparison'}).click();
  await page.getByRole('tab',{name:'Allergens & warnings'}).click();
  await page.getByRole('heading',{name:'Direct matches in ingredients'}).first().waitFor();
  await page.getByRole('tab',{name:'Key nutrition'}).click();
  assert.deepEqual(requests,[1,2]);
  await page.getByLabel('Measurement basis').selectOption('serving');
  await page.getByRole('button',{name:'Show all nutrients'}).click();
  assert.ok((await page.getByRole('row',{name:/Zinc/}).innerText()).includes('2.5'));
  const nutrientsRegion = page.getByRole('region',{name:'Side-by-side nutrients'});
  const differenceHeader = page.getByRole('columnheader',{name:'Difference'});
  assert.equal(await differenceHeader.evaluate((el)=>getComputedStyle(el).position),'sticky');
  await nutrientsRegion.evaluate((el)=>{ el.scrollTop = el.scrollHeight; });
  const headerBox = await differenceHeader.boundingBox();
  const regionBox = await nutrientsRegion.boundingBox();
  assert.ok(headerBox && regionBox && Math.abs(headerBox.y - regionBox.y) <= 2);
  assert.ok((await page.getByRole('row',{name:/Protein/}).innerText()).includes('1.5 g'));
  const first = saved.locator('.comparison-product').filter({hasText:'First biscuit'});
  await first.locator('summary').filter({hasText:'More details'}).click();
  await first.getByRole('button',{name:'Enter purchase price'}).click();
  await first.getByLabel('Amount').fill('90');
  await first.getByRole('button',{name:'Save price'}).click();
  await first.getByText(/Actual purchase price.*18.00/).waitFor();
  await page.reload();
  await saved.getByRole('heading',{name:'Second biscuit'}).waitFor();
  await first.locator('summary').filter({hasText:'More details'}).click();
  await first.getByText(/Actual purchase price/).waitFor();
  await saved.getByRole('button',{name:'Rescan or replace Second biscuit'}).click();
  await editor.getByLabel('Choose images').setInputFiles(picture);
  await editor.getByRole('button',{name:'Analyze Product'}).click();
  await editor.getByRole('button',{name:'Save replacement'}).click();
  await saved.getByRole('heading',{name:'Replacement biscuit'}).waitFor();
  assert.equal(await saved.getByRole('heading',{name:'Second biscuit'}).count(),0);
  assert.deepEqual(requests,[1,2,1]);
  await page.locator('summary').filter({hasText:'View detailed comparison'}).click();
  for (const width of [320, 390]) {
    await page.setViewportSize({width,height:780});
    assert.ok(await page.getByRole('main').evaluate((el)=>el.scrollWidth<=el.clientWidth));
    assert.ok(await page.getByRole('region',{name:'Side-by-side nutrients'}).evaluate((el)=>el.scrollWidth>el.clientWidth));
  }
  await saved.getByRole('button',{name:'Remove First biscuit'}).click();
  assert.equal(await page.getByRole('heading',{name:'Nutrition comparison'}).count(),0);
  await page.getByRole('button',{name:'Clear comparison'}).click();
  await page.reload();
  assert.equal(await saved.count(),0);
  console.log('Chrome passed oversized-photo rejection, 48 MP drag-and-drop and upload encoding, two-photo camera and picker batch, profile and allergen updates, serving comparison, prices, replacement, mobile overflow, removal, and clear.');
} finally {
  await browser?.close();
  server.kill();
}
