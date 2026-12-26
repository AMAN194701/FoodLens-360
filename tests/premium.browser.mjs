// Run against the production preview with a locally available playwright-core and Chromium.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { normalizeAnalysis } from '../shared/packaged-food.ts';
import { translate } from '../src/features/i18n/locale.ts';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const port = 5183;
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'], { stdio:['ignore','pipe','inherit'] });
let browser;
try {
  await Promise.race([
    new Promise((resolve) => server.stdout.on('data', (chunk) => { if (chunk.toString().includes(base)) resolve(); })),
    once(server,'exit').then(() => { throw new Error('Vite preview did not start.'); }),
  ]);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: {width:1280,height:860}, reducedMotion:'reduce' });
  page.setDefaultTimeout(8000);
  await page.goto(base);
  const main = page.locator('main');
  const header = page.locator('header.topbar');
  const sidebar = page.locator('.sidebar');
  const theme = page.getByLabel('Colour theme');
  await theme.selectOption('dark');
  const top = await header.evaluate((element) => element.getBoundingClientRect().top);
  await main.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  assert.equal(await header.evaluate((element) => element.getBoundingClientRect().top), top);
  assert.equal(await sidebar.evaluate((element) => element.getBoundingClientRect().top), 0);
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  const reviews = page.getByRole('list', { name:'Scrollable review cards' });
  assert.equal(await reviews.getByRole('listitem').count(), 8);
  assert.equal(new Set(await reviews.locator('li').evaluateAll((cards) => cards.map((card) => card.offsetHeight))).size, 1);
  const reviewAt = (index) => page.waitForFunction((target) => {
    const track = document.querySelector('.reviews-track');
    const step = track.children[1].getBoundingClientRect().left - track.children[0].getBoundingClientRect().left;
    return Math.round(track.scrollLeft / step) % 8 === target;
  }, index);
  await reviewAt(0);
  await page.getByRole('button',{name:'Previous review'}).click();
  await reviewAt(7);
  await page.getByRole('button',{name:'Next review'}).click();
  await reviewAt(0);
  for (let index = 1; index < 8; index++) {
    await reviews.press('ArrowRight');
    await reviewAt(index);
  }
  await reviews.press('ArrowRight');
  await reviewAt(0);
  await reviews.scrollIntoViewIfNeeded();
  const box = await reviews.boundingBox();
  const stride = await reviews.locator("li").evaluateAll(([first,second])=>second.getBoundingClientRect().left-first.getBoundingClientRect().left);
  await page.mouse.move(box.x + box.width*.72, box.y + 25);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width*.72 - stride, box.y + 25, {steps:10});
  await page.mouse.up();
  await reviewAt(1);
  assert.equal(await page.getByText('Can I use FoodLens to check an allergy?').count(), 0);
  const links = await page.locator('.footer-groups ul a').evaluateAll((elements) => elements.map((element) =>
    [element.textContent.trim(),element.getAttribute('href'),element.querySelector('img')?.getAttribute('src')]));
  assert.equal(links.length,20);
  assert.deepEqual(links.filter(([, , icon])=>icon).map(([, , icon])=>icon),[
    '/brand/instagram.svg','/brand/facebook.svg','/brand/linkedin.svg','/brand/twitter-x.svg','/brand/youtube.svg',
  ]);
  for (const [, , icon] of links.filter(([, , icon])=>icon)) assert.ok((await page.request.get(base+icon)).ok());
  assert.equal(await page.getByText('Coming soon',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Back to Top'}).click();
  assert.equal(await main.evaluate((element)=>element.scrollTop),0);
  await page.getByRole('link',{name:'Explore tools'}).click();
  assert.equal(new URL(page.url()).hash, '#quick-actions');
  const footer = page.locator('.site-footer');
  assert.equal(await footer.evaluate((el)=>getComputedStyle(el).backgroundColor),'rgb(36, 36, 36)');
  assert.equal(await footer.locator('a[target="_blank"][rel="noopener noreferrer"]').count(),21);
  const social = await footer.locator('.footer-social li').evaluateAll((items)=>items.map((el)=>el.getBoundingClientRect().top));
  assert.ok(social.every((y)=>Math.abs(y-social[0])<1));
  const popupPromise = page.waitForEvent('popup');
  await footer.getByRole('link',{name:'Contact us',exact:true}).click();
  const contact = await popupPromise;
  await contact.getByRole('heading',{name:'Contact us',level:1}).waitFor();
  assert.equal(new URL(page.url()).pathname,'/');
  assert.equal(await contact.locator('.app-shell,.information-navigation').count(),0);
  await contact.close();
  for (const [title,path] of [...links,['Android app','/android']]) {
    await page.goto(base+path);
    await page.getByRole('heading',{name:title,exact:true,level:1}).waitFor();
    assert.equal(await page.locator('header.topbar,.sidebar,.information-navigation').count(),0);
  }
  await page.goto(base+'/help');
  await page.getByRole('main').getByRole('link',{name:'FAQs',exact:true}).click();
  await page.getByText('Can I use FoodLens to check an allergy?',{exact:true}).click();
  await page.getByText('FoodLens highlights matching words',{exact:false}).waitFor();
  for (const path of ['/','/scanner','/comparison','/coach','/profile']) {
    await page.goto(base+path);
    assert.equal(await page.locator('body').evaluate((element)=>getComputedStyle(element).backgroundColor),'rgb(18, 18, 18)');
    assert.equal(await page.locator('body').evaluate((element)=>getComputedStyle(element).color),'rgb(245, 245, 245)');
    assert.equal(await header.evaluate((element)=>getComputedStyle(element).backgroundColor),'rgb(30, 30, 30)');
  }
  const luminance = (rgb) => rgb.map((value)=> value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((sum,value,index)=>sum + value * [0.2126,0.7152,0.0722][index],0);
  for (const [fg,bg] of [[[179,179,179],[38,38,38]],[[74,222,128],[30,30,30]],[[255,241,193],[57,45,18]]]) {
    assert.ok((luminance(fg.map((x)=>x/255))+0.05)/(luminance(bg.map((x)=>x/255))+0.05) > 4.5);
  }

  await page.getByRole('button',{name:'Collapse sidebar'}).click();
  await page.reload();
  assert.equal(await page.locator('.app-shell').getAttribute('data-collapsed'),'true');
  await page.getByRole('button',{name:'Expand sidebar'}).click();

  const obs = (field,value,unit='')=>({field,value,unit,basis:'',evidence:value});
  const other = Array.from({length:23},(_,index)=>[`Example compound ${index+1} (mg)`,String(index+1)]);
  const rows = [['Energy (kcal)','468'],['Protein (g)','3.6'],['Total Carbohydrates (g)','75.1'],
    ['Added Sugars (g)','61.6'],['Total Sugars (g)','70'],['Total Fat (g)','17.5'], ...other];
  const result = normalizeAnalysis({relationship:'same_product',photos:[{
    photo:1,quality:'readable',match:'same_product',identityEvidence:'',
    observations:[obs('product_name','Example chocolate candy'),{...obs('declared_allergens','Milk'),evidence:'Contains Milk'},obs('warnings','Do not use if seal is broken')],
    ingredientsEvidence:'Ingredients: Coating (milk solids 12%, cocoa solids 4%, liquid glucose), whey permeate powder, palm oil, additives (414 / 442 / 476 / 171 / 102 / 133 / 124 / 127 / 122 / 132 / 110 / 903).',
    nutritionTables:[{headings:['Per 100 g'],rows:rows.map(([label,value])=>({label,unit:'',cells:[value]}))}],
  }]},1);
  assert.equal(result.status,'success');
  await page.route('**/api/packaged-food/analyze', async (route) => {
    const body=route.request().postDataBuffer().toString('latin1');
    assert.deepEqual([...body.matchAll(/content-disposition: form-data; name="([^"]+)"/gi)].map((x)=>x[1]),['images']);
    await route.fulfill({json:result});
  });
  await page.goto(base+'/scanner');
  await page.getByRole('heading',{name:'Photo the back of the pack'}).waitFor();
  await page.getByText('No active profile selected').waitFor();
  const checkButton = page.getByRole('button',{name:'Check this food'});
  assert.equal(await checkButton.evaluate((el)=>el.getAttribute('aria-disabled')),'true');
  assert.ok((await checkButton.evaluate((el)=>el.getAttribute('aria-describedby')))?.length);
  await page.getByText("Add a photo first. The button turns green when you're ready.").waitFor();
  await checkButton.click({force:true});
  assert.equal(await page.getByRole('heading',{name:'Label analysis'}).count(),0);
  await page.getByLabel('Upload images').setInputFiles('public/packaged-groceries.webp');
  await page.waitForFunction(()=>{ const btn=[...document.querySelectorAll('button')].find((el)=>el.textContent.includes('Check this food')); return btn && !btn.getAttribute('aria-disabled'); });
  assert.equal(await checkButton.evaluate((el)=>el.getAttribute('aria-disabled')),null);
  await page.getByRole('heading',{name:'Selected photos (1 of 5)'}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'Photo the back of the pack'}).count(),0);
  await page.getByText('Add more photos (optional, up to 5)').waitFor();
  assert.ok(await page.locator('.scanner-photo-tile img').evaluate((el)=>{const r=el.getBoundingClientRect(); return r.width>=96 && r.width<=120 && r.height>=96 && r.height<=120;}));
  await page.getByRole('button',{name:'Check this food'}).click();
  await page.getByText('Best enjoyed occasionally',{exact:true}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'What the label supports'}).count(),0);
  const safety = page.getByRole('complementary',{name:'Important label safety information'});
  assert.match(await safety.innerText(),/Milk/);
  assert.equal(await safety.evaluate((element)=>getComputedStyle(element).backgroundColor),'rgb(57, 45, 18)');
  const nutrition = page.getByRole('region',{name:'Nutrition',exact:true});
  for (const sectionName of [/Nutrition details/, /Ingredient Intelligence/, /Marketing Claim Verification/]) {
    assert.equal(await page.getByRole('button',{name:sectionName}).getAttribute('aria-expanded'),'false', String(sectionName));
  }
  await page.getByRole('button',{name:/Nutrition details/}).click();
  const ingredients = page.getByRole('region',{name:'Ingredient Intelligence',exact:true});
  const panels = nutrition.locator('.detail-panels');
  const measure = async () => [await panels.evaluate((element)=>element.offsetHeight), await ingredients.evaluate((element)=>element.offsetTop)];
  const before = await measure();
  await nutrition.getByRole('button',{name:/Other nutrients/}).click();
  const details = nutrition.getByRole('region',{name:'Selected label details'});
  assert.ok(await details.evaluate((element)=>element.scrollHeight>element.clientHeight));
  await details.evaluate((element)=>{element.scrollTop=500;});
  assert.ok(await details.evaluate((element)=>element.scrollTop)>0);
  assert.equal(await nutrition.locator('.detail-choices').evaluate((element)=>element.scrollTop),0);
  await details.evaluate((el)=>{el.scrollIntoView({block:'center'});el.scrollTop=el.scrollHeight;});
  const detailBox = await details.boundingBox();
  await page.mouse.move(detailBox.x + 60, detailBox.y + 40);
  for (const delta of [320,-320]) {
    if (delta < 0) await details.evaluate((el)=>{el.scrollTop=0;});
    const beforeWheel = await main.evaluate((el)=>el.scrollTop);
    await page.mouse.wheel(0,delta);
    await page.waitForFunction(([previous,direction])=>Math.sign(document.querySelector('main').scrollTop-previous)===direction,
      [beforeWheel,Math.sign(delta)]);
    await details.evaluate((el)=>el.scrollIntoView({block:'center'}));
    const target = await details.boundingBox();
    await page.mouse.move(target.x + 60,target.y + 40);
  }
  await nutrition.getByRole('button',{name:'Product and packaging'}).click();
  await nutrition.getByText('Example chocolate candy',{exact:true}).waitFor();
  assert.equal(await details.evaluate((element)=>element.scrollTop),0);
  assert.deepEqual(await measure(),before);
  const ingredientToggle = ingredients.getByRole('button',{name:/Ingredient Intelligence/});
  const search = ingredients.getByRole('searchbox',{name:'Find an ingredient'});
  const ingredientDetails = ingredients.getByRole('region',{name:'Selected ingredient information'});
  assert.match(await ingredientToggle.innerText(),/5 main ingredients · 12 additives/);
  assert.equal(await search.isVisible(),false);
  await ingredientToggle.press('Enter');
  assert.equal(await ingredientToggle.getAttribute('aria-expanded'),'true');
  await search.waitFor();
  await ingredientDetails.getByRole('heading',{level:4}).waitFor();
  assert.equal(await ingredients.getByRole('button',{name:/Show (all|fewer) ingredients/}).count(),0);
  const ingredientPanel = ingredients.locator('.detail-panels');
  assert.equal(await ingredientPanel.evaluate((element)=>getComputedStyle(element).gridTemplateColumns.split(' ').length),2);
  const ingredientHeight = await ingredientPanel.evaluate((element)=>element.offsetHeight);
  const ingredientMenu = ingredients.locator('.detail-choices');
  assert.ok(await ingredientMenu.evaluate((element)=>element.scrollHeight>element.clientHeight));
  await ingredientMenu.evaluate((element)=>{element.scrollTop=150;});
  assert.ok(await ingredientMenu.evaluate((element)=>element.scrollTop)>0);
  assert.equal(await ingredientDetails.evaluate((element)=>element.scrollTop),0);
  const ingredientButtons = ingredientMenu.getByRole('button');
  const noOverlap = () => ingredientButtons.evaluateAll((cards)=>cards.slice(1).every((card,i)=>
    card.getBoundingClientRect().top >= cards[i].getBoundingClientRect().bottom + 4));
  assert.ok(await noOverlap());
  await ingredientButtons.nth(2).focus();
  await ingredientButtons.nth(2).press('Enter');
  assert.ok(await noOverlap());
  assert.equal(await ingredientMenu.locator('[aria-pressed="true"]').count(),1);
  await ingredientMenu.evaluate((el)=>{el.scrollIntoView({block:'center'});el.scrollTop=0;});
  const menuBox = await ingredientMenu.boundingBox();
  await page.mouse.move(menuBox.x+15,menuBox.y+35);
  const beforeUp = await main.evaluate((el)=>el.scrollTop);
  await page.mouse.wheel(0,-300);
  await page.waitForFunction((value)=>document.querySelector('main').scrollTop<value,beforeUp);
  await search.fill('acacia gum');
  await ingredients.getByRole('heading',{name:'Gum arabic'}).waitFor();
  await search.fill('INS-133');
  await ingredients.getByRole('heading',{name:'Brilliant blue FCF'}).waitFor();
  await ingredientDetails.getByText('Why it’s used',{exact:true}).waitFor();
  assert.ok(await ingredientDetails.getByRole('link').count()>0);
  await ingredients.getByText('Label evidence',{exact:true}).click();
  assert.match(await ingredientDetails.innerText(),/Photo 1/);
  await ingredientToggle.click();
  assert.equal(await ingredientToggle.getAttribute('aria-expanded'),'false');
  assert.equal(await search.isVisible(),false);
  assert.equal(await ingredientDetails.isVisible(),false);
  await ingredientToggle.click();
  assert.equal(await search.inputValue(),'INS-133');
  await ingredientDetails.getByRole('heading',{name:'Brilliant blue FCF'}).waitFor();
  await search.fill('zzzzzz');
  await ingredients.getByText(/No matching scanned ingredients/).waitFor();
  assert.equal(await ingredientPanel.evaluate((element)=>element.offsetHeight),ingredientHeight);
  assert.deepEqual(await measure(),before);
  await theme.selectOption('light');
  assert.equal(await safety.evaluate((element)=>getComputedStyle(element).backgroundColor),'rgb(255, 249, 233)');

  const languageSelect = page.getByRole('combobox',{name:/^(Language|भाषा|ભાષા)$/});
  for (const [width,lang,color] of [[320,'hi','dark'],[390,'gu','light']]) {
    await page.setViewportSize({width,height:780});
    await languageSelect.selectOption(lang);
    await page.getByLabel(translate(lang,'Colour theme')).selectOption(color);
    const localizedToggle = ingredients.getByRole('button',{name:new RegExp(translate(lang,'Ingredient Intelligence'))});
    await localizedToggle.click();
    await localizedToggle.click();
    const localizedSearch = ingredients.getByRole('searchbox',{name:translate(lang,'Find an ingredient')});
    await localizedSearch.fill('INS-133');
    await ingredientDetails.getByRole('heading',{name:'Brilliant blue FCF'}).waitFor();
    const localizedNutrition = page.getByRole('region',{name:translate(lang,'Nutrition'),exact:true});
    assert.equal(await localizedNutrition.locator('.detail-panels').evaluate((element)=>getComputedStyle(element).gridTemplateColumns.split(' ').length),1);
    assert.equal(await ingredientPanel.evaluate((element)=>getComputedStyle(element).gridTemplateColumns.split(' ').length),1);
    assert.ok(await main.evaluate((element)=>element.scrollWidth <= element.clientWidth));
  }
  await languageSelect.selectOption('en');
  await page.getByRole('button',{name:'Open navigation'}).click();
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Home'}).click();
  await page.getByRole('heading',{name:/Know your food/}).waitFor();
  assert.ok(await main.evaluate((element)=>element.scrollWidth <= element.clientWidth));
  assert.ok(await reviews.evaluate((element)=>element.scrollWidth>element.clientWidth));
  await page.evaluate(() => localStorage.setItem('foodlens.nutrition-profiles.v1', JSON.stringify({
    version:1, activeId:'balanced', profiles:[
      {id:'balanced',name:'Balanced',goals:['balanced'],allergies:['milk'],custom:''},
      {id:'protein',name:'Protein goal',goals:['high_protein'],allergies:[],custom:''},
    ],
  })));
  await page.unroute('**/api/packaged-food/analyze');
  let uploads = 0;
  const powder = normalizeAnalysis({relationship:'same_product',photos:[{
    photo:1,quality:'readable',match:'same_product',identityEvidence:'',
    observations:[obs('product_name',"Horlicks Women's Plus"),{...obs('declared_allergens','Milk'),evidence:'Contains Milk'}],
    nutritionTables:[{headings:['PER 100 GMS'],rows:[
      {label:'Protein (g)',unit:'',cells:['15']},
      {label:'Total Carbohydrate (g)',unit:'',cells:['68.2']},
      {label:'Total sugars (g)',unit:'',cells:['28']},
    ]}],
  }]},1);
  await page.route('**/api/packaged-food/analyze', (route) => {
    uploads++;
    return route.fulfill({json:powder});
  });
  await page.goto(base+'/scanner');
  await page.getByLabel('Upload images').setInputFiles('public/packaged-groceries.webp');
  await page.getByRole('button',{name:'Check this food'}).click();
  await page.getByText(/Data completeness.*20%/).waitFor();
  const warning = await safety.innerText();
  await page.getByRole('button',{name:'Change',exact:true}).click();
  await page.getByLabel('Active nutrition profile').selectOption('protein');
  await page.getByText(/Data completeness.*43%/).waitFor();
  assert.equal(await safety.innerText(),warning);
  assert.equal(await page.locator('.match-score-ring').getAttribute('data-tone'),'neutral');
  const extension = normalizeAnalysis({relationship:'same_product',photos:[{
    photo:1,quality:'readable',match:'same_product',identityEvidence:'',
    observations:[obs('product_name',"Example fortified powder")],
    nutritionTables:[{headings:['PER 100 GMS'],rows:[
      {label:'Protein (g)',unit:'',cells:['15']}, {label:'Fibre (g)',unit:'',cells:['6']},
      {label:'Sodium (mg)',unit:'',cells:['0']}, {label:'Saturated Fat (g)',unit:'',cells:['0']},
      {label:'Total sugars (g)',unit:'',cells:['28']},
    ]}],
  }]},1);
  await page.unroute('**/api/packaged-food/analyze');
  await page.route('**/api/packaged-food/analyze', route=>route.fulfill({json:extension}));
  await page.getByRole('button',{name:'Check this food'}).click();
  await page.getByText('86 out of 100',{exact:true}).waitFor();
  const ring = page.locator('.match-ring-value');
  assert.equal(await ring.getAttribute('stroke-dashoffset'),'14');
  assert.equal(await ring.getAttribute('transform'),'rotate(-90 38 38)');
  await page.getByRole('button',{name:'Change',exact:true}).click();
  await page.getByLabel('Active nutrition profile').selectOption('balanced');
  await page.getByText('80 out of 100',{exact:true}).waitFor();
  assert.equal(await ring.getAttribute('stroke-dashoffset'),'20');
  await page.getByText('Advanced options',{exact:true}).click();
  await page.getByLabel('Nutrient',{exact:true}).selectOption('added_sugars');
  await page.getByLabel('Exact amount (g)',{exact:true}).fill('0');
  await page.getByRole('button',{name:'Save correction'}).click();
  await page.getByText('100 out of 100',{exact:true}).waitFor();
  assert.equal(await ring.getAttribute('stroke-dashoffset'),'0');
  assert.equal(uploads,1);
  console.log('Chrome passed sticky shell, themes and contrast, sidebar, landing anchors, footer and carousel, mobile layout, and scanner evidence and independent panel scrolling.');
} finally {
  await browser?.close();
  server.kill();
}
