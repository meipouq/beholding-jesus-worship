import { createClient } from '@supabase/supabase-js';
import { createHash, createHmac, randomInt, randomUUID } from 'node:crypto';

const actions = [
  'settings',
  'login',
  'register',
  'available',
  'request',
  'redeem',
  'me',
  'list',
  'approve',
  'reject',
  'promote',
  'demote',
  'suspend',
  'restore',
  'delete',
  'open',
  'close',
  'password',
];
const publicActions = ['login', 'register', 'available', 'request', 'redeem'];
const clean = (s: unknown, max = 80) => (typeof s === 'string' ? s.trim().slice(0, max) : '');

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (error: string, status = 400) => res.status(status).json({ error });
  if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json'))
    return fail('Use a JSON POST.', 405);
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anon = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key || !anon) return fail('Account service is awaiting setup.', 503);
  const options = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  };
  const db = createClient(url, key, options);
  const signIn = (email: string, password: string) =>
    createClient(url, anon, options).auth.signInWithPassword({ email, password });
  const call = async (op: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc('worship_command', { op, args });
    if (error) throw Error('Database refused operation');
    return data;
  };
  const opaque = (value: string) => createHmac('sha256', key).update(value).digest('hex');
  const body = req.body || {};
  const op = body.action;
  const name = clean(body.username, 26).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!actions.includes(op)) return fail('Unknown action');
  if (publicActions.includes(op) && !/^[a-z0-9_.]{3,25}$/.test(name))
    return fail('Use 3–25 letters, numbers, dots or underscores.');
  if (
    ['register', 'redeem', 'password'].includes(op) &&
    (password.length < 12 || Buffer.byteLength(password) > 72)
  )
    return fail('Choose at least 12 characters, up to 72 bytes.');
  try {
    const limited = async (bucket: string, max: number) =>
      (await call('limit', { bucket: opaque(bucket) })) > max;
    if (op === 'settings') return res.json({ registration: await call('settings', {}) });
    if (publicActions.includes(op)) {
      const ip = req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
      if (await limited(op + ':ip:' + ip, op === 'available' ? 150 : 60))
        return fail('Please try again in 10 minutes.', 429);
      if (op === 'request') {
        if (!(await limited('request:' + name, 4))) await call('request', { username: name });
        return res.json({ ok: true });
      }
      const provision = async (args: Record<string, unknown>, bind: boolean) => {
        const { data, error } = await db.auth.admin.createUser({
          email: randomUUID() + '@example.com',
          password,
          email_confirm: true,
        });
        if (error || !data.user)
          return fail('Could not set password. Try a different password or request a fresh code.');
        try {
          await call(bind ? 'bind' : 'register', { ...args, username: name, uid: data.user.id });
        } catch (e) {
          await db.auth.admin.deleteUser(data.user.id);
          throw e;
        }
        return res.json({ ok: true });
      };
      if (op === 'redeem') {
        const code = clean(body.code);
        if (!/^(\d{6}|[a-f0-9]{32})$/.test(code)) return fail('Check your private code.');
        const account = await call('redeem', {
          username: name,
          digest: opaque(name + ':' + code),
          ownerDigest: createHash('sha256').update(code).digest('hex'),
        });
        if (!account.id) return fail('The code is invalid or expired. Please request a new one.');
        if (!account.uid) return await provision({ stamp: account.stamp }, true);
        const { error } = await db.auth.admin.updateUserById(account.uid, { password });
        if (error) return fail('Password could not be saved. Request a new code.');
        return res.json({ ok: true });
      }
      const found = await call('lookup', { username: name });
      if (op === 'available')
        return res.json({
          available: found.registration && !found.taken,
          error: !found.registration
            ? 'Registration is currently closed.'
            : found.taken
              ? 'Choose another username.'
              : undefined,
        });
      if (op === 'register') {
        const full = clean(body.fullName);
        if (!found.registration || found.taken || full.length < 2)
          return fail('Registration unavailable. Check your details.');
        return await provision(
          {
            id: 'usr-' + randomUUID(),
            name: full,
            avatar: full
              .split(/\s+/)
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase(),
            ministry: clean(body.roleTitle),
            range: clean(body.vocalRange),
            instrument: clean(body.instrument),
          },
          false,
        );
      }
      const denied = () =>
        fail('Check your details. For a first sign-in after the upgrade, use Forgot password.', 401);
      if ((await limited('login:' + name, 15)) || !found.uid || found.suspended || !password)
        return denied();
      const {
        data: { user },
      } = await db.auth.admin.getUserById(found.uid);
      if (!user?.email) return denied();
      const {
        data: { session },
      } = await signIn(user.email, password);
      if (!session || session.user.id !== found.uid) return denied();
      return res.json({ access_token: session.access_token, refresh_token: session.refresh_token });
    }
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    const invalid = () => fail('Please sign in again.', 401);
    if (!token) return invalid();
    const {
      data: { user },
    } = await db.auth.getUser(token);
    if (!user?.email) return invalid();
    // Read session_id only after Supabase has authenticated this token.
    const actor = {
      actor: user.id,
      session: JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).session_id,
    };
    const me = await call('me', actor);
    if (me.invalid) return invalid();
    if (op === 'me') return res.json(me);
    if (op !== 'password' && !['owner','admin'].includes(me.access))
      return fail('Administrator permission required.', 403);
    if (op === 'list') {
      const listing = await call('list', actor);
      return listing.invalid ? invalid() : res.json(listing);
    }
    if (!body.confirm || typeof body.confirm !== 'string' || (await limited('confirm:' + user.id, 15)))
      return fail('Confirm your password or try again later.');
    const check = await signIn(user.email, body.confirm);
    if (check.data.user?.id !== user.id) return fail('Check your current password.');
    await db.auth.admin.signOut(check.data.session!.access_token, 'local');
    if (op === 'password') {
      const { error } = await db.auth.admin.updateUserById(user.id, { password });
      if (error) return fail('Choose a different password.');
      await call('password', actor);
      await db.auth.admin.signOut(token, 'global');
      return res.json({ ok: true });
    }
    const code = op === 'approve' ? String(randomInt(1000000)).padStart(6, '0') : undefined;
    const result = await call(op, {
      ...actor,
      id: clean(body.id),
      requestId: clean(body.requestId),
      digest: code ? opaque(name + ':' + code) : null,
    });
    if (result.invalid) return invalid();
    return res.json({ ok: true, code });
  } catch {
    return fail('This action is unavailable. Refresh and check your permissions.', 403);
  }
}
