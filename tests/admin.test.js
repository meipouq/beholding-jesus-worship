import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
const sql = (file) => readFileSync(file, 'utf8');

test('Upgrade, account recovery, server permissions and session revocation', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const run = async (statement, args = []) => (await db.query(statement, args)).rows[0];
  const command = async (op, args = {}) =>
    (await run('select public.worship_command($1,$2) as result', [op, JSON.stringify(args)])).result;
  const people = ['johnmiko', 'leader', 'singer', 'spare'];
  await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;create table auth.users(id uuid primary key);
 create table auth.sessions(user_id uuid,id uuid,created_at timestamptz default now());
 create function auth.uid() returns uuid language sql as $$ select current_setting('test.user')::uuid $$;
 create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('session_id',current_setting('test.session')) $$;`);
  await db.exec(
    sql('supabase_worship_setup.sql')
      .split('-- 1. USERS')[1]
      .split('\n')
      .slice(1)
      .join('\n')
      .split('-- Enable Supabase Realtime')[0]
      .replaceAll('uuid_generate_v4()', 'gen_random_uuid()'),
  );
  for (const n of people) {
    await run('insert into team_members(id,name,email) values ($1,$1,$1)', [n]);
    await run(
      "insert into church_members_auth(id,name,username,salt,password_hash) values ($1,$1,$1,'old','old')",
      [n],
    );
  }
  await db.exec('create table public.push_subscriptions(user_id text);');
  await db.exec(sql('supabase/admin.sql'));
  const ownerScript = sql('supabase/owner.sql');
  await assert.rejects(db.exec(ownerScript), /No matching/);
  await db.exec(ownerScript.replace('REPLACE_WITH_VERIFIED_EXISTING_MEMBER_ID', 'johnmiko'));
  const { digest } = await run(
    "select encode(sha256(convert_to(current_setting('worship.one_time_code'),'UTF8')),'hex') as digest",
  );
  const result = await command('redeem', { username: 'johnmiko', ownerDigest: digest });
  assert.equal(result.id, 'johnmiko');
  assert.deepEqual(await command('redeem', { username: 'johnmiko', ownerDigest: digest }), {});
  const session = async (actor) => {
    const id = randomUUID();
    await run('insert into auth.sessions(user_id,id) values ($1,$2)', [actor, id]);
    return { actor, session: id };
  };
  const activate = async (username, stamp) => {
    const uid = randomUUID();
    await run('insert into auth.users values ($1)', [uid]);
    await command('bind', { username, uid, stamp });
    return session(uid);
  };
  const owner = await activate('johnmiko', result.stamp);
  const approve = async (actor, id) => {
    await command('request', { username: id });
    const requestId = (await command('list', actor)).members.find((m) => m.id === id).requested;
    await command('approve', { ...actor, id, username: id, requestId, digest: 'correct' });
  };
  const claim = async (actor, username) => {
    await approve(actor, username);
    const r = await command('redeem', { username, digest: 'correct' });
    assert.equal(r.id, username);
    return activate(username, r.stamp);
  };
  const first = await claim(owner, 'leader');
  await assert.rejects(command('list', first), /Denied/);
  await command('promote', { ...owner, id: 'leader' });
  assert.equal((await command('me', first)).invalid, true);
  const admin = await session(first.actor);
  const member = await claim(admin, 'singer');
  assert.deepEqual((await command('list', admin)).history, []);
  for (const op of ['promote', 'delete', 'close'])
    await assert.rejects(command(op, { ...admin, id: 'singer' }));
  await assert.rejects(command('suspend', { ...admin, id: 'johnmiko' }), /Protected/);
  await approve(admin, 'spare');
  for (let i = 0; i < 5; i++) await command('redeem', { username: 'spare', digest: 'wrong' });
  assert.deepEqual(await command('redeem', { username: 'spare', digest: 'correct' }), {});
  await run("select set_config('test.user',$1,false),set_config('test.session',$2,false)", [
    member.actor,
    member.session,
  ]);
  await db.exec('set role authenticated');
  assert.equal((await run('select count(*) as n from team_members')).n, 4);
  await assert.rejects(
    run("insert into songs(id,title,created_by,updated_by) values ('a','a','a','a')"),
    /row-level security/,
  );
  await assert.rejects(run('select * from church_members_auth'), /permission denied/);
  await assert.rejects(command('list', owner), /permission denied/);
  await run("insert into push_subscriptions values ('singer')");
  await assert.rejects(run("insert into push_subscriptions values ('leader')"), /row-level security/);
  await run("select set_my_availability('On Break')");
  await db.exec('reset role');
  await command('suspend', { ...admin, id: 'singer' });
  assert.equal((await command('me', member)).invalid, true);
  await db.exec('set role authenticated');
  assert.equal((await run('select count(*) as n from team_members')).n, 0);
  await db.exec('reset role');
  assert.equal((await run('select count(*) as n from push_subscriptions')).n, 0);
  await command('demote', { ...owner, id: 'leader' });
  assert.equal((await command('me', admin)).invalid, true);
  await command('delete', { ...owner, id: 'singer' });
  assert.ok((await command('list', owner)).history.some((row) => row.action === 'delete'));
});
