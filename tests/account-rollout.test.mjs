import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldBuild } from '../scripts/check-account-rollout.mjs';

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
    assert.equal(JSON.parse(options.body).p.op, 'available');
    return Response.json({ available: false });
  }), true);
  assert.equal(await shouldBuild({ VERCEL_ENV: 'preview' }), true);
});
