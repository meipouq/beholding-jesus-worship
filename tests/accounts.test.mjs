import nodemailer from 'nodemailer';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import handler from '../api/accounts.ts';

test('dedicated worship accounts, access control and revocation', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  const setup = read('supabase_worship_setup.sql');
  const ddl = (name) =>
    setup.slice(setup.indexOf('create table if not exists public.' + name + ' (')).split(');')[0] + ');';
  const hash = createHash('sha256').update('saltcurrentbjc_salt_key_2026').digest('hex');
  await db.exec(`
 create role anon;
 create role authenticated;
 create role service_role;
 create schema auth;
 create function auth.role() returns text language sql as $$ select 'service_role'::text $$;
 ${ddl('team_members')}
 ${ddl('worship_team_auth')}
 create table public.church_members_auth(id text primary key);
 insert into public.church_members_auth values('2');
 grant all on all tables in schema public to anon,authenticated;
 insert into team_members(id,name,email) values ('1','Owner','one@example.org'),('2','Singer','two@example.org'),('3','Leader','three@example.org');
 insert into worship_team_auth(id,name,username,salt,password_hash,role)
 select id,name,case when id='1' then 'quopiem' else lower(name) end,'salt','${hash}',
 case when id='3' then 'worship_admin' else 'worship_member' end from team_members;
 `);
  const run = async () => {
    await db.exec(read('supabase_recovery_email.sql'));
  };
  const check = async () => (await db.query(read('supabase_account_check.sql'))).rows[0];
  assert.equal(Number((await check()).legacy_owner_to_review), 1);
  await assert.rejects(run, /Review existing owner role/);
  await db.exec("rollback; update worship_team_auth set role='worship_super_admin' where id='1'");
  assert.equal((await check()).super_admins, '@quopiem');
  await run();
  await run();
  const row = async (sql) => (await db.query(sql)).rows[0];
  for (const role of ['anon', 'authenticated']) {
    for (const table of ['worship_team_auth', 'team_members']) {
      assert.equal(
        (
          await row(
            `select has_table_privilege('${role}','public.${table}','select,insert,delete,update') as value`
          )
        ).value,
        false
      );
    }
    assert.equal(
      (
        await row(
          `select has_function_privilege('${role}','public.worship_accounts(jsonb)','execute') as value`
        )
      ).value,
      false
    );
  }
  Object.assign(process.env, { SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test' });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(String(url), 'https://example.invalid/rest/v1/rpc/worship_accounts');
    const { p } = JSON.parse(options.body);
    const response = await db.query('select public.worship_accounts($1::jsonb) as result', [
      JSON.stringify(p),
    ]);
    return Response.json(response.rows[0].result);
  });
  const member = {},
    owner = {},
    admin = {},
    fresh = {};
  async function call(browser, action, params = {}, expected = 200) {
    const res = {
      setHeader(name, value) {
        if (name === 'Set-Cookie') {
          assert.match(value, /HttpOnly; Secure; SameSite=Strict/);
          browser.cookie = value.split(';')[0];
        }
      },
      status(code) {
        this.code = code;
        return this;
      },
      json(data) {
        return data;
      },
    };
    const result = await handler(
      {
        method: 'POST',
        headers: { cookie: browser.cookie, 'content-type': 'application/json' },
        body: { actor: browser.actor, action, ...params },
      },
      res
    );
    assert.equal(res.code, expected, action + ': ' + JSON.stringify(result));
    assert.doesNotMatch(JSON.stringify(result), /password_hash|"salt"|scrypt-v1/);
    if (result.user) browser.actor = result.user.id;
    return result;
  }
  const messages = [];
  process.env.GMAIL_USER = 'test@example.org';
  process.env.GMAIL_APP_PASSWORD = 'fake';
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async (m) => messages.push(m) }));
  const code = () => messages.at(-1).text.match(/\b\d{6}\b/)[0];
  const login = (browser, username, password = 'current', status = 200) =>
    call(browser, 'login', { username, password }, status);
  await call({}, 'list', { actor: '1' }, 401);
  await login(member, 'singer', 'wrong', 400);
  assert.equal((await login(member, '@Singer')).user.role, 'ministry_member');
  assert.match(
    (await row("select password_hash from worship_team_auth where id='2'")).password_hash,
    /^scrypt-v1:/
  );
  assert.equal((await login(owner, 'quopiem')).user.role, 'super_admin');
  assert.equal((await login(admin, 'leader')).user.role, 'admin');
  await call(member, 'list', { actor: '1' }, 401);
  await call(member, 'role', { target: '2', promote: true }, 403);
  await call(member, 'delete', { target: '3' }, 403);
  await call(member, 'save', { target: '1', profile: { name: 'Other', availability: 'Available' } }, 403);
  await call(member, 'save', {
    target: '2',
    profile: {
      name: 'Singer',
      availability: 'Travel',
      availability_start: '2027-01-01',
      availability_end: '2027-01-03',
      availability_note: 'Away',
      role: 'super_admin',
      role_title: 'Ministry Head',
      email: 'new@example.org',
    },
  });
  assert.equal((await call(member, 'me')).role, 'ministry_member');
  assert.equal((await call(member, 'directory')).members.length, 3);
  const saved = (await call(admin, 'directory')).members.find((m) => m.id === '2');
  assert.equal(saved.availability_end, '2027-01-03');
  assert.equal(saved.availability_note, 'Away');
  await call(member, 'save', { target: '2', profile: { ...saved, availability_end: '2026-12-31' } }, 400);
  await call(
    member,
    'register',
    { username: 'blocked', actor: '', password: 'testing', profile: { name: 'Blocked' } },
    403
  );
  await call(member, 'photo', { avatar: 'not-an-image' }, 400);
  const avatar = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  await call(member, 'photo', { avatar });
  const switching = { username: 'singer', password: 'current' };
  await call(admin, 'login', switching, 403);
  await db.exec("update worship_private.recovery set verified_at=now() where account_id='2'");
  const otherDevice = {};
  await login(otherDevice, 'leader');
  const before = otherDevice.cookie;
  const start = await call(otherDevice, 'login', switching, 202);
  assert.equal(otherDevice.cookie, before);
  assert.equal(messages.at(-1).to.address, 'two@example.org');
  const challenge = { ...switching, challengeToken: start.challengeToken, otp: code() };
  assert.equal(
    (
      await row(
        'select extract(epoch from (expires-issued))::integer as seconds from worship_private.account_codes'
      )
    ).seconds,
    90
  );
  await call(otherDevice, 'login', { ...challenge, otp: '000000' }, 400);
  assert.equal((await call(otherDevice, 'me')).username, 'leader');
  await call(otherDevice, 'login', switching, 429);
  await db.exec("update worship_private.account_codes set expires=now(),issued=now()-interval '90 seconds'");
  await call(otherDevice, 'login', challenge, 400);
  const again = await call(otherDevice, 'login', switching, 202);
  assert.notEqual(again.challengeToken, start.challengeToken);
  await call(otherDevice, 'login', challenge, 400);
  const correct = { ...switching, challengeToken: again.challengeToken, otp: code() };
  const switched = await call(otherDevice, 'login', correct);
  assert.equal(switched.user.username, 'singer');
  assert.equal(switched.user.avatar, avatar);
  await call(otherDevice, 'login', correct, 400);
  assert.equal((await call(admin, 'list')).accounts.length, 3);
  assert.equal(
    (
      await call(fresh, 'register', {
        username: 'four',
        password: 'current',
        profile: { name: 'Fourth', role: 'admin' },
      })
    ).user.role,
    'ministry_member'
  );
  assert.equal((await call(fresh, 'available', { username: 'four' })).available, false);
  await call(admin, 'role', { target: '2', promote: true }, 403);
  await call(owner, 'role', { target: '2', promote: true });
  assert.equal((await call(member, 'me')).role, 'admin');
  await call(admin, 'reset_member', { target: '2', newPassword: 'different' }, 403);
  await call(owner, 'role', { target: '2', promote: false });
  const stale = { ...member };
  const change = { username: 'singer', currentPassword: 'current', newPassword: 'newpassword' };
  const step = await call(member, 'change', change, 202);
  const expired = { ...change, challengeToken: step.challengeToken, otp: code() };
  await db.exec("update worship_private.account_codes set expires=now(),issued=now()-interval '90 seconds'");
  await call(member, 'change', expired, 400);
  const next = await call(member, 'change', change, 202);
  assert.notEqual(next.challengeToken, step.challengeToken);
  const answer = { ...change, challengeToken: next.challengeToken, otp: code() };
  await call(otherDevice, 'change', answer, 400);
  assert.equal(messages.at(-1).to.address, 'two@example.org');
  await call(member, 'change', { ...answer, otp: '000000' }, 400);
  await call(member, 'change', { ...answer, newPassword: 'different' }, 400);
  assert.equal((await call(stale, 'me')).username, 'singer');
  await call(member, 'change', answer);
  await call(otherDevice, 'me', {}, 401);
  await call(stale, 'me', {}, 401);
  await call(member, 'me');
  await call(admin, 'reset_member', { target: '2', newPassword: 'different' });
  await call(member, 'me', {}, 401);
  delete member.actor;
  await login(member, 'singer', 'different');
  await call(admin, 'delete', { target: '2' });
  await call(member, 'me', {}, 401);
  assert.equal((await row("select id from church_members_auth where id='2'")).id, '2');
  const old = { ...fresh };
  await call(fresh, 'logout');
  await call(old, 'me', {}, 401);
  for (let i = 0; i < 5; i++) await login(fresh, 'four', 'wrong', 400);
  await login(fresh, 'four', 'current', 400);
});
