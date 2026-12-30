import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldBuild } from '../scripts/check-account-rollout.mjs';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

test('Vercel runs the account check before building with normal exit codes', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
  assert.equal(config.ignoreCommand, undefined);
  assert.equal(config.buildCommand, 'node scripts/check-account-rollout.mjs && npm run build');
  const run = env => spawnSync(process.execPath, ['scripts/check-account-rollout.mjs'], {
    cwd: new URL('../', import.meta.url), env, encoding: 'utf8',
  });
  const missing = run({ VERCEL_ENV: 'production', VITE_SUPABASE_URL: 'https://test.supabase.co' });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Missing SUPABASE_SERVICE_ROLE_KEY/);
  assert.equal(run({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'main' }).status, 1);
  assert.equal(run({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'feature' }).status, 0);
});

test('reports HTTP status without exposing response details or keys', async () => {
  const messages = [];
  const env = { SUPABASE_URL: 'https://test.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test' };
  assert.equal(await shouldBuild(env, async () => new Response('sensitive', { status: 401 }),
    message => messages.push(message)), false);
  assert.deepEqual(messages, ['Account check failed: worship_accounts returned HTTP 401']);
});

test('keep existing production until the dedicated account RPC is ready', async () => {
  const env = {
    VERCEL_ENV: 'production',
    VITE_SUPABASE_URL: 'https://test.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test',
  };
  assert.equal(await shouldBuild({}, () => assert.fail()), false);
  assert.equal(await shouldBuild(env, async () => new Response('', { status: 404 })), false);
  assert.equal(await shouldBuild(env, async () => Response.json({ error: 'denied' })), false);
  assert.equal(await shouldBuild(env, async () => { throw new Error('offline'); }), false);
  assert.equal(await shouldBuild(env, async (url, options) => {
    assert.equal(url.href, 'https://test.supabase.co/rest/v1/rpc/worship_accounts');
    assert.equal(options.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
    assert.equal(JSON.parse(options.body).p.op, 'version');
    return Response.json({ version: 2 });
  }), true);
  assert.equal(await shouldBuild({ VERCEL_ENV: 'preview' }), true);
});
