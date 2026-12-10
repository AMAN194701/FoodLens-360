import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {normalizeAnalysis} from '../shared/packaged-food.ts';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const port=5194;
const base=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:['ignore','pipe','inherit']});
const read=(field,value,unit='',evidence=value)=>({field,value,unit,evidence,basis:''});
const scan=normalizeAnalysis({relationship:'same_product',photos:[{photo:1,quality:'readable',match:'same_product',identityEvidence:'',
  observations:[read('product_name','Fixture biscuit'),read('declared_allergens','દૂધ','','એલર્જન: દૂધ'),read('package_weight','120','g','Net weight 120 g'),
    read('serving_size','30','g','Serving size 2 pieces (30 g)')],
  nutrientStatements:[['Energy','400','kcal'],['Protein','20','g'],['Fibre','<2','g'],['Added sugars','0','g']]
    .map(([name,amount,unit])=>({name,amount,unit,basis:'Per 100 g',evidence:`${name} ${amount} ${unit} Per 100 g`}))}]},1);
let browser;
try {
  await Promise.race([new Promise(resolve=>server.stdout.on('data',chunk=>{if(chunk.toString().includes(base))resolve();})),
    once(server,'exit').then(()=>{throw new Error('Preview did not start');})]);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(10_000);
  let scans=0;
  await page.route('**/api/packaged-food/analyze',route=>{scans++;return route.fulfill({json:scan});});
  await page.goto(base+'/scanner');
  await page.evaluate(()=>localStorage.setItem('foodlens.nutrition-profiles.v1',JSON.stringify({version:1,activeId:'one',profiles:[
    {id:'one',name:'One',goals:[],allergies:['milk'],custom:''},{id:'two',name:'Two',goals:[],allergies:[],custom:''},
  ]})));
  await page.reload();
  await page.getByLabel('Choose images').setInputFiles('public/packaged-groceries.webp');
  await page.getByRole('button',{name:'Analyze Product'}).click();
  await page.getByRole('button',{name:'Add to basket',exact:true}).click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('foodlens.nutrition-diary.v1')||'{"entries":[]}').entries.length),0);
  await page.getByRole('button',{name:'Log Consumption',exact:true}).click();
  const form=page.getByRole('dialog');
  await form.getByLabel('Quantity consumed').fill('0.25');
  await form.getByLabel('Quantity unit').selectOption('package');
  const day=await form.getByLabel('Date consumed').inputValue();
  await form.getByLabel('Meal',{exact:true}).selectOption('breakfast');
  assert.match(await form.getByRole('region',{name:'Safety information for this food'}).innerText(),/દૂધ/);
  assert.match(await form.getByRole('region',{name:'Personalized allergen warnings'}).innerText(),/Direct matches in declared allergens/);
  await form.getByLabel('Notes (optional)').fill('Keep this note after a failed save');
  for (const failure of ['QuotaExceededError','SecurityError']) {
    await page.evaluate((failure)=>{
      window.diarySetItem ??= Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value) {
        if (key==='foodlens.nutrition-diary.v1') throw new DOMException('Fixture failure',failure);
        return window.diarySetItem.call(this,key,value);
      };
    },failure);
    await form.getByRole('button',{name:'Save Consumption'}).click();
    await form.getByRole('alert').filter({hasText:/could not save.*on this device/i}).waitFor();
    assert.equal(await form.getByLabel('Quantity consumed').inputValue(),'0.25');
    assert.equal(await form.getByLabel('Notes (optional)').inputValue(),'Keep this note after a failed save');
    assert.equal(await page.evaluate(()=>localStorage.getItem('foodlens.nutrition-diary.v1')),null);
  }
  await page.evaluate(()=>{Storage.prototype.setItem=window.diarySetItem;});
  await form.getByRole('button',{name:'Save Consumption'}).click();
  await form.waitFor({state:'hidden'});
  await page.getByText('Consumption recorded on this device.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('foodlens.nutrition-diary.v1')).entries.length),1);
  await page.goto(base+'/nutrition');
  await page.getByRole('heading',{name:'Nutrition Dashboard'}).waitFor();
  await page.locator('.nutrition-card').filter({has:page.getByRole('heading',{name:'Protein',exact:true})}).getByText('6 g',{exact:true}).waitFor();
  await page.getByLabel('Select nutrient').selectOption('fibre:g');
  await page.getByText('Original nutrition evidence').click();
  assert.match(await page.locator('.nutrition-quote').innerText(),/Fibre <2 g Per 100 g/);
  await page.getByLabel('Diary profile').selectOption('two');
  await page.getByText('No consumption logged on this date. Intake is unknown.').waitFor();
  await page.getByLabel('Diary profile').selectOption('one');
  await page.getByRole('button',{name:'Daily targets',exact:true}).click();
  await page.getByLabel('Target nutrient').selectOption('added_sugars:g');
  await page.getByLabel('Maximum amount').fill('5');
  await page.getByRole('button',{name:'Save daily target'}).click();
  await page.getByText('Daily target saved.').waitFor();
  await page.getByRole('button',{name:'Daily overview',exact:true}).click();
  await page.getByRole('button',{name:'Edit',exact:true}).click();
  await form.getByLabel('Quantity consumed').fill('2');
  await form.getByLabel('Quantity unit').selectOption('piece');
  await form.getByRole('button',{name:'Save Consumption'}).click();
  await page.getByRole('button',{name:'Duplicate',exact:true}).click();
  await form.getByRole('button',{name:'Save Consumption'}).click();
  await page.locator('.nutrition-card').filter({has:page.getByRole('heading',{name:'Protein',exact:true})}).getByText('12 g',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Delete',exact:true}).first().click();
  await page.getByRole('button',{name:'Confirm delete'}).click();
  await page.getByRole('button',{name:'Historical trends',exact:true}).click();
  await page.getByText(/1 of 7 days logged/).waitFor();
  await page.getByLabel('Date range').selectOption('custom');
  await page.getByLabel('Start date').fill('2023-01-01');
  await page.getByRole('alert').filter({hasText:/366 days/}).waitFor();
  assert.equal(await page.locator('.nutrition-chart').count(),0);
  await page.getByLabel('End date').fill('2024-01-01');
  await page.getByText('2023-01-01 – 2024-01-01',{exact:false}).waitFor();
  await page.getByText(/0 of 366 days logged/).waitFor();
  await page.getByLabel('Date range').selectOption('7');
  await page.getByText('Daily readings and coverage').click();
  assert.equal(await page.getByText('No log',{exact:true}).count(),6);
  await page.getByLabel('Colour theme').selectOption('dark');
  await page.setViewportSize({width:320,height:780});
  assert.ok(await page.getByRole('main').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.reload();
  await page.getByRole('heading',{name:'Nutrition Dashboard'}).waitFor();
  assert.equal(await page.getByLabel('Diary date').inputValue(),day);
  assert.equal(await page.getByRole('button',{name:'Edit',exact:true}).count(),1);
  await page.goto(base+'/profile');
  await page.getByRole('button',{name:'Add Profile'}).click();
  await page.getByLabel('Profile name').fill('Retry profile');
  await page.evaluate(()=>{
    window.profileSetItem=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value) {
      if (key==='foodlens.nutrition-profiles.v1') throw new DOMException('Quota fixture','QuotaExceededError');
      return window.profileSetItem.call(this,key,value);
    };
  });
  await page.getByRole('button',{name:'Save Profile'}).click();
  await page.getByRole('alert').filter({hasText:/this profile could not be saved/i}).waitFor();
  assert.equal(await page.getByLabel('Profile name').inputValue(),'Retry profile');
  await page.evaluate(()=>{Storage.prototype.setItem=window.profileSetItem;});
  await page.getByRole('button',{name:'Save Profile'}).click();
  await page.getByText('Profile added.',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('foodlens.nutrition-profiles.v1')).profiles.filter(p=>p.name==='Retry profile').length),1);
  assert.equal(scans,1);
  console.log('Chrome passed explicit consumption logging, warnings, package and piece portions, profile separation, targets, evidence, edits, duplication, deletion, unknown days and mobile dark mode.');
} finally {
  server.kill();
  await browser?.close();
}
