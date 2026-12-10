import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { sample } from './coach-fixtures.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const base='http://127.0.0.1:5198';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','5198','--strictPort'],{stdio:['ignore','pipe','inherit']});
let browser;
try {
  await Promise.race([new Promise((resolve)=>server.stdout.on('data',(chunk)=>{if(chunk.toString().includes(base))resolve();})),
    once(server,'exit').then(()=>{throw new Error('Preview did not start');})]);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  const desktop=await browser.newPage({viewport:{width:1300,height:850}});
  desktop.setDefaultTimeout(10_000);
  let requests=0;
  await desktop.route('**/api/coach',async(route)=>{
    requests++;
    assert.deepEqual(Object.keys(route.request().postDataJSON()).sort(),['question','tools']);
    return route.fulfill({json:{tool:'ingredient',style:'details'}});
  });
  await desktop.route('**/api/packaged-food/analyze',(route)=>route.fulfill({json:sample('browser').result}));
  await desktop.goto(base+'/scanner');
  await desktop.getByLabel('Choose images').setInputFiles('public/packaged-groceries.webp');
  await desktop.getByRole('button',{name:'Analyze Product'}).click();
  await desktop.getByRole('button',{name:'Ask the Nutrition Coach'}).click();
  await desktop.getByRole('heading',{name:'FoodLens AI Coach'}).waitFor();
  await desktop.getByRole('button',{name:'Explain the selected product'}).click();
  await desktop.getByText('Declared allergens — Wheat').waitFor();
  assert.equal(requests,0);
  await desktop.getByLabel('Save chat history on this device').check();
  await desktop.getByLabel('Send my typed questions to Gemini for interpretation').check();
  await desktop.getByLabel('Your question').fill('What does INS 102 mean?');
  await desktop.getByRole('button',{name:'Send',exact:true}).click();
  await desktop.getByText(/Question interpreted with Gemini/).waitFor();
  assert.equal(requests,1);
  await desktop.getByRole('link',{name:'EFSA assessment of E102'}).waitFor();
  await desktop.getByLabel('Rename conversation').fill('Ingredient notes');
  await desktop.reload();
  await desktop.getByRole('button',{name:'Ingredient notes',exact:true}).click();
  await desktop.getByText(/Tartrazine \(Yellow 5\)/).waitFor();
  assert.equal(await desktop.getByLabel('Send my typed questions to Gemini for interpretation').isChecked(),false);
  await desktop.getByRole('button',{name:'Clear saved conversations'}).click();
  await desktop.getByRole('button',{name:'Remove saved chats'}).click();
  assert.equal(await desktop.getByRole('button',{name:'Ingredient notes',exact:true}).count(),0);

  const mobile=await browser.newPage({ viewport:{width:375,height:720},isMobile:true,hasTouch:true,colorScheme:'dark' });
  await mobile.goto(base+'/coach');
  await mobile.getByRole('heading',{name:'FoodLens AI Coach'}).waitFor();
  await mobile.getByRole('button',{name:'What does INS 102 mean?'}).click();
  await mobile.getByText(/Tartrazine \(Yellow 5\)/).waitFor();
  assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await mobile.evaluate(()=>localStorage.getItem('foodlens.coach.v1')),null);
  console.log('Desktop and dark mobile coach passed. Scanner and AI responses were mocked; local evidence, consent and history were exercised.');
} finally {await browser?.close();server.kill();}
