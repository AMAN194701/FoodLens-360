import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { access, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { validatePublicEnv } from '../scripts/public-env.ts';
import { cloudConfig } from '../src/features/cloud/policy.ts';

const remote = 'https://example.supabase.co';
const local = 'http://127.0.0.1:55421';
const publishable = 'sb_publishable_foodlens_fixture';
const secret = 'sb_secret_foodlens_fixture_DO_NOT_BUNDLE';
const settings = (url, key) => ({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key });

function legacyKey(role, alg = 'HS256') {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${encode({ alg, typ: 'JWT' })}.${encode({ iss: 'supabase-demo', role })}`;
  const signature = createHmac('sha256', 'synthetic-signing-material').update(body).digest('base64url');
  return `${body}.${signature}`;
}

test('public environment accepts guest mode and supported Supabase credentials', () => {
  for (const env of [{}, settings('', ''), settings(remote, ''), settings('', publishable), settings(remote, publishable),
    settings(local, publishable), settings(local, legacyKey('anon')), settings('http://[::1]:55421', legacyKey('anon'))]) {
    assert.doesNotThrow(() => validatePublicEnv(env));
  }
  for (const flag of ['', 'true', 'false']) {
    assert.doesNotThrow(() => validatePublicEnv({ ...settings(remote, publishable), VITE_SUPABASE_GOOGLE_ENABLED: flag }));
  }
  assert.deepEqual(cloudConfig(local, legacyKey('anon')), { url: local, key: legacyKey('anon') });
  assert.deepEqual(cloudConfig(remote, publishable), { url: remote, key: publishable });
  assert.equal(cloudConfig(remote, ''), undefined);
});

test('public environment rejects privileged, unsupported and malformed settings without printing values', () => {
  const serverToken = 'foodlens_server_fixture_DO_NOT_BUNDLE';
  for (const env of [
    settings(remote, secret), settings(local, legacyKey('service_role')), settings(local, legacyKey('authenticated')),
    settings(local, legacyKey('anon', 'none')), settings(local, legacyKey('anon').split('.').slice(0, 2).join('.') + '.'),
    settings(remote, legacyKey('anon')), settings('', legacyKey('anon')), settings(local, serverToken),
    settings('http://example.supabase.co', publishable), settings(`https://owner:${serverToken}@example.supabase.co`, publishable),
    settings(`${remote}/${serverToken}`, publishable), settings(`${remote}?token=${serverToken}`, publishable),
    settings(`${remote}#${serverToken}`, publishable), settings('http://localhost.example', legacyKey('anon')),
    { VITE_GEMINI_API_KEY: serverToken }, { VITE_SUPABASE_PUBLISHABLE_KEY_EXTRA: secret },
    { VITE_SUPABASE_GOOGLE_ENABLED: serverToken },
  ]) {
    assert.throws(() => validatePublicEnv(env), (error) => {
      assert.equal(error.message.includes(secret), false);
      assert.equal(error.message.includes(serverToken), false);
      return true;
    });
  }
});

function vite(code, variables = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITE_') && name !== 'DEBUG'));
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    encoding: 'utf8', env: { ...env, ...variables }, timeout: 30_000,
  });
  assert.ifError(run.error);
  return { status: run.status, output: run.stdout + run.stderr };
}

test('Vite enforces the public environment before emitting assets, including file expansion and process overrides', async (t) => {
  const envDir = await mkdtemp(join(tmpdir(), 'foodlens-public-env-'));
  t.after(() => rm(envDir, { recursive: true, force: true }));
  const outDir = join(envDir, 'build');
  const options = JSON.stringify({ envDir, build: { outDir, emptyOutDir: true } });
  const build = `import { build } from 'vite'; await build(${options});`;
  const productionEnv = join(envDir, '.env.production');

  await writeFile(productionEnv, `VITE_SUPABASE_URL=${remote}\nVITE_SUPABASE_PUBLISHABLE_KEY=\${FOODLENS_FIXTURE_SECRET}\n`);
  const expanded = vite(build, { FOODLENS_FIXTURE_SECRET: secret, DEBUG: 'vite:config' });
  assert.notEqual(expanded.status, 0);
  assert.equal(expanded.output.includes(secret), false);
  assert.match(expanded.output, /VITE_SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key/);
  await assert.rejects(access(outDir), { code: 'ENOENT' });

  await writeFile(productionEnv, `VITE_SUPABASE_URL=${remote}\nVITE_SUPABASE_PUBLISHABLE_KEY=${publishable}\n`);
  const override = vite(build, { VITE_SUPABASE_PUBLISHABLE_KEY: secret });
  assert.notEqual(override.status, 0);
  assert.equal(override.output.includes(secret), false);
  assert.match(override.output, /VITE_SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key/);
  await assert.rejects(access(outDir), { code: 'ENOENT' });

  const unknown = vite(build, { VITE_GEMINI_API_KEY: secret });
  assert.notEqual(unknown.status, 0);
  assert.equal(unknown.output.includes(secret), false);
  assert.match(unknown.output, /Remove unrecognized VITE_ variables/);
  await assert.rejects(access(outDir), { code: 'ENOENT' });

  const assertBundle = async (publicValue) => {
    const result = vite(build, { GEMINI_API_KEY: secret, SUPABASE_SERVICE_ROLE_KEY: legacyKey('service_role') });
    assert.equal(result.output.includes(secret), false);
    assert.equal(result.output.includes(legacyKey('service_role')), false);
    assert.equal(result.status, 0, result.output);
    const assets = join(outDir, 'assets');
    const files = (await readdir(assets)).filter((name) => name.endsWith('.js'));
    const contents = (await Promise.all(files.map((name) => readFile(join(assets, name), 'utf8')))).join('\n');
    assert.equal(contents.includes(secret), false);
    assert.equal(contents.includes(legacyKey('service_role')), false);
    assert.equal(contents.includes(publishable), publicValue);
  };
  await assertBundle(true);
  await writeFile(productionEnv, '');
  await assertBundle(false);
  await writeFile(productionEnv, 'NODE_ENV=development\n');
  await assertBundle(false);
});

test('Vite development and preview default to localhost', () => {
  const config = vite(`
    import assert from 'node:assert/strict';
    import { resolveConfig } from 'vite';
    const config = await resolveConfig({ envDir: false }, 'serve');
    assert.equal(config.server.host, 'localhost');
    assert.equal(config.preview.host, 'localhost');
  `);
  assert.equal(config.status, 0, config.output);
});
