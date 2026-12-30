import { createClient } from '@supabase/supabase-js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { matches, newCredentials } from '../server/passwords.mjs';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const cookie = '__Host-worship';
const errors: Record<string, [number, string]> = {
  session: [401, 'Please sign in again.'],
  forbidden: [403, 'You do not have permission to make this change.'],
  invalid: [400, 'Check your username and password. After five failed attempts, wait 15 minutes.'],
  duplicate: [409, 'That username or profile already exists.'],
  referenced: [409, 'This member still has related records and cannot be removed.'],
};
export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (status: number, error: string) => res.status(status).json({ success: false, error });
  if (req.method !== 'POST' || req.headers?.['content-type']?.split(';')[0] !== 'application/json')
    return fail(415, 'Use a JSON POST request.');
  if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
    return fail(...errors.forbidden);
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const unavailable = () => fail(503, 'Account service unavailable. Please try again later.');
  if (!url || !key) return unavailable();
  try {
    const body = req.body || {};
    const op = body.action;
    const token = req.headers.cookie?.match(/(?:^|;\s*)__Host-worship=([a-f0-9]{64})(?:;|$)/)?.[1];
    const session = token ? digest(token) : '';
    const actor = typeof body.actor === 'string' ? body.actor : '';
    const login = op === 'login',
      registering = op === 'register',
      changing = op === 'change';
    const username = String(body.username || '')
      .trim()
      .toLowerCase()
      .replace(/^@/, '');
    if (
      ![
        'available',
        'login',
        'register',
        'logout',
        'me',
        'change',
        'list',
        'role',
        'reset_member',
        'directory',
        'save',
        'delete',
      ].includes(op)
    )
      return fail(400, 'Unknown request.');
    if (!login && !registering && op !== 'available' && op !== 'logout' && (!token || !actor))
      return fail(...errors.session);
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    async function call(params: Record<string, unknown>) {
      const { data, error } = await client.rpc('worship_accounts', { p: { ...params, session, actor } });
      if (error || !data) throw new Error('Account request failed');
      return data;
    }
    const p: Record<string, unknown> = { op };
    if (registering || op === 'available') {
      if (!/^[a-z0-9_.]{3,25}$/.test(username))
        return fail(400, 'Use 3–25 letters, numbers, underscores or periods.');
      p.username = username;
    }
    if (registering || op === 'save') {
      const profile = body.profile;
      if (
        typeof profile?.name !== 'string' ||
        profile.name.trim().length < 2 ||
        profile.name.length > 150 ||
        JSON.stringify(profile).length > 100000
      )
        return fail(400, 'Check your name and profile size.');
      p.profile = profile;
    }
    if (['role', 'save', 'delete', 'reset_member'].includes(op)) {
      if (typeof body.target !== 'string' || !body.target) return fail(400, 'Select a member.');
      p.target = body.target;
      if (op === 'role') {
        if (typeof body.promote !== 'boolean') return fail(400, 'Choose an access level.');
        p.promote = body.promote;
      }
      if (op === 'reset_member') p.username = username || 'member_' + randomBytes(5).toString('hex');
    }
    if (registering) p.target = 'usr-' + randomUUID();
    if (login || changing) {
      const password = login ? body.password : body.currentPassword;
      if (!username || typeof password !== 'string' || !password) return fail(...errors.invalid);
      const record = await call({ op: 'credentials', username });
      if (record.error) return fail(...errors.invalid);
      if (!(await matches(password, record))) {
        await call({ op: 'failed', username, expected: record.hash });
        return fail(...errors.invalid);
      }
      p.username = username;
      p.expected = record.hash;
      if (login && !record.hash.startsWith('scrypt-v1:')) Object.assign(p, await newCredentials(password));
    }
    if (changing || registering || op === 'reset_member') {
      const password = registering ? body.password : body.newPassword;
      if (typeof password !== 'string' || password.length < 6) return fail(400, 'Use at least 6 characters.');
      Object.assign(p, await newCredentials(password));
    }
    const next = login || registering || changing ? randomBytes(32).toString('hex') : '';
    if (next) p.next = digest(next);
    const result = await call(p);
    if (result.error) return fail(...(errors[result.error] || errors.invalid));
    if (next || op === 'logout')
      res.setHeader(
        'Set-Cookie',
        cookie + '=' + next + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + (next ? 2592000 : 0)
      );
    return res.status(200).json({ success: true, ...result });
  } catch {
    return unavailable();
  }
}
