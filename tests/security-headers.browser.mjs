// Run after npm run build. All responses are local or mocked inside Chromium.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { readAssetHeaders } from '../scripts/security-headers.ts';
import { pngBytes } from './image-fixtures.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const port = 5203;
const app = `http://127.0.0.1:${port}`;
const headers = readAssetHeaders(await readFile('dist/_headers', 'utf8'));
let foreignFetches = 0;
const foreign = createServer((request, response) => {
  if (request.url === '/frame') {
    response.writeHead(200, { 'Content-Type': 'text/html' }).end(`<!doctype html><iframe src="${app}/scanner"></iframe>`);
    return;
  }
  foreignFetches++;
  response.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain' }).end('Synthetic probe');
});
foreign.listen(0, '127.0.0.1');
await once(foreign, 'listening');
const external = `http://127.0.0.1:${foreign.address().port}`;
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1',
  '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });

let browser;
try {
  await Promise.race([
    new Promise(resolve => preview.stdout.on('data', data => { if (data.toString().includes(app)) resolve(); })),
    once(preview, 'exit').then(() => { throw new Error('Vite preview did not start'); }),
  ]);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  await page.addInitScript(() => {
    window.policyViolations = [];
    document.addEventListener('securitypolicyviolation', event => window.policyViolations.push(event.effectiveDirective));
  });
  let catalogueImages = 0;
  const catalogue = 'https://images.openfoodfacts.org/images/products/123/example.jpg';
  await context.route(catalogue, async route => {
    catalogueImages++;
    await route.fulfill({ contentType: 'image/png', body: pngBytes });
  });

  const navigation = await page.goto(app + '/scanner');
  for (const [name, value] of Object.entries(headers)) assert.equal(navigation.headers()[name], value, name);
  await page.getByRole('button', { name: 'Check this food' }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.policyViolations), []);

  const probes = await page.evaluate(async ({ catalogue, external }) => {
    const script = document.createElement('script');
    script.textContent = 'document.body.dataset.inlineProbe = "ran"';
    document.head.append(script);
    const button = document.createElement('button');
    button.setAttribute('onclick', 'document.body.dataset.handlerProbe = "ran"');
    document.body.append(button);
    button.click();
    const style = document.createElement('style');
    style.textContent = 'body { --foodlens-probe: allowed; }';
    document.head.append(style);

    const icon = new Image();
    icon.src = catalogue;
    await icon.decode();
    const inlineStyle = getComputedStyle(document.body).getPropertyValue('--foodlens-probe');
    const manifest = await fetch('/manifest.webmanifest');
    const blocked = await fetch(external + '/blocked').then(() => false, () => true);
    return { inline: document.body.dataset.inlineProbe, handler: document.body.dataset.handlerProbe,
      inlineStyle, blocked, sameOrigin: manifest.ok };
  }, { catalogue, external });
  assert.deepEqual(probes, { inline: undefined, handler: undefined, inlineStyle: '', blocked: true, sameOrigin: true });
  assert.equal(catalogueImages, 1);
  assert.equal(foreignFetches, 0);
  await page.waitForFunction(() => ['script-src-elem', 'script-src-attr', 'style-src-elem', 'connect-src']
    .every(directive => window.policyViolations.includes(directive)));

  const refused = page.waitForEvent('console', { predicate: message =>
    /frame-ancestors|refused to display.+in a frame/i.test(message.text()) });
  await page.goto(external + '/frame');
  await refused;
  assert.equal(await page.frameLocator('iframe').getByRole('button', { name: 'Check this food' }).count(), 0);
  console.log('Chromium enforced script and style restrictions, blocked unlisted connections and framing, and allowed same-origin assets and mocked catalogue images.');
} finally {
  await browser?.close();
  preview.kill();
  await new Promise(resolve => foreign.close(resolve));
}
