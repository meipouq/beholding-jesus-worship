import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { OAuth2Client } from 'google-auth-library';
import handler from '../api/google.ts';

test('Google signup, session binding and explicit password-confirmed linking', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  const setup = read('supabase_worship_setup.sql');
  const ddl = (name) =>
    setup.slice(setup.indexOf('create table if not exists public.' + name + ' (')).split(');')[0] + ');';
  const hash = (s) => createHash('sha256').update(s).digest('hex');
  const session = 'b'.repeat(64);
  await db.exec(`create role anon; create role authenticated; create role service_role;
 create schema auth;
 create function auth.role() returns text language sql as $$ select 'service_role'::text $$;
 ${ddl('team_members')}
 ${ddl('worship_team_auth')}
 insert into team_members(id,name,email) values ('1','Owner','owner@gmail.com');
 insert into worship_team_auth(id,name,username,salt,password_hash,role)
 values('1','Owner','quopiem','salt','${hash('saltcurrentbjc_salt_key_2026')}','worship_super_admin');`);
  await db.exec(read('supabase_recovery_email.sql'));
  await db.exec(read('supabase_google.sql'));
  await db.exec(read('supabase_google.sql'));
  await db.exec(
    "insert into worship_private.sessions(digest,account_id) values('" + hash(session) + "','1')",
  );
  for (const role of ['anon', 'authenticated']) {
    assert.equal(
      (
        await db.query(
          "select has_function_privilege('" + role + "','public.worship_google(jsonb)','execute') as allowed",
        )
      ).rows[0].allowed,
      false,
    );
  }
  Object.assign(process.env, {
    SUPABASE_URL: 'https://example.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'test',
    GOOGLE_CLIENT_ID: '',
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const rpc = String(url).split('/').pop();
    assert.ok(['worship_google', 'worship_accounts'].includes(rpc));
    const { p } = JSON.parse(options.body);
    const response = await db.query('select public.' + rpc + '($1::jsonb) as result', [JSON.stringify(p)]);
    return Response.json(response.rows[0].result);
  });
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    email: 'singer@gmail.com',
    email_verified: true,
    name: 'Singer',
    sub: '123',
    iat: now,
    exp: now + 3600,
  };
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async ({ idToken, audience }) => {
    assert.equal(audience, 'test.apps.googleusercontent.com');
    if (idToken !== 'valid') throw Error('Invalid token');
    return { getPayload: () => claims };
  });
  let cookie = '';
  let setCookie;
  async function post(action, params = {}) {
    setCookie = '';
    return handler(
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: { action, credential: 'valid', ...params },
      },
      {
        setHeader(k, v) {
          if (k === 'Set-Cookie') setCookie = v;
        },
        status() {
          return this;
        },
        json(v) {
          return v;
        },
      },
    );
  }
  async function configure(actor) {
    const cfg = await post('config', { actor });
    assert.equal(cfg.enabled, true);
    cookie = setCookie.split(';')[0] + (actor ? '; __Host-worship=' + session : '');
    claims.nonce = cfg.nonce;
    return cfg;
  }
  assert.equal((await post('config')).enabled, false);
  process.env.GOOGLE_CLIENT_ID = 'test.apps.googleusercontent.com';
  await configure();
  assert.ok((await post('signin', { credential: 'invalid' })).error);
  claims.email_verified = false;
  assert.ok((await post('signin')).error);
  claims.email_verified = true;
  assert.equal((await post('signin')).identity.email, claims.email);
  const input = {
    username: 'singer',
    role: 'super_admin',
    profile: { name: 'Singer', role_title: 'Worship Leader', role: 'admin' },
  };
  const { user } = await post('register', input);
  assert.equal(user.role, 'ministry_member');
  assert.match(setCookie, /HttpOnly/);
  const signupCookie = setCookie.split(';')[0];
  const originalCookie = cookie;
  cookie = signupCookie;
  const status = await post('config', { actor: user.id });
  assert.equal(status.hasPassword, false);
  assert.equal(status.email, claims.email);
  cookie = originalCookie;
  assert.equal(
    (
      await db.query(
        'select email from worship_private.recovery where verified_at is not null and account_id=$1',
        [user.id],
      )
    ).rows[0].email,
    claims.email,
  );
  assert.ok((await post('signin')).error);
  await configure();
  assert.equal((await post('signin')).user.id, user.id);
  claims.sub = '456';
  claims.email = 'owner@gmail.com';
  await configure();
  assert.match((await post('signin')).error, /already in use/);
  const oldNonce = claims.nonce;
  cookie = '__Host-worship=' + session;
  assert.equal((await configure('1')).email, null);
  const linkNonce = claims.nonce;
  claims.nonce = oldNonce;
  assert.ok((await post('preview', { actor: '1' })).error);
  claims.nonce = linkNonce;
  assert.equal((await post('preview', { actor: '1' })).identity.email, claims.email);
  assert.ok((await post('link', { actor: '1', currentPassword: 'wrong' })).error);
  assert.equal((await post('link', { actor: '1', currentPassword: 'current' })).email, claims.email);
  cookie = '';
  await configure();
  const owner = (await post('signin')).user;
  assert.equal(owner.role, 'super_admin');
  assert.equal(owner.id, '1');
});
