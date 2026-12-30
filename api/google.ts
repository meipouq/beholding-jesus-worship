import { createClient } from '@supabase/supabase-js';
import { OAuth2Client } from 'google-auth-library';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { matches, newCredentials } from '../server/passwords.mjs';

const google = new OAuth2Client();
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const random = () => randomBytes(32).toString('hex');
const flags = '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=';
const messages: Record<string, string> = {
  existing: 'That email is already in use. Sign in with your username, then open Profile to connect Google.',
  linked: 'This account is already connected. Try signing in again.',
  expired: 'This Google sign-in expired. Refresh the page and try again.',
  session: 'Please sign in again.',
  signed_in: 'You’re already signed in. Refresh the page.',
  password: 'Check your current password. After five failed attempts, wait 15 minutes.',
  locked: 'Please wait 15 minutes and try again.',
  duplicate: 'That username or account is already in use.',
};

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (error: string, status = 400) => res.status(status).json({ error });
  if (
    req.method !== 'POST' ||
    req.headers['content-type']?.split(';')[0] !== 'application/json' ||
    (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
  )
    return fail('Invalid request.', 403);
  const body = req.body || {};
  const op = body.action;
  if (!['config', 'signin', 'register', 'preview', 'link'].includes(op)) return fail('Invalid action.');
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const unavailable = () =>
    op === 'config'
      ? res.status(200).json({ enabled: false })
      : fail('Google sign-in is unavailable. Try again later.', 503);
  if (!clientId?.endsWith('.apps.googleusercontent.com') || !url || !key) return unavailable();
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const token = req.headers.cookie?.match(/(?:^|;\s*)__Host-worship=([a-f0-9]{64})(?:;|$)/)?.[1];
    const session = token ? digest(token) : '';
    const actor = typeof body.actor === 'string' ? body.actor : '';
    const call = async (params: Record<string, unknown>, rpc = 'worship_google') => {
      const { data, error } = await db.rpc(rpc, { p: { ...params, session, actor } });
      if (error || !data) throw new Error('Unavailable');
      return data;
    };
    const linking = op === 'config' ? !!actor : ['preview', 'link'].includes(op);
    const nonceFor = (secret: string) => digest(secret + ':' + (linking ? 'link:' + session : 'signin'));
    if (op === 'config') {
      const status = await call({ op: actor ? 'status' : 'ready' });
      if (status.error || (!actor && !status.ready)) return unavailable();
      const secret = random();
      res.setHeader('Set-Cookie', '__Host-worship-google=' + secret + flags + 900);
      return res
        .status(200)
        .json({
          enabled: true,
          clientId,
          nonce: nonceFor(secret),
          email: status.email,
          hasPassword: status.hasPassword,
        });
    }
    const secret = req.headers.cookie?.match(/(?:^|;\s*)__Host-worship-google=([a-f0-9]{64})(?:;|$)/)?.[1];
    if (!secret || typeof body.credential !== 'string' || body.credential.length > 8192)
      return fail(messages.expired);
    const ticket = await google
      .verifyIdToken({ idToken: body.credential, audience: clientId })
      .catch(() => null);
    const claims = ticket?.getPayload();
    const nonce = nonceFor(secret);
    if (
      !claims ||
      !claims.sub ||
      !('nonce' in claims) ||
      claims.nonce !== nonce ||
      !(claims.iat > Date.now() / 1000 - 900) ||
      claims.exp <= Date.now() / 1000
    )
      return fail(messages.expired, 401);
    const email = claims.email?.trim().toLowerCase();
    if (
      claims.email_verified !== true ||
      !email ||
      !(/^[^\s@]+@gmail\.com$/.test(email) || (claims.hd && email.endsWith('@' + claims.hd.toLowerCase()))) ||
      email.endsWith('@beholdingjesus.org')
    )
      return fail('Use a verified Gmail or Google Workspace account, or continue with a username.');
    const picture = /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//i.test(claims.picture || '')
      ? claims.picture
      : '';
    const p: Record<string, unknown> = { op, subject: claims.sub, email, nonce };
    const next = random();
    if (!linking) p.next = digest(next);
    if (op === 'link') {
      const me = await call({ op: 'me' }, 'worship_accounts');
      if (!me.username) return fail(messages.session, 401);
      const username = me.username.toLowerCase();
      const record = await call({ op: 'credentials', username }, 'worship_accounts');
      if (!record.hash || typeof body.currentPassword !== 'string' || body.currentPassword.length > 1024)
        return fail(messages.password);
      if (!(await matches(body.currentPassword, record))) {
        await call({ op: 'failed', username, expected: record.hash }, 'worship_accounts');
        return fail(messages.password);
      }
      p.expected = record.hash;
    }
    if (op === 'register') {
      const field = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 150) : '');
      const username = field(body.username).toLowerCase();
      const name = field(body.profile?.name);
      const role_title = field(body.profile?.role_title);
      if (!/^[a-z0-9_.]{3,25}$/.test(username) || name.length < 2 || !role_title)
        return fail('Check your name, username and ministry role.');
      Object.assign(p, await newCredentials(random()), {
        username,
        target: 'usr-' + randomUUID(),
        profile: {
          name,
          role_title,
          avatar: picture || name[0].toUpperCase(),
          instrument: field(body.profile.instrument),
          vocal_range: field(body.profile.vocal_range),
        },
      });
    }
    const result = await call(p);
    if (result.error) return fail(messages[result.error] || 'Check your account details and try again.');
    if (result.pending)
      return res.status(200).json({ identity: { email, name: claims.name?.slice(0, 150) || '', picture } });
    if (result.user) res.setHeader('Set-Cookie', '__Host-worship=' + next + flags + 2592000);
    return res.status(200).json(result);
  } catch {
    return unavailable();
  }
}
