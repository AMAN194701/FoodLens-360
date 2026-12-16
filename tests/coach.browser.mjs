import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { sample } from './coach-fixtures.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const base = 'http://127.0.0.1:5198';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '5198', '--strictPort'], {
  stdio: ['ignore', 'pipe', 'inherit'],
});

let browser;
try {
  await Promise.race([
    new Promise((resolve) => server.stdout.on('data', (chunk) => { if (chunk.toString().includes(base)) resolve(); })),
    once(server, 'exit').then(() => { throw new Error('Preview did not start'); }),
  ]);

  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const desktop = await browser.newPage({ viewport: { width: 1300, height: 850 } });
  desktop.setDefaultTimeout(10_000);

  let plannerRequests = 0;
  await desktop.route('**/api/planner', async (route) => {
    plannerRequests++;
    const payload = route.request().postDataJSON();
    assert.deepEqual(Object.keys(payload), ['mealsPerDay', 'permittedMeals']);
    for (const meal of payload.permittedMeals) assert.deepEqual(Object.keys(meal), ['id']);
    const ids = payload.permittedMeals.map((m) => m.id);
    const schedule = {
      days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => ({
        day,
        mealIds: Array.from({ length: payload.mealsPerDay }, (_, idx) => ids[idx % ids.length]),
      })),
    };
    return route.fulfill({ json: schedule });
  });

  await desktop.route('**/api/packaged-food/analyze', (route) => route.fulfill({ json: sample('browser').result }));

  // 1. Scan a packaged product and attach it to the Planner via "Ask the Nutrition Coach"
  await desktop.goto(base + '/scanner');
  await desktop.getByLabel('Upload images').setInputFiles('public/packaged-groceries.webp');
  await desktop.getByRole('button', { name: 'Check this food' }).click();
  await desktop.getByRole('button', { name: 'Ask the Nutrition Coach' }).click();

  await desktop.getByRole('heading', { name: 'A meal plan made for you' }).waitFor();
  await desktop.getByRole('region', { name: 'Attached FoodLens product' }).getByText(/Fixture browser biscuit/).waitFor();

  // 2. Verify keyboard numeric editing and complete the 3-step interactive questionnaire without transmitting data by default
  const weightInput = desktop.getByLabel('Weight (kg, optional)');
  await weightInput.click();
  await weightInput.fill('');
  await desktop.keyboard.type('64.5');
  assert.equal(await weightInput.inputValue(), '64.5');
  await desktop.keyboard.press('Backspace');
  await desktop.keyboard.press('Backspace');
  assert.equal(await weightInput.inputValue(), '64');
  await desktop.keyboard.type('.8');
  assert.equal(await weightInput.inputValue(), '64.8');

  await desktop.getByRole('button', { name: /Muscle building/ }).click();
  await desktop.getByRole('button', { name: '1 month', exact: true }).click();
  await desktop.getByRole('button', { name: 'Continue' }).click();

  // Step 2: diet, cooking pills, budget keyboard typing, allergies; nonessential preferences live under Advanced options
  await desktop.getByRole('button', { name: 'Vegetarian', exact: true }).click();
  const budgetInput = desktop.getByLabel('Daily food budget (INR, optional)');
  await budgetInput.click();
  await budgetInput.fill('');
  await desktop.keyboard.type('165');
  assert.equal(await budgetInput.inputValue(), '165');
  await desktop.keyboard.press('Backspace');
  await desktop.keyboard.type('0');
  assert.equal(await budgetInput.inputValue(), '160');

  await desktop.getByRole('checkbox', { name: 'Milk' }).check();
  await desktop.getByText('Advanced options').click();
  await desktop.getByLabel('Living arrangement').selectOption('hostel');
  await desktop.getByLabel('Foods you like (optional)').fill('poha, chana');
  await desktop.getByRole('button', { name: 'Continue' }).click();

  // Step 3: Available foods, milk exclusion of dairy custom items, and compact preference summary
  await desktop.getByLabel('Add custom food available at home').fill('Paneer bhurji');
  await desktop.getByRole('button', { name: 'Add', exact: true }).click();
  await desktop.getByText(/Paneer bhurji \(Excluded\)/).waitFor();
  await desktop.getByLabel('Add custom food available at home').fill('Sattu drink');
  await desktop.getByRole('button', { name: 'Add', exact: true }).click();
  await desktop.getByText(/Sattu drink/).waitFor();
  await desktop.locator('[aria-label="Compact preference summary"]').waitFor();

  // Generate locally (consent off)
  await desktop.getByRole('button', { name: 'Generate My Meal Plan' }).click();
  assert.equal(plannerRequests, 0);

  // 3. Verify 7-day calendar navigation, single meal replacement, milk exclusion, save, and practicality review
  await desktop.getByRole('tab', { name: 'Wednesday' }).click();
  await desktop.getByRole('heading', { name: 'Wednesday', exact: true }).waitFor();
  const planBody = await desktop.locator('.planner-output-stack').innerText();
  assert.doesNotMatch(planBody, /\b(paneer|curd|buttermilk|dahi|milk|chaas)\b/i);

  await desktop.getByRole('button', { name: 'Replace Meal' }).first().click();
  const swapButtons = desktop.getByRole('button', { name: 'Use meal' });
  if (await swapButtons.count() > 0) {
    await swapButtons.first().click();
  }

  await desktop.getByRole('button', { name: 'Save Planner' }).click();
  await desktop.getByText('Meal plan saved in this browser workspace.').waitFor();

  // Verify English PDF download emits genuine %PDF-1.4 bytes
  const [enDownload] = await Promise.all([
    desktop.waitForEvent('download'),
    desktop.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  assert.equal(enDownload.suggestedFilename(), 'FoodLens360-Weekly-Meal-Plan.pdf');
  const enPdfBytes = fs.readFileSync(await enDownload.path());
  assert.ok(enPdfBytes.subarray(0, 8).toString('latin1').startsWith('%PDF-1.4'));

  // Switch to Gujarati: existing plan translates cleanly with zero API requests, and Gujarati PDF downloads
  await desktop.locator('.page-header-actions select').selectOption('gu');
  await desktop.getByRole('heading', { name: 'બુધવાર', exact: true }).waitFor();
  assert.equal(plannerRequests, 0);
  const [guDownload] = await Promise.all([
    desktop.waitForEvent('download'),
    desktop.getByRole('button', { name: 'PDF ડાઉનલોડ કરો' }).click(),
  ]);
  assert.equal(guDownload.suggestedFilename(), 'FoodLens360-Weekly-Meal-Plan.pdf');
  const guPdfBytes = fs.readFileSync(await guDownload.path());
  assert.ok(guPdfBytes.subarray(0, 8).toString('latin1').startsWith('%PDF-1.4'));

  // Switch to Hindi: existing plan translates cleanly with zero API requests, and Hindi PDF downloads
  await desktop.locator('.page-header-actions select').selectOption('hi');
  await desktop.getByRole('heading', { name: 'बुधवार', exact: true }).waitFor();
  assert.equal(plannerRequests, 0);
  const [hiDownload] = await Promise.all([
    desktop.waitForEvent('download'),
    desktop.getByRole('button', { name: 'PDF डाउनलोड करें' }).click(),
  ]);
  assert.equal(hiDownload.suggestedFilename(), 'FoodLens360-Weekly-Meal-Plan.pdf');
  const hiPdfBytes = fs.readFileSync(await hiDownload.path());
  assert.ok(hiPdfBytes.subarray(0, 8).toString('latin1').startsWith('%PDF-1.4'));

  await desktop.locator('.page-header-actions select').selectOption('en');

  await desktop.getByRole('checkbox', { name: 'Meals feel too expensive' }).check();
  await desktop.getByRole('button', { name: 'Adjust Planner' }).click();
  await desktop.getByText('Prioritized low-cost Indian staples').waitFor();

  // 4. Verify optional consent-gated Gemini personalization path
  await desktop.getByRole('button', { name: 'Edit Preferences' }).click();
  await desktop.getByRole('button', { name: /Available Foods/ }).click();
  await desktop.getByRole('checkbox', { name: /Use Google Gemini to vary my weekly plan/ }).check();
  await desktop.getByRole('button', { name: 'Generate My Meal Plan' }).click();
  assert.equal(plannerRequests, 1);
  await desktop.getByText('Gemini varied · Validated locally').waitFor();

  // 5. Verify mobile dark layout and EN/GU localization across 3 steps
  const mobile = await browser.newPage({ viewport: { width: 375, height: 720 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  await mobile.goto(base + '/coach');
  await mobile.getByRole('heading', { name: 'A meal plan made for you' }).waitFor();
  await mobile.locator('.page-header-actions select').selectOption('gu');
  await mobile.getByRole('button', { name: 'આગળ વધો' }).waitFor();
  await mobile.getByRole('button', { name: 'આગળ વધો' }).click();
  await mobile.getByRole('button', { name: 'આગળ વધો' }).click();
  await mobile.getByRole('button', { name: 'મારી ભોજન યોજના બનાવો' }).waitFor();
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  console.log('Desktop and dark mobile personalized meal planner passed 3-step intake, keyboard numeric editing, milk exclusions, EN/GU localization, PDF exports, local/Gemini routing, swaps, save, and practicality adjustments.');
} finally {
  await browser?.close();
  server.kill();
}
