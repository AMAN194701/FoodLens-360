import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { navigation } from '../src/data/navigation.ts';
import { groups } from '../src/features/cloud/datasets.ts';
import { coachTools } from '../shared/coach.ts';

// The Smart Grocery Basket feature was retired. These guards fail if any part of
// it becomes reachable again through navigation, routing, coach tools, cloud
// sync datasets, or the language dictionaries.
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('basket is absent from navigation, routes and the app shell', () => {
  assert.ok(navigation.every(({ to }) => to !== '/basket'));
  const app = read('../src/App.tsx');
  assert.doesNotMatch(app, /BasketProvider|path="basket"|pages\/Basket|features\/basket/);
  const home = read('../src/pages/Home.tsx');
  assert.doesNotMatch(home, /\/basket|Grocery basket|ShoppingBasket/);
  const scanner = read('../src/pages/Scanner.tsx');
  assert.doesNotMatch(scanner, /Basket|basket/);
});

test('basket is absent from cloud sync datasets and coach tools', () => {
  assert.equal('baskets' in groups, false);
  assert.deepEqual(Object.keys(groups).sort(), ['comparisons', 'history', 'preferences', 'profiles']);
  assert.ok(!coachTools.includes('basket'));
  assert.ok(!coachTools.includes('optimization'));
  const datasets = read('../src/features/cloud/datasets.ts');
  assert.doesNotMatch(datasets, /basketKey|parseBasket/);
});

test('basket strings are removed from every language dictionary', () => {
  for (const file of ['../src/features/i18n/hi.ts', '../src/features/i18n/gu.ts']) {
    const text = read(file).toLowerCase();
    assert.ok(!text.includes('basket'), file);
    assert.ok(!text.includes('smart grocery'), file);
  }
});
