import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

// Regression guard for the retired Smart Grocery Basket: the route is gone,
// no navigation or home link points to it, and retained pages still work.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const port = 5190;
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });

let browser;
try {
  await Promise.race([
    new Promise((resolve) => server.stdout.on('data', (chunk) => { if (chunk.toString().includes(base)) resolve(); })),
    once(server, 'exit').then(() => { throw new Error('Preview did not start'); }),
  ]);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  page.setDefaultTimeout(10_000);

  await page.goto(base + '/basket');
  await page.getByRole('heading', { name: 'Page unavailable' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Smart Grocery Basket' }).count(), 0);

  await page.goto(base + '/');
  await page.getByRole('heading', { name: 'Know your food.' }).waitFor();
  assert.equal(await page.getByRole('link', { name: /Grocery basket/i }).count(), 0);
  assert.equal(await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Smart Grocery Basket' }).count(), 0);

  await page.goto(base + '/scanner');
  await page.getByRole('heading', { name: 'Is this food good for you?' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /basket/i }).count(), 0);

  console.log('Chrome verified Smart Grocery Basket route, navigation, home card and scanner actions are fully retired.');
} finally {
  await browser?.close();
  server.kill();
}
