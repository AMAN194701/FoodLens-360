import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { translate } from '../src/features/i18n/locale.ts';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const artifacts = process.env.FOODLENS_MANUAL_ARTIFACTS || join(tmpdir(), 'foodlens-manual-entry-verification');
await mkdir(artifacts, { recursive: true });
const dist = resolve('dist');
const types = { html: 'text/html', js: 'application/javascript', css: 'text/css', svg: 'image/svg+xml',
  png: 'image/png', webp: 'image/webp', webmanifest: 'application/manifest+json' };
const api = [];
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) {
    api.push(path);
    response.writeHead(503).end('No APIs are configured in this test.');
    return;
  }
  const relative = ['/', '/scanner', '/history', '/comparison'].includes(path) ? 'index.html' : path.slice(1);
  const file = resolve(dist, relative);
  if (!file.startsWith(dist + sep)) return response.writeHead(404).end();
  try {
    const contents = await readFile(file);
    response.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)] || 'application/octet-stream' }).end(contents);
  } catch {
    response.writeHead(404).end();
  }
});

await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }).catch((error) => {
  server.close();
  throw error;
});
const historyOnDevice = page => page.evaluate(() => JSON.parse(localStorage.getItem('foodlens.scan-history.v1'))?.entries ?? []);
try {
  const variants = [
    {width:375,theme:'light',lang:'hi'}, {width:375,theme:'dark',lang:'gu'},
    {width:1280,theme:'light',lang:'en'}, {width:1280,theme:'dark',lang:'en'},
  ];
  for (const { width, theme, lang } of variants) {
    const context = await browser.newContext({ viewport: { width, height: width === 375 ? 850 : 1000 }, colorScheme: theme });
    const page = await context.newPage();
    const t = (key, params) => translate(lang, key, params);
    page.setDefaultTimeout(12_000);
    await page.goto(origin + '/scanner');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((ready) => navigator.serviceWorker.addEventListener('controllerchange', ready, {once:true}));
      }
      localStorage.setItem('foodlens.nutrition-profiles.v1', JSON.stringify({version:1,activeId:'offline',
        profiles:[{id:'offline',name:'Test profile',goals:['balanced'],allergies:['milk','soy'],custom:''}]}));
    });
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('combobox',{name:'Language'}).selectOption(lang);
    await page.getByRole('combobox',{name:t('Colour theme')}).selectOption(theme);
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
    assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
    const requests = [];
    const record = (request) => requests.push(request.url());
    context.on('request',record);
    await page.getByText(t("You're offline. Save photos for later, or enter the label values yourself."),{exact:true}).waitFor();
    await page.getByText(t('Needs internet'),{exact:true}).waitFor();
    await page.getByRole('button',{name:t('Enter label values')}).click();
    const form = page.locator('form').filter({ has: page.getByRole('button',{name:t('Check entered values')}) });
    assert.equal(await page.locator('h1').count(),1);
    await form.getByRole('button',{name:t('Check entered values')}).click();
    await form.getByText(t('Choose how the amounts are listed.'), {exact:true}).waitFor();
    await form.getByLabel(t('Product name (optional)')).fill('Offline cereal ' + lang);
    await form.getByRole('radio',{name:t('Per 100 g'),exact:true}).check();
    await form.getByRole('group',{name:t('Energy'),exact:true}).getByRole('combobox',{name:t('Unit'),exact:true}).selectOption('kJ');
    for (const [name,value] of [['Energy','418,4'],['Total sugars','6'],['Added sugars','0'],['Salt','0,5'],['Total fat','3'],
      ['Saturated fat','1'],['Protein','8'],['Fibre','5']]) {
      const input = form.getByRole('textbox',{name:t('{nutrient} amount',{nutrient:t(name)}),exact:true});
      if (name === 'Fibre') await form.getByRole('button',{name:t('More nutrients'),exact:false}).click();
      assert.equal(await input.getAttribute('inputmode'),'decimal');
      await input.fill(value);
    }
    await form.getByRole('button',{name:t('Add a nutrient')}).click();
    const nutrient = form.getByRole('group',{name:t('Custom nutrient')});
    await nutrient.getByLabel(t('Name on the label')).fill('Long named electrolyte');
    await nutrient.getByLabel(t('How the amount is written')).selectOption('<');
    await nutrient.getByRole('textbox',{name:t('{nutrient} amount',{nutrient:'Long named electrolyte'})}).fill('0,1');
    await nutrient.getByLabel(t('Unit'),{exact:true}).fill('mg');
    await form.getByRole('button',{name:t('Ingredients (optional)'),exact:false}).click();
    await form.getByLabel(t('Ingredients'),{exact:true}).fill('Rice, INS 322');
    const base = 'manual-' + width + '-' + theme + '-' + lang;
    const top = () => page.locator('main').evaluate((element) => { element.scrollTop = 0; });
    await page.screenshot({path:join(artifacts,base+'-form-details.png')});
    await top();
    await page.screenshot({path:join(artifacts,base+'-form.png'),fullPage:true});
    const checkStorageError = width === 1280 && theme === 'dark';
    if (checkStorageError) await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key,value) {
        if (key === 'foodlens.scan-history.v1') {
          Storage.prototype.setItem = set;
          throw new DOMException('Quota unavailable','QuotaExceededError');
        }
        return set.call(this,key,value);
      };
    });
    await form.getByRole('button',{name:t('Check entered values')}).click();
    const manual = page.locator('.analysis-result:visible');
    await manual.getByText(t('Not verified. Check the pack.'),{exact:true}).first().waitFor();
    await manual.getByText(t('No claims entered'),{exact:true}).first().waitFor();
    await manual.getByText(t('Provisional · Based on your entered values'),{exact:false}).first().waitFor();
    await manual.getByText(t('{amount} kcal (converted)',{amount:'100'}),{exact:true}).waitFor();
    await manual.getByRole('button',{name:t('Amounts you entered'),exact:false}).click();
    await manual.getByText('<0,1 mg',{exact:true}).waitFor();
    await manual.getByText('0,5 g',{exact:true}).waitFor();
    assert.doesNotMatch(await manual.innerText(),/Photo (1|undefined)|allergen[- ]free|safe to eat/i);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    if (checkStorageError) {
      await page.getByText(t('Could not save this entry on this device. Your values are still here.'),{exact:true}).waitFor();
      assert.equal((await historyOnDevice(page)).length,0);
      await page.getByRole('button',{name:t('Retry saving')}).click();
    }
    await page.getByText(t('Manual entry saved on this device.'),{exact:true}).waitFor();
    const [initial] = await historyOnDevice(page);
    assert.equal(initial.product.result.source,'manual');
    assert.equal(initial.product.photoCount,0);
    assert.ok(Date.parse(initial.scannedAt));
    await page.screenshot({path:join(artifacts,base+'-result-details.png')});
    await top();
    await page.screenshot({path:join(artifacts,base+'-result.png'),fullPage:true});
    if (width === 1280 && theme === 'light') {
      await page.getByRole('button',{name:'Edit label values'}).click();
      await form.getByRole('radio',{name:'Yes',exact:true}).check();
      await form.getByRole('group',{name:'Contains',exact:true}).getByRole('checkbox',{name:'Milk'}).check();
      await form.getByRole('group',{name:'May contain / cross-contact',exact:true}).getByRole('checkbox',{name:'Soy'}).check();
      await form.getByRole('button',{name:'Check entered values'}).click();
      await manual.getByRole('heading',{name:'Direct matches in declared allergens'}).waitFor();
      await manual.getByRole('heading',{name:'Possible cross-contact matches'}).waitFor();
      assert.equal((await historyOnDevice(page)).length,1);
      await page.getByRole('button',{name:'Add to comparison'}).click();
      await page.getByText('Added to comparison',{exact:true}).waitFor();
    }
    assert.deepEqual(requests,[],base + ' made requests during manual entry, analysis, or saving');
    context.off('request',record);
    if (width === 1280 && theme === 'light') {
      await page.getByRole('link',{name:'History',exact:true}).click();
      await page.getByRole('heading',{name:'Scan History',exact:true}).waitFor();
      await page.getByText('Manual entry',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Reopen analysis'}).click();
      await page.locator('.analysis-result').getByText('Manual entry',{exact:false}).waitFor();
      await page.reload();
      await page.getByText('Manual entry',{exact:true}).waitFor();
      await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Product Comparison'}).click();
      await page.getByText('Offline cereal en',{exact:true}).waitFor();
      await page.getByText('Manual entry',{exact:true}).waitFor();
    }
    console.log(base + ': offline result and save passed; zero requests; screenshots captured');
    await context.close();
  }
  assert.deepEqual(api,[]);
  console.log('Offline manual browser checks passed, including declaration warnings, retry, history reopen, and comparison provenance.');
} finally {
  await browser.close();
  await new Promise((closed) => server.close(closed));
}
