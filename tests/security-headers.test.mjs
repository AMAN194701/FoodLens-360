import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assetHeadersFile, browserSecurityHeaders, readAssetHeaders } from '../scripts/security-headers.ts';
import { apiContentSecurityPolicy, secureApiResponse, securityHeaders } from '../shared/security-headers.ts';

const policy = (env = {}) => Object.fromEntries(browserSecurityHeaders(env)['Content-Security-Policy']
  .split('; ').map(directive => directive.split(' ')).map(([name, ...sources]) => [name, sources]));
const syntheticKey = 'sb_publishable_test_only';
const configuration = url => ({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: syntheticKey });

test('the document policy denies inline execution, embedding, plugins and unlisted network destinations', () => {
  const directives = policy();
  for (const directive of ['default-src', 'script-src-attr', 'style-src-attr', 'object-src', 'frame-src', 'frame-ancestors', 'base-uri']) {
    assert.deepEqual(directives[directive], ["'none'"], directive);
  }
  for (const directive of ['script-src', 'style-src', 'form-action', 'worker-src', 'connect-src', 'manifest-src']) {
    assert.deepEqual(directives[directive], ["'self'"], directive);
  }
  assert.deepEqual(directives['img-src'], ["'self'", 'data:', 'blob:', 'https://images.openfoodfacts.org']);
  assert.doesNotMatch(JSON.stringify(directives), /\*|unsafe-(?:eval|inline)/);
});

test('only the configured Supabase origin is added to connect-src', () => {
  for (const url of ['https://database.example.test/', 'http://127.0.0.1:55421', 'http://[::1]:55421']) {
    assert.deepEqual(policy(configuration(url))['connect-src'], ["'self'", new URL(url).origin]);
  }
  assert.deepEqual(policy({ VITE_SUPABASE_URL: 'https://database.example.test' })['connect-src'], ["'self'"]);
  const source = assetHeadersFile(browserSecurityHeaders(configuration('https://database.example.test')));
  assert.doesNotMatch(source, /sb_publishable|supabase\.co|googleapis|accounts\.google/);
});

test('a URL containing CSP delimiters cannot enter the generated policy', () => {
  assert.throws(() => browserSecurityHeaders(configuration('https://example.test;script-src')), /Content Security Policy/);
});

test('the build manifest round-trips enforcing headers for preview and rejects missing or duplicate policy', () => {
  const expected = browserSecurityHeaders({});
  const headers = readAssetHeaders(assetHeadersFile(expected));
  for (const [key, value] of Object.entries(expected)) assert.equal(headers[key.toLowerCase()], value);
  assert.throws(() => readAssetHeaders('/*\n  X-Content-Type-Options: nosniff\n'), /Missing build Content Security Policy/);
  assert.throws(() => readAssetHeaders(assetHeadersFile(expected) + "  Content-Security-Policy: default-src *\n"), /Invalid build/);
});

test('Worker response headers deny document behavior and preserve API metadata and body', async () => {
  const response = secureApiResponse(Response.json({ error: 'Synthetic quota' }, {
    status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' },
  }));
  for (const [name, value] of Object.entries(securityHeaders)) assert.equal(response.headers.get(name), value);
  assert.equal(response.headers.get('Content-Security-Policy'), apiContentSecurityPolicy);
  assert.equal(response.headers.get('Retry-After'), '30');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: 'Synthetic quota' });
  const empty = secureApiResponse(new Response(null, { status: 204 }));
  assert.equal(empty.status, 204);
  assert.equal(empty.body, null);
});
