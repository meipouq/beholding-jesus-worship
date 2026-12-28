import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/accounts.ts';

test('Account API binds the verified session and rechecks the password before granting access', async (t) => {
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';
  process.env.VITE_SUPABASE_ANON_KEY = 'public';
  const token =
    'test.' +
    Buffer.from(JSON.stringify({ session_id: 'current-session' })).toString('base64url') +
    '.test';
  const user = {
    id: 'real-id',
    email: 'sample@example.com',
    aud: 'authenticated',
    created_at: '2026-01-01',
  };
  let role = 'member',
    operations = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    const body = JSON.parse(init?.body || '{}');
    if (url.pathname.endsWith('/rpc/worship_command')) {
      operations.push(body);
      if (body.op === 'limit') return Response.json(1);
      if (body.op === 'me') return Response.json({ access: role });
      return Response.json({});
    }
    if (url.pathname.endsWith('/user')) return Response.json(user);
    if (url.pathname.endsWith('/token')) {
      if (body.password !== 'only-for-test')
        return Response.json({ message: 'bad credentials' }, { status: 400 });
      return Response.json({
        user,
        access_token: token,
        refresh_token: 'test',
        token_type: 'bearer',
        expires_in: 3600,
      });
    }
    if (url.pathname.endsWith('/logout')) return new Response(null, { status: 204 });
    throw Error('Unexpected API request');
  });
  const call = async (body, auth = true) => {
    const req = {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json', authorization: auth ? 'Bearer ' + token : '' },
    };
    const res = {
      code: 200,
      setHeader() {},
      status(n) {
        this.code = n;
        return this;
      },
      json(data) {
        return { code: this.code, data };
      },
    };
    return handler(req, res);
  };
  const promote = {
    action: 'promote',
    actor: 'spoof',
    access: 'owner',
    id: 'target',
    confirm: 'only-for-test',
  };
  assert.equal((await call(promote, false)).code, 401);
  assert.equal((await call(promote)).code, 403);
  role = 'owner';
  assert.equal((await call({ ...promote, confirm: 'wrong' })).code, 400);
  assert.equal(
    operations.some((c) => c.op === 'promote'),
    false,
  );
  assert.equal((await call(promote)).code, 200);
  assert.equal(operations.at(-1).args.actor, user.id);
  assert.equal(operations.at(-1).args.session, 'current-session');
  assert.equal((await call({ action: 'bind' })).code, 400);
  const approved = await call({ ...promote, action: 'approve', username: 'sample', requestId: 'id' });
  assert.match(approved.data.code, /^[0-9]{6}$/);
  assert.equal(operations.at(-1).args.digest.length, 64);
  assert.equal(operations.at(-1).args.code, undefined);
  assert.ok(!JSON.stringify(operations).includes('only-for-test'));
});
