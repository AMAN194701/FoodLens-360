import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { normalizeAnalysis } from '../shared/packaged-food.ts';

// Regression: confirming an uncertain multi-photo scan must persist the merged
// analysis into the IndexedDB draft, so reopening it shows one unified record
// instead of resurrecting the separate-photo confirmation flow.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const port = 5194;
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });

const read = (field, value, evidence = value) => ({ field, value, unit: '', basis: '', evidence });
const uncertain = normalizeAnalysis({
  relationship: 'same_product',
  photos: [
    {
      photo: 1, quality: 'readable', match: 'same_product', identityEvidence: '',
      identityLinks: [], multipleProducts: false, nutritionTables: [], nutrientStatements: [],
      ingredientsEvidence: 'Ingredients: Milk solids, Wheat flour, Sugar.',
      observations: [read('brand', 'Example'), read('product_name', 'Example Women Plus')],
    },
    {
      photo: 2, quality: 'readable', match: 'uncertain', identityEvidence: '',
      identityLinks: [], multipleProducts: false, nutrientStatements: [], ingredientsEvidence: '',
      observations: [],
      nutritionTables: [{
        headings: ['Nutrients', 'Per 100 GMS'],
        rows: [
          { label: 'Protein (g)', unit: '', cells: ['15'] },
          { label: 'Added Sugars (g)', unit: '', cells: ['3'] },
          { label: 'Dietary Fibre (g)', unit: '', cells: ['4'] },
          { label: 'Saturated Fat (g)', unit: '', cells: ['2'] },
          { label: 'Sodium (mg)', unit: '', cells: ['100'] },
        ],
      }],
    },
  ],
}, 2);
assert.equal(uncertain.status, 'uncertain');

let requests = 0;
let browser;
try {
  await Promise.race([
    new Promise((resolve) => server.stdout.on('data', (chunk) => { if (chunk.toString().includes(base)) resolve(); })),
    once(server, 'exit').then(() => { throw new Error('Preview did not start'); }),
  ]);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  page.setDefaultTimeout(15_000);
  await page.route('**/api/packaged-food/analyze', async (route) => {
    requests++;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(uncertain) });
  });

  await page.goto(base + '/scanner');
  await page.getByLabel('Upload images').setInputFiles(['public/packaged-groceries.webp', 'public/packaged-groceries.webp']);
  await page.getByRole('button', { name: 'Save for later', exact: true }).click();
  await page.getByText('Draft saved on this device.', { exact: true }).waitFor();

  await page.goto(base + '/history');
  await page.locator('summary').filter({hasText:'Saved drafts & storage'}).click();
  await page.getByRole('button', { name: 'Open draft', exact: true }).click();
  await page.getByRole('button', { name: 'Check this food', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm same package' }).waitFor();
  assert.equal(requests, 1);

  await page.getByRole('button', { name: 'Confirm same package' }).click();
  await page.getByRole('heading', { name: 'Label analysis' }).waitFor();
  // One unified record: a single allergen panel and no per-photo sections.
  await page.getByRole('heading', { name: 'Allergens & package warnings' }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Label analysis' }).count(), 1);
  assert.equal(await page.getByRole('region', { name: 'Photo 1 readings' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Confirm same package' }).count(), 0);

  // The merged record is what IndexedDB holds — success reported only after commit.
  const stored = await page.evaluate(async () => new Promise((resolve, reject) => {
    const request = indexedDB.open('foodlens-offline', 2);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('scan-drafts', 'readonly');
      const list = tx.objectStore('scan-drafts').index('workspace').getAll('guest');
      tx.oncomplete = () => {
        db.close();
        const draft = list.result.find((item) => item.result);
        resolve(draft ? { status: draft.result.status, userConfirmed: draft.result.userConfirmed, files: draft.files.length, photos: draft.photoCount } : null);
      };
      tx.onerror = () => reject(tx.error);
    };
    request.onerror = () => reject(request.error);
  }));
  assert.deepEqual(stored, { status: 'success', userConfirmed: true, files: 0, photos: 2 });

  // Reopening after reload shows the unified analysis without re-analyzing.
  await page.goto(base + '/history');
  await page.locator('summary').filter({hasText:'Saved drafts & storage'}).click();
  await page.getByRole('button', { name: 'Reopen analysis', exact: true }).click();
  await page.getByRole('heading', { name: 'Label analysis' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Confirm same package' }).count(), 0);
  assert.equal(requests, 1);

  console.log('Chrome verified user-confirmed merged analyses persist in IndexedDB drafts and reopen unified without re-analysis.');
} finally {
  await browser?.close();
  server.kill();
}
