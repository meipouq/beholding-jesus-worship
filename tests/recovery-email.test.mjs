import { matches } from '../server/passwords.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import nodemailer from 'nodemailer';
import handler from '../api/password-recovery.ts';

test('recovery requires inbox verification and single-use reset tickets', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const hash = (password, salt) =>
    createHash('sha256')
      .update(salt + password + 'bjc_salt_key_2026')
      .digest('hex');
  const setup = readFileSync(new URL('../supabase_worship_setup.sql', import.meta.url), 'utf8');
  const ddl = (name) =>
    setup.slice(setup.indexOf('create table if not exists public.' + name + ' (')).split(');')[0] + ');';
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.role() returns text language sql as $$ select 'service_role'::text $$;
    ${ddl('team_members')}
    ${ddl('worship_team_auth')}
    insert into team_members(id,name,email) values ('1','One','old@example.org'), ('2','Two','member@beholdingjesus.org');
    insert into worship_team_auth(id,name,username,email,password_hash,salt,role)
    select id,name,'member'||id,email,'${hash('current', 'salt')}','salt',case when id='1' then 'worship_super_admin' else 'worship_member' end from team_members;
  `);
  const migration = readFileSync(new URL('../supabase_recovery_email.sql', import.meta.url), 'utf8');
  await db.exec(migration);
  const cookies = ['a'.repeat(64), 'b'.repeat(64)];
  for (const [index, value] of cookies.entries()) {
    await db.query('insert into worship_private.sessions(account_id,digest) values($1,$2)', [
      String(index + 1),
      createHash('sha256').update(value).digest('hex'),
    ]);
  }
  await db.exec(
    "update team_members set email='changed@example.org'; update worship_team_auth set email='changed@example.org'"
  );
  await db.exec(migration);
  const row = async (sql) => (await db.query(sql)).rows[0];
  assert.equal(
    (await row("select has_function_privilege('anon','public.worship_recovery(jsonb)','EXECUTE') as allowed"))
      .allowed,
    false
  );
  const state = () => row("select * from worship_private.recovery where account_id='1'");
  assert.equal((await state()).email, 'old@example.org');
  assert.equal((await state()).verified_at, null);
  const messages = [];
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async (msg) => messages.push(msg) }));
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(String(url), 'https://example.invalid/rest/v1/rpc/worship_recovery');
    const { p } = JSON.parse(options.body);
    const response = await db.query('select public.worship_recovery($1::jsonb) as result', [
      JSON.stringify(p),
    ]);
    return Response.json(response.rows[0].result);
  });
  Object.assign(process.env, {
    SUPABASE_URL: 'https://example.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'test',
    GMAIL_USER: 'test@example.org',
    GMAIL_APP_PASSWORD: 'fake',
  });
  async function call(action, params = {}, status = 200) {
    const res = {
      setHeader() {},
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
        headers: {
          'content-type': 'application/json',
          cookie: '__Host-worship=' + cookies[Number(params.accountId || 1) - 1],
        },
        body: { action, ...params },
      },
      res
    );
    assert.equal(res.code, status, action + ' ' + JSON.stringify(result));
    return result;
  }
  const code = () => messages.at(-1).text.match(/\b\d{6}\b/)[0];
  const request = { accountId: '1', currentPassword: 'current', email: 'New@example.org' };
  await call('send_link_code', { ...request, currentPassword: 'wrong' }, 400);
  await call('send_code', { identifier: 'member2' });
  await call('send_code', { identifier: 'member1' });
  assert.equal(messages.length, 0);
  await call('send_link_code', { ...request, accountId: '1', email: 'old@example.org' }).then(
    async ({ challengeToken }) => {
      await call('confirm_link', { accountId: '1', challengeToken, otp: code() });
    }
  );
  await db.exec('update worship_private.recovery set link_sent=null');
  const link = await call('send_link_code', request);
  assert.equal(messages.at(-1).to.address, 'new@example.org');
  const confirm = { accountId: '1', challengeToken: link.challengeToken, otp: code() };
  await call('send_link_code', request, 429);
  await call('confirm_link', { ...confirm, otp: '000000' }, 400);
  await call('confirm_link', { ...confirm, accountId: '2' }, 401);
  assert.equal((await state()).email, 'old@example.org');
  const reset = async (identifier) => {
    const { challengeToken } = await call('send_code', { identifier });
    const params = { challengeToken, otp: code() };
    const { resetToken } = await call('verify_code', params);
    await call('verify_code', params, 400);
    return { resetToken, newPassword: 'updated' };
  };
  const stale = await reset('@member1');
  assert.equal(messages.at(-1).to.address, 'old@example.org');
  await call('confirm_link', confirm);
  assert.equal(messages.at(-1).to.address, 'old@example.org');
  assert.equal((await state()).email, 'new@example.org');
  assert.ok((await state()).verified_at);
  await call('confirm_link', confirm, 400);
  await call('verify_and_reset', stale, 400);
  const account = () => row("select * from worship_team_auth where id='1'");
  assert.equal((await account()).password_hash, hash('current', 'salt'));
  await db.exec('update worship_private.recovery set reset_sent=null');
  const ticket = await reset('new@example.org');
  assert.equal(messages.at(-1).to.address, 'new@example.org');
  await call('verify_and_reset', ticket);
  await call('verify_and_reset', ticket, 400);
  assert.equal(
    (await row("select count(*)::int as n from worship_private.sessions where account_id='1'")).n,
    0
  );
  const updated = await account();
  assert.ok(await matches('updated', { salt: updated.salt, hash: updated.password_hash }));
  const second = { ...request, accountId: '2' };
  const duplicate = await call('send_link_code', second);
  await call('confirm_link', { accountId: '2', challengeToken: duplicate.challengeToken, otp: code() }, 409);
  await db.exec('update worship_private.recovery set link_sent=null');
  const pending = await call('send_link_code', { ...second, email: 'other@example.org' });
  await db.exec('update worship_private.recovery set link_expires=now()');
  await call('confirm_link', { accountId: '2', challengeToken: pending.challengeToken, otp: code() }, 400);
  for (let i = 1; i <= 5; i++)
    await call('send_link_code', { ...second, currentPassword: 'incorrect' }, i === 5 ? 429 : 400);
  await call('send_link_code', second, 429);
});
