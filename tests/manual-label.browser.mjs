import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { translate } from '../src/features/i18n/locale.ts';
import { readAssetHeaders } from '../scripts/security-headers.ts';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const artifacts = process.env.FOODLENS_MANUAL_ARTIFACTS || join(tmpdir(), 'foodlens-manual-entry-verification');
await mkdir(artifacts, { recursive: true });
const dist = resolve('dist');
const headers = readAssetHeaders(await readFile(join(dist, '_headers'), 'utf8'));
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
    response.writeHead(200, { ...headers, 'Content-Type': types[file.split('.').at(-1)] || 'application/octet-stream' }).end(contents);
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
const comparisonOnDevice = page => page.evaluate(() => JSON.parse(localStorage.getItem('foodlens.comparison.v1'))?.products ?? []);
try {
  const variants = [
    {width:375,theme:'light',lang:'hi'}, {width:375,theme:'dark',lang:'gu'},
    {width:1280,theme:'light',lang:'en'}, {width:1280,theme:'dark',lang:'en'},
  ];
  for (const { width, theme, lang } of variants) {
    const checkHistoryEdit = width === 1280 && theme === 'light';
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
    const offlinePage = await page.reload();
    assert.equal(offlinePage.headers()['content-security-policy'], headers['content-security-policy']);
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
    if (checkHistoryEdit) {
      await form.getByLabel(t('Category (optional)')).selectOption('Biscuits & crackers');
      await form.getByRole('radio',{name:t('Per serving'),exact:true}).check();
      await form.getByLabel(t('Serving size'),{exact:true}).fill('25,5');
      await form.getByLabel(t('Serving unit'),{exact:true}).selectOption('mL');
    } else await form.getByRole('radio',{name:t('Per 100 g'),exact:true}).check();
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
    if (checkHistoryEdit) {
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
    if (checkHistoryEdit) {
      await page.getByRole('link',{name:'History',exact:true}).click();
      await page.getByRole('heading',{name:'Scan History',exact:true}).waitFor();
      await page.getByText('Manual entry',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Reopen analysis'}).click();
      await page.locator('.analysis-result').getByText('Manual entry',{exact:false}).waitFor();
      const before = await page.locator('.summary-score-line strong').innerText();
      assert.match(before,/^\d+\/100$/);
      const [saved] = await historyOnDevice(page);
      const editRequests = [];
      const trackEdit = (request) => editRequests.push(request.url());
      context.on('request',trackEdit);
      await page.getByRole('button',{name:'Edit label values',exact:true}).click();
      const edit = page.locator('form').filter({has:page.getByRole('button',{name:'Save changes',exact:true})});
      assert.equal(await edit.getByLabel('Product name (optional)').inputValue(),'Offline cereal en');
      assert.equal(await edit.getByLabel('Category (optional)').inputValue(),'Biscuits & crackers');
      assert.equal(await edit.getByRole('radio',{name:'Per serving',exact:true}).isChecked(),true);
      assert.equal(await edit.getByLabel('Serving size',{exact:true}).inputValue(),'25,5');
      assert.equal(await edit.getByLabel('Serving unit',{exact:true}).inputValue(),'mL');
      assert.equal(await edit.getByRole('textbox',{name:'Energy amount',exact:true}).inputValue(),'418,4');
      assert.equal(await edit.getByRole('group',{name:'Energy',exact:true}).getByRole('combobox',{name:'Unit',exact:true}).inputValue(),'kJ');
      assert.equal(await edit.getByRole('textbox',{name:'Added sugars amount',exact:true}).inputValue(),'0');
      assert.equal(await edit.getByRole('radio',{name:'Yes',exact:true}).isChecked(),true);
      assert.equal(await edit.getByRole('group',{name:'Contains',exact:true}).getByRole('checkbox',{name:'Milk'}).isChecked(),true);
      assert.equal(await edit.getByRole('group',{name:'May contain / cross-contact',exact:true}).getByRole('checkbox',{name:'Soy'}).isChecked(),true);
      await edit.getByRole('button',{name:/^Ingredients \(optional\)/}).click();
      assert.equal(await edit.getByRole('textbox',{name:'Ingredients',exact:true}).inputValue(),'Rice, INS 322');
      await edit.getByRole('button',{name:/^More nutrients/}).click();
      const custom = edit.getByRole('group',{name:'Custom nutrient',exact:true});
      assert.equal(await custom.getByLabel('Name on the label').inputValue(),'Long named electrolyte');
      assert.equal(await custom.getByLabel('How the amount is written').inputValue(),'<');
      assert.equal(await custom.getByLabel('Long named electrolyte amount').inputValue(),'0,1');
      assert.equal(await custom.getByLabel('Unit',{exact:true}).inputValue(),'mg');
      await edit.getByRole('textbox',{name:'Protein amount',exact:true}).fill('0');
      await edit.getByRole('textbox',{name:'Calcium amount',exact:true}).fill('50');
      await edit.getByRole('button',{name:'Save changes',exact:true}).click();
      await page.getByText('Manual entry saved on this device.',{exact:true}).waitFor();
      await manual.getByText('Provisional · Based on your entered values',{exact:false}).first().waitFor();
      assert.notEqual(await page.locator('.summary-score-line strong').innerText(),before);
      const changed = await historyOnDevice(page);
      assert.equal(changed.length,1);
      assert.equal(changed[0].id,saved.id);
      assert.equal(changed[0].scannedAt,saved.scannedAt);
      assert.equal(changed[0].product.result.nutrients.find(({id})=>id==='calcium').value,50);
      assert.deepEqual(editRequests,[],'Editing history must run without requests');
      context.off('request',trackEdit);
      await page.reload();
      await page.getByText('Manual entry',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Reopen analysis'}).click();
      await manual.getByRole('button',{name:/^Amounts you entered/}).click();
      await manual.getByText('50 mg',{exact:true}).waitFor();
      await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Product Comparison'}).click();
      const comparison=page.getByRole('region',{name:'Saved comparison products'});
      await comparison.getByRole('heading',{name:'Offline cereal en',exact:true}).waitFor();
      await comparison.getByText('Manual entry',{exact:true}).waitFor();
    }

    await page.goto(origin + '/comparison');
    const add = page.getByRole('button',{name:t('Add product'),exact:true});
    const editor = page.getByRole('region',{name:t('Scan a product for comparison')});
    const enter = editor.getByRole('button',{name:t('Enter label values'),exact:true});
    const submit = editor.getByRole('button',{name:t('Check entered values'),exact:true});
    const comparisonForm = editor.locator('form').filter({has:page.getByRole('button',{name:t('Check entered values'),exact:true})});
    const savedProducts = page.getByRole('region',{name:'Saved comparison products'});
    const beforeComparison = await comparisonOnDevice(page);
    const comparisonRequests = [];
    const trackComparison = request => comparisonRequests.push(request.url());
    context.on('request',trackComparison);
    await add.click();
    await editor.getByRole('button',{name:t('Open camera')}).waitFor();
    await editor.getByLabel(t('Choose images')).waitFor();
    await enter.click();
    await comparisonForm.getByLabel(t('Product name (optional)')).fill('Cancelled product');
    assert.equal(await editor.getByRole('button',{name:t('Open camera')}).isVisible(),false);
    await editor.getByRole('button',{name:t('Back to photos')}).click();
    await editor.getByRole('button',{name:t('Open camera')}).waitFor();
    await enter.and(page.locator(':focus')).waitFor();
    assert.deepEqual(await comparisonOnDevice(page),beforeComparison);

    await enter.click();
    const comparisonName = 'Manual comparison oats ' + lang;
    const productName = comparisonForm.getByLabel(t('Product name (optional)'));
    assert.equal(await productName.inputValue(),'');
    await productName.fill(comparisonName);
    await comparisonForm.getByRole('radio',{name:t('Per 100 g'),exact:true}).check();
    const energy = comparisonForm.getByRole('textbox',{name:t('{nutrient} amount',{nutrient:t('Energy')}),exact:true});
    await energy.fill('392');
    const energyGroup = comparisonForm.getByRole('group',{name:t('Energy'),exact:true});
    assert.equal(await energyGroup.locator('legend').evaluate(heading => getComputedStyle(heading).fontWeight),'700');
    assert.deepEqual(await energyGroup.locator('select').first().evaluate(select => {
      const field = select.getBoundingClientRect(), arrow = select.nextElementSibling.getBoundingClientRect();
      return [field.right - arrow.right, (field.top + field.bottom - arrow.top - arrow.bottom) / 2].map(Math.round);
    }),[12,0]);
    assert.ok(await page.getByRole('main').evaluate(main => main.scrollWidth <= main.clientWidth));

    if (checkHistoryEdit) await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key,value) {
        if (key === 'foodlens.comparison.v1') {
          Storage.prototype.setItem = set;
          throw new DOMException('Quota unavailable','QuotaExceededError');
        }
        return set.call(this,key,value);
      };
    });
    await submit.click();
    if (checkHistoryEdit) {
      await editor.getByRole('alert').filter({hasText:'Could not save this product.'}).waitFor();
      assert.equal(await energy.inputValue(),'392');
      assert.deepEqual(await comparisonOnDevice(page),beforeComparison);
      await submit.click();
    }
    const comparisonCard = savedProducts.locator('.comparison-product').filter({hasText:comparisonName});
    await comparisonCard.getByText(t('Manual entry'),{exact:true}).waitFor();
    assert.equal(await comparisonCard.getByText(/\/100/).count(),0);
    if (!beforeComparison.length) await comparisonCard.getByText(t('Not verified. Check the pack.'),{exact:true}).waitFor();
    const afterComparison = await comparisonOnDevice(page);
    assert.deepEqual(afterComparison.slice(0,-1),beforeComparison);
    assert.equal(afterComparison.length,beforeComparison.length+1);
    assert.equal(afterComparison.at(-1).result.source,'manual');
    assert.equal(afterComparison.at(-1).photoCount,0);
    assert.equal(afterComparison.at(-1).result.manual.basis,'hundred_g');
    assert.equal(afterComparison.at(-1).result.nutrients.find(({id})=>id==='energy').value,392);
    assert.equal(new URL(page.url()).pathname,'/comparison');

    if (checkHistoryEdit) {
      async function addProduct(name, entries, withAllergens = false) {
        await add.click();
        await enter.click();
        await productName.fill(name);
        await comparisonForm.getByRole('radio',{name:'Per 100 g',exact:true}).check();
        for (const [nutrient, value] of entries) {
          if (nutrient === 'Fibre') await comparisonForm.getByRole('button',{name:/^More nutrients/}).click();
          await comparisonForm.getByRole('textbox',{name:nutrient+' amount',exact:true}).fill(value);
        }
        if (withAllergens) {
          await comparisonForm.getByRole('radio',{name:'Yes',exact:true}).check();
          await comparisonForm.getByRole('group',{name:'Contains',exact:true}).getByRole('checkbox',{name:'Milk'}).check();
          await comparisonForm.getByRole('group',{name:'May contain / cross-contact',exact:true}).getByRole('checkbox',{name:'Soy'}).check();
        }
        await submit.click();
        await savedProducts.getByRole('heading',{name,exact:true}).waitFor();
      }
      await addProduct('Manual biscuits with warnings', [['Energy','400'],['Total sugars','10'],['Added sugars','0'],
        ['Sodium','180'],['Total fat','5'],['Saturated fat','2'],['Protein','8'],['Fibre','7']],true);
      await page.getByRole('heading',{name:'Check allergy before choosing'}).waitFor();
      assert.equal(await page.getByRole('heading',{name:/^Better choice/}).count(),0);
      const warningsCard = savedProducts.locator('.comparison-product').filter({hasText:'Manual biscuits with warnings'});
      await warningsCard.getByText(/Score \d+\/100 · Provisional/).waitFor();
      await page.locator('summary').filter({hasText:'View detailed comparison'}).click();
      await page.getByRole('tab',{name:'Allergens & warnings'}).click();
      const warnings = page.getByRole('tabpanel',{name:'Allergens & warnings'}).locator('.comparison-safety').filter({hasText:'Manual biscuits with warnings'});
      await warnings.getByRole('heading',{name:'Direct matches in declared allergens'}).waitFor();
      await warnings.getByRole('heading',{name:'Possible cross-contact matches'}).waitFor();
      assert.equal(await warnings.locator('summary').filter({hasText:'Entered by you'}).count(),2);
      await addProduct('Fourth comparison product',[['Protein','2']]);
      assert.equal(await add.isDisabled(),true);
      assert.equal((await comparisonOnDevice(page)).length,4);
      assert.deepEqual((await comparisonOnDevice(page)).slice(0,afterComparison.length),afterComparison);
    }
    assert.deepEqual(comparisonRequests,[],'Manual comparison entry must run without requests');
    context.off('request',trackComparison);
    const expectedComparison = await comparisonOnDevice(page);
    await page.reload();
    await comparisonCard.getByText(t('Manual entry'),{exact:true}).waitFor();
    assert.deepEqual(await comparisonOnDevice(page),expectedComparison);
    console.log(base + ': offline result and save passed; zero requests; screenshots captured');
    await context.close();
  }
  assert.deepEqual(api,[]);
  console.log('Offline manual browser checks passed, including history editing, comparison entry, cancellation, durable save retry, allergen warnings, provisional scores, and the four-product limit.');
} finally {
  await browser.close();
  await new Promise((closed) => server.close(closed));
}
