import { createClient } from '@supabase/supabase-js';
import nodemailer from 'nodemailer';
import { createHmac, randomInt, createHash, randomBytes, randomUUID } from 'node:crypto';
import { matches, newCredentials } from '../server/passwords.mjs';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const cookie = '__Host-worship';
const errors: Record<string, [number, string]> = {
  signed_in: [403, 'Sign out before creating an account.'],
  unverified: [
    403,
    'This account needs a verified recovery email. Sign in to it and open Profile → Recovery email.',
  ],
  wait: [429, 'Wait 30 seconds before requesting another code.'],
  code: [400, 'Incorrect or expired code. After five attempts, request a new code.'],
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
        'photo',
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
    if (op === 'photo') {
      if (
        typeof body.avatar !== 'string' ||
        body.avatar.length > 50000 ||
        !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(body.avatar)
      )
        return fail(400, 'Choose a valid profile photo.');
      p.avatar = body.avatar;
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
      if (op === 'save') {
        const { availability_start: start, availability_end: end, availability_note: note } = profile;
        const valid = (v: unknown) =>
          typeof v === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(v) &&
          Number.isFinite(Date.parse(v)) &&
          new Date(v).toISOString().slice(0, 10) === v;
        if (
          ![
            'Available',
            'Rehearsal Only',
            'Travel',
            'Traveling',
            'Limited Availability',
            'On Break',
            'Unavailable',
          ].includes(profile.availability) ||
          ((start != null || end != null) && (!valid(start) || !valid(end) || start > end)) ||
          (note != null && (typeof note !== 'string' || note.length > 240))
        )
          return fail(400, 'Check your availability dates and notes.');
      }
      p.profile = profile;
    }
    if (['role', 'save', 'delete', 'reset_member'].includes(op)) {
      if (typeof body.target !== 'string' || !body.target) return fail(400, 'Select a member.');
      p.target = body.target;
      if (op === 'role') {
        if (typeof body.promote !== 'boolean') return fail(400, 'Choose an access level.');
        p.promote = body.promote;
      }
    }
    if (registering) p.target = 'usr-' + randomUUID();
    let code = '';
    const mailUser = process.env.GMAIL_USER?.trim();
    const mailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
    const mailSecret = process.env.OTP_SECRET?.trim() || mailPass;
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
      if (changing || token || actor || body.challengeToken) {
        const issue = body.challengeToken === undefined;
        if (
          !issue &&
          (!/^[0-9a-f]{64}$/.test(body.challengeToken) ||
            typeof body.otp !== 'string' ||
            !/^\d{6}$/.test(body.otp))
        )
          return fail(...errors.code);
        if (!mailSecret && (changing || actor || !issue)) return unavailable();
        if (mailSecret) {
          code = issue ? String(randomInt(100000, 1000000)) : body.otp;
          p.issue = issue;
          p.challenge = issue ? randomBytes(32).toString('hex') : body.challengeToken;
          p.proof = createHmac('sha256', mailSecret)
            .update(JSON.stringify([op, p.challenge, record.hash, changing ? body.newPassword : null, code]))
            .digest('hex');
        }
      }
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
    if (result.sendTo) {
      if (!mailUser || !mailPass || !code || !p.issue || !p.challenge) return unavailable();
      const mail = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: mailUser, pass: mailPass },
        connectionTimeout: 8000,
        socketTimeout: 12000,
      });
      const purpose = changing ? 'change your password' : 'switch to your account';
      await mail.sendMail({
        from: { name: 'Beholding Jesus Worship Team', address: mailUser },
        to: { name: '', address: result.sendTo },
        subject: 'Confirm your Worship Team request',
        text:
          'Your code to ' +
          purpose +
          ' is ' +
          code +
          '. It expires in 90 seconds. Never share it. If you did not request this, ignore this message.',
      });
      return res
        .status(202)
        .json({
          success: false,
          challengeToken: p.challenge,
          remainingMs: Math.max(0, Date.parse(result.expires) - Date.now()),
        });
    }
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
