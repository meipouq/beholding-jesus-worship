import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { createClient } from '@supabase/supabase-js';

import { matches, newCredentials } from '../server/passwords.mjs';

const token = () => crypto.randomBytes(32).toString('hex');
const validToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

export function isRealRecoveryEmail(email?: string | null) {
  const value = email?.trim().toLowerCase() || '';
  return (
    value.length <= 254 &&
    /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(value) &&
    !value.endsWith('@beholdingjesus.org')
  );
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  if (
    req.headers?.['content-type']?.split(';')[0] !== 'application/json' ||
    (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
  )
    return res.status(403).json({ error: 'Use the Worship app to request a code.' });
  const tokenCookie = req.headers.cookie?.match(/(?:^|;\s*)__Host-worship=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session = tokenCookie ? crypto.createHash('sha256').update(tokenCookie).digest('hex') : '';
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, '');
  const unavailable = () =>
    res.status(503).json({ error: 'Email verification is unavailable. Try again later.' });
  if (!url || !key || !user || !pass) return unavailable();
  const secret = process.env.OTP_SECRET?.trim() || pass;
  const proof = (...values: string[]) =>
    crypto.createHmac('sha256', secret).update(JSON.stringify(values)).digest('hex');
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  async function run(p: Record<string, string>) {
    const { data, error } = await client.rpc('worship_recovery', { p: { ...p, session } });
    if (error || !data) throw new Error('Recovery service unavailable');
    return data;
  }
  const mail = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
    connectionTimeout: 8000,
    socketTimeout: 12000,
  });
  function send(to: string, subject: string, text: string) {
    if (!isRealRecoveryEmail(to)) throw new Error('Invalid recipient');
    return mail.sendMail({
      from: { name: 'Beholding Jesus Worship Team', address: user! },
      to: { address: to, name: '' },
      subject,
      text,
    });
  }
  function reject(reason: string, fallback = 'Incorrect or expired code. Try again or request a new code.') {
    if (reason === 'session') return res.status(401).json({ error: 'Sign in again to verify your email.' });
    if (reason === 'locked')
      return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
    if (reason === 'wait')
      return res.status(429).json({ error: 'Please wait 60 seconds before requesting another code.' });
    if (reason === 'unavailable')
      return res.status(409).json({ error: 'This address cannot be linked. Try another email.' });
    return res.status(400).json({ error: fallback });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const action = body?.action;
    const id = String(body?.accountId || '');
    if (action === 'send_link_code' || action === 'send_code') {
      const linking = action === 'send_link_code';
      const challengeToken = token();
      const otp = String(crypto.randomInt(100000, 1000000));
      const challenge = {
        challenge: challengeToken,
        proof: proof(linking ? 'link' : 'reset', challengeToken, otp),
      };
      let result;
      if (linking) {
        const email = String(body.email || '')
          .trim()
          .toLowerCase();
        if (!isRealRecoveryEmail(email)) return reject('invalid', 'Enter a valid personal email address.');
        if (!id || typeof body.currentPassword !== 'string' || !body.currentPassword)
          return reject('invalid', 'Enter your current password.');
        const credentials = await run({ op: 'credentials', id });
        if (credentials.error) return reject(credentials.error, 'Check your account and password.');
        const hash = credentials.hash;
        if (!(await matches(body.currentPassword, credentials))) {
          const failure = await run({ op: 'bad_password', id });
          return reject(failure.error, 'Check your current password.');
        }
        result = await run({ op: 'link', id, email, hash, ...challenge });
        if (result.error) return reject(result.error);
      } else {
        const identifier = String(body.identifier || '')
          .trim()
          .toLowerCase()
          .replace(/^@/, '');
        if (!identifier) return reject('invalid', 'Enter your username or recovery email.');
        result = await run({ op: 'reset', identifier, ...challenge });
      }
      // Never expose the stored destination or membership to unauthenticated reset requests.
      if (!result.error) {
        const purpose = linking ? 'verify this recovery email' : 'reset your Worship Team password';
        await send(
          result.email,
          linking ? 'Verify your recovery email' : 'Worship Team password recovery',
          'Your code to ' +
            purpose +
            ' is ' +
            otp +
            '.\n\nIt expires in 10 minutes. Do not share this code. If you did not request it, ignore this message.'
        );
      }
      return res.status(200).json({ success: true, challengeToken });
    }
    if (action === 'confirm_link' || action === 'verify_code') {
      const linking = action === 'confirm_link';
      const { challengeToken, otp } = body;
      if (!validToken(challengeToken) || typeof otp !== 'string' || !/^\d{6}$/.test(otp))
        return reject('invalid');
      const resetToken = token();
      const result = await run({
        op: linking ? 'confirm' : 'verify',
        account: id,
        challenge: challengeToken,
        proof: proof(linking ? 'link' : 'reset', challengeToken, otp),
        ticket: proof('ticket', resetToken),
      });
      if (result.error) return reject(result.error);
      if (linking) {
        if (result.previous && result.previous !== result.email && isRealRecoveryEmail(result.previous)) {
          try {
            await send(
              result.previous,
              'Your recovery email changed',
              'Your Worship Team recovery address was changed. If this was not you, contact your team administrator immediately.'
            );
          } catch {
            console.warn('Recovery address change notice could not be sent.');
          }
        }
        return res.status(200).json({ success: true, email: result.email });
      }
      return res.status(200).json({ success: true, resetToken, username: result.username });
    }
    if (action === 'verify_and_reset') {
      if (!validToken(body.resetToken)) return reject('invalid', 'Verify your email code first.');
      if (typeof body.newPassword !== 'string' || body.newPassword.length < 6)
        return reject('invalid', 'Use at least 6 characters.');
      const credentials = await newCredentials(body.newPassword);
      const result = await run({
        op: 'finish',
        ticket: proof('ticket', body.resetToken),
        ...credentials,
      });
      if (result.error) return reject(result.error, 'This verification expired. Request a new code.');
      return res.status(200).json({ success: true, username: result.username });
    }
    return reject('invalid', 'Unknown request.');
  } catch {
    return unavailable();
  }
}
