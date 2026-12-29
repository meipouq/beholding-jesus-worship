import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SALT_SECRET = 'bjc_salt_key_2026';
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_OTP_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

function getSupabaseUrl(): string {
  let url = (
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    'https://qemwqoamnvswfffzxqkv.supabase.co'
  ).trim();

  if (url.includes('rhdonxpn') || url.includes('rpeevqhw')) {
    url = 'https://qemwqoamnvswfffzxqkv.supabase.co';
  }
  if (url.startsWith('ttps://')) {
    url = 'h' + url;
  } else if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }
  return url;
}

function getSupabaseKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    'sb_publishable_Tv9Zb_xjkXsGN3bvQ-Z9NA_5VAJvGUs'
  ).trim();
}

export function isRealRecoveryEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false;
  if (clean.endsWith('@beholdingjesus.org')) return false;
  return true;
}

export function maskEmailAddress(email: string): string {
  const clean = email.trim();
  const [local, domain] = clean.split('@');
  if (!local || !domain) return '***';
  if (local.length <= 2) {
    return `${local[0] || '*'}***@${domain}`;
  }
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

export function computeOtpHmac(params: {
  secret: string;
  accountId: string;
  otp: string;
  expiresAt: number;
  currentPasswordHash: string;
}): string {
  const payload = `${params.accountId}:${params.otp}:${params.expiresAt}:${params.currentPasswordHash}`;
  return crypto.createHmac('sha256', params.secret).update(payload, 'utf8').digest('hex');
}

export function computeVerifiedResetHmac(params: {
  secret: string;
  accountId: string;
  expiresAt: number;
  currentPasswordHash: string;
}): string {
  const payload = `verified:${params.accountId}:${params.expiresAt}:${params.currentPasswordHash}`;
  return crypto.createHmac('sha256', params.secret).update(payload, 'utf8').digest('hex');
}

function safeHexEqual(a: string, b: string): boolean {
  if (!/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b)) return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function hashWorshipPassword(password: string, salt: string): string {
  return crypto
    .createHash('sha256')
    .update(salt + password + SALT_SECRET, 'utf8')
    .digest('hex');
}

async function resolveWorshipAuthTable(
  supabase: SupabaseClient
): Promise<{ table: 'worship_team_auth' | 'church_members_auth'; dedicated: boolean; teamIds: Set<string> }> {
  const { data: teamRows } = await supabase.from('team_members').select('id');
  const teamIds = new Set<string>((teamRows || []).map((r: any) => String(r.id)));

  const { error } = await supabase.from('worship_team_auth').select('id').limit(1);
  if (!error) {
    return { table: 'worship_team_auth', dedicated: true, teamIds };
  }
  return { table: 'church_members_auth', dedicated: false, teamIds };
}

async function findWorshipAccountByIdentifier(
  supabase: SupabaseClient,
  rawIdentifier: string
): Promise<{
  table: 'worship_team_auth' | 'church_members_auth';
  account: any | null;
  recoveryEmail: string | null;
}> {
  const clean = rawIdentifier.trim().toLowerCase().replace(/^@/, '');
  const backend = await resolveWorshipAuthTable(supabase);

  let account: any = null;

  if (clean.includes('@')) {
    // Lookup by email in auth table first
    const { data } = await supabase
      .from(backend.table)
      .select('*')
      .ilike('email', clean)
      .limit(5);
    const valid = (data || []).find((r: any) => backend.dedicated || backend.teamIds.has(r.id));
    if (valid) account = valid;

    // Fallback: check team_members.email in case profile email was updated there
    if (!account) {
      const { data: tmRows } = await supabase
        .from('team_members')
        .select('id, email')
        .ilike('email', clean)
        .limit(1);
      if (tmRows && tmRows.length > 0) {
        const { data: byId } = await supabase
          .from(backend.table)
          .select('*')
          .eq('id', tmRows[0].id)
          .limit(1);
        if (byId && byId.length > 0) account = byId[0];
      }
    }
  } else {
    // Lookup by username
    const { data } = await supabase
      .from(backend.table)
      .select('*')
      .ilike('username', clean)
      .limit(1);
    if (data && data.length > 0 && (backend.dedicated || backend.teamIds.has(data[0].id))) {
      account = data[0];
    }
  }

  if (!account) {
    return { table: backend.table, account: null, recoveryEmail: null };
  }

  let recoveryEmail: string | null = isRealRecoveryEmail(account.email) ? account.email.trim() : null;

  if (!recoveryEmail) {
    const { data: tm } = await supabase
      .from('team_members')
      .select('email')
      .eq('id', account.id)
      .limit(1);
    if (tm && tm.length > 0 && isRealRecoveryEmail(tm[0].email)) {
      recoveryEmail = tm[0].email.trim();
    }
  }

  return { table: backend.table, account, recoveryEmail };
}

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const gmailUser = (process.env.GMAIL_USER || '').trim();
  const gmailAppPassword = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  const otpSecret = (process.env.OTP_SECRET || `${gmailUser}:${gmailAppPassword}:bjc_worship_otp`).trim();

  if (!gmailUser || !gmailAppPassword) {
    return res.status(501).json({
      error:
        'Email recovery is not configured on the server yet. Add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel Environment Variables, or ask a Worship Team Admin to reset your password.'
    });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ error: 'Invalid JSON request body.' });
      }
    }

    const action = body?.action;
    const supabase = createClient(getSupabaseUrl(), getSupabaseKey(), {
      auth: { persistSession: false }
    });

    // =========================================================================
    // ACTION 1: SEND 6-DIGIT VERIFICATION CODE TO GMAIL
    // =========================================================================
    if (action === 'send_code') {
      const identifier = String(body?.identifier || '').trim();
      if (!identifier) {
        return res.status(400).json({ error: 'Please enter your @username or linked email address.' });
      }

      const { account, recoveryEmail } = await findWorshipAccountByIdentifier(supabase, identifier);

      if (!account) {
        return res.status(404).json({
          error: `No Worship Team account found matching "${identifier}".`
        });
      }

      if (account.lockout_until && new Date(account.lockout_until).getTime() > Date.now()) {
        const minsLeft = Math.ceil((new Date(account.lockout_until).getTime() - Date.now()) / 60000);
        return res.status(429).json({
          error: `Too many incorrect attempts. Please wait ${minsLeft} minute(s) before requesting a new code.`
        });
      }

      if (!recoveryEmail) {
        return res.status(400).json({
          error: `No personal email (Gmail, Yahoo, etc.) is linked to @${account.username} yet. Please ask a Worship Team Admin to reset your password, then link your email in Profile → Recovery email.`
        });
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const expiresAt = Date.now() + OTP_TTL_MS;
      const signature = computeOtpHmac({
        secret: otpSecret,
        accountId: account.id,
        otp,
        expiresAt,
        currentPasswordHash: account.password_hash || ''
      });

      const challengeToken = `${account.id}.${expiresAt}.${signature}`;

      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: gmailUser,
          pass: gmailAppPassword
        }
      });

      await transporter.sendMail({
        from: `"Beholding Jesus Worship Team" <${gmailUser}>`,
        to: recoveryEmail,
        subject: `${otp} is your Worship App password recovery code`,
        text: `Hi ${account.name} (@${account.username}),\n\nYour Beholding Jesus Worship App verification code is: ${otp}\n\nThis code expires in 10 minutes. If you did not request a password reset, you can safely ignore this email.\n\nFor His Glory,\nBeholding Jesus Worship Ministry`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; background-color: #181510; color: #FFF5E6; border-radius: 24px; border: 1px solid #393027; padding: 32px 28px;">
            <div style="text-align: center; margin-bottom: 20px;">
              <p style="margin: 0; font-size: 11px; letter-spacing: 2.5px; text-transform: uppercase; color: #E5AF45; font-weight: 800;">
                Beholding Jesus Worship Team
              </p>
              <h1 style="margin: 8px 0 0; font-size: 22px; color: #FFF5E6; font-weight: 700;">
                Password Recovery Code
              </h1>
            </div>

            <p style="font-size: 14px; color: #B8ADA0; line-height: 1.6; margin: 0 0 18px;">
              Hi <strong style="color: #FFF5E6;">${account.name}</strong> (<span style="color: #E5AF45;">@${account.username}</span>), enter this 6-digit verification code in the Worship App to set your new password:
            </p>

            <div style="background-color: #100E0B; border: 1px solid #E5AF45; border-radius: 16px; padding: 18px; text-align: center; margin: 20px 0;">
              <span style="font-family: monospace; font-size: 32px; font-weight: 900; letter-spacing: 8px; color: #FFC85C;">
                ${otp}
              </span>
            </div>

            <p style="font-size: 12px; color: #B8ADA0; line-height: 1.5; margin: 16px 0 0; text-align: center;">
              This code is valid for <strong style="color: #FFF5E6;">10 minutes</strong>. If you didn't request this, you can safely ignore this email.
            </p>
          </div>
        `
      });

      return res.status(200).json({
        success: true,
        challengeToken,
        username: account.username,
        maskedEmail: maskEmailAddress(recoveryEmail)
      });
    }

    // =========================================================================
    // ACTION 2: VERIFY 6-DIGIT CODE ONLY (unlocks Step 3: Create New Password)
    // =========================================================================
    if (action === 'verify_code') {
      const challengeToken = String(body?.challengeToken || '').trim();
      const otp = String(body?.otp || '').trim().replace(/\s+/g, '');

      if (!challengeToken || !otp) {
        return res.status(400).json({ error: 'Verification code is required.' });
      }
      if (!/^\d{6}$/.test(otp)) {
        return res.status(400).json({ error: 'Please enter a valid 6-digit code.' });
      }

      const parts = challengeToken.split('.');
      if (parts.length !== 3) {
        return res.status(400).json({ error: 'Invalid verification session. Please request a new code.' });
      }

      const [accountId, expiresRaw, providedSig] = parts;
      const expiresAt = Number(expiresRaw);

      if (!accountId || !Number.isFinite(expiresAt) || Date.now() > expiresAt) {
        return res.status(400).json({
          error: 'This 6-digit code has expired (10-minute limit). Please request a new code.'
        });
      }

      const backend = await resolveWorshipAuthTable(supabase);
      if (!backend.dedicated && !backend.teamIds.has(accountId)) {
        return res.status(403).json({ error: 'Invalid Worship Team account.' });
      }

      const { data: rows, error: fetchErr } = await supabase
        .from(backend.table)
        .select('*')
        .eq('id', accountId)
        .limit(1);

      if (fetchErr || !rows || rows.length === 0) {
        return res.status(404).json({ error: 'Worship Team account not found.' });
      }

      const account = rows[0];

      if (account.lockout_until && new Date(account.lockout_until).getTime() > Date.now()) {
        const minsLeft = Math.ceil((new Date(account.lockout_until).getTime() - Date.now()) / 60000);
        return res.status(429).json({
          error: `Account verification temporarily locked. Try again in ${minsLeft} minute(s).`
        });
      }

      const expectedSig = computeOtpHmac({
        secret: otpSecret,
        accountId: account.id,
        otp,
        expiresAt,
        currentPasswordHash: account.password_hash || ''
      });

      if (!safeHexEqual(providedSig, expectedSig)) {
        const nextAttempts = (account.failed_attempts || 0) + 1;
        const lockoutUntil =
          nextAttempts >= MAX_OTP_ATTEMPTS
            ? new Date(Date.now() + LOCKOUT_MS).toISOString()
            : null;

        await supabase
          .from(backend.table)
          .update({
            failed_attempts: nextAttempts,
            lockout_until: lockoutUntil,
            updated_at: new Date().toISOString()
          })
          .eq('id', account.id);

        const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
        return res.status(400).json({
          error:
            remaining > 0
              ? `Incorrect 6-digit code. ${remaining} attempt(s) remaining.`
              : 'Too many wrong attempts. Verification locked for 15 minutes.'
        });
      }

      // Reset failed attempts once code is confirmed valid
      if (account.failed_attempts || account.lockout_until) {
        await supabase
          .from(backend.table)
          .update({
            failed_attempts: 0,
            lockout_until: null,
            updated_at: new Date().toISOString()
          })
          .eq('id', account.id);
      }

      const resetExpiresAt = Date.now() + OTP_TTL_MS;
      const resetSig = computeVerifiedResetHmac({
        secret: otpSecret,
        accountId: account.id,
        expiresAt: resetExpiresAt,
        currentPasswordHash: account.password_hash || ''
      });

      return res.status(200).json({
        success: true,
        resetToken: `${account.id}.${resetExpiresAt}.${resetSig}`,
        username: account.username
      });
    }

    // =========================================================================
    // ACTION 3: UPDATE PASSWORD (using verified resetToken, or legacy OTP)
    // =========================================================================
    if (action === 'verify_and_reset') {
      const resetToken = String(body?.resetToken || '').trim();
      const challengeToken = String(body?.challengeToken || '').trim();
      const otp = String(body?.otp || '').trim().replace(/\s+/g, '');
      const newPassword = String(body?.newPassword || '');

      if (!newPassword || newPassword.length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
      }

      const usingVerifiedToken = Boolean(resetToken);
      const tokenToParse = usingVerifiedToken ? resetToken : challengeToken;

      if (!tokenToParse) {
        return res.status(400).json({ error: 'Please verify your 6-digit code first.' });
      }
      if (!usingVerifiedToken && !/^\d{6}$/.test(otp)) {
        return res.status(400).json({ error: 'Please enter a valid 6-digit code.' });
      }

      const parts = tokenToParse.split('.');
      if (parts.length !== 3) {
        return res.status(400).json({ error: 'Invalid verification session. Please request a new code.' });
      }

      const [accountId, expiresRaw, providedSig] = parts;
      const expiresAt = Number(expiresRaw);

      if (!accountId || !Number.isFinite(expiresAt) || Date.now() > expiresAt) {
        return res.status(400).json({
          error: usingVerifiedToken
            ? 'Your verification session has expired (10-minute limit). Please request a new code.'
            : 'This 6-digit code has expired (10-minute limit). Please request a new code.'
        });
      }

      const backend = await resolveWorshipAuthTable(supabase);
      if (!backend.dedicated && !backend.teamIds.has(accountId)) {
        return res.status(403).json({ error: 'Invalid Worship Team account.' });
      }

      const { data: rows, error: fetchErr } = await supabase
        .from(backend.table)
        .select('*')
        .eq('id', accountId)
        .limit(1);

      if (fetchErr || !rows || rows.length === 0) {
        return res.status(404).json({ error: 'Worship Team account not found.' });
      }

      const account = rows[0];

      if (account.lockout_until && new Date(account.lockout_until).getTime() > Date.now()) {
        const minsLeft = Math.ceil((new Date(account.lockout_until).getTime() - Date.now()) / 60000);
        return res.status(429).json({
          error: `Account verification temporarily locked. Try again in ${minsLeft} minute(s).`
        });
      }

      const expectedSig = usingVerifiedToken
        ? computeVerifiedResetHmac({
            secret: otpSecret,
            accountId: account.id,
            expiresAt,
            currentPasswordHash: account.password_hash || ''
          })
        : computeOtpHmac({
            secret: otpSecret,
            accountId: account.id,
            otp,
            expiresAt,
            currentPasswordHash: account.password_hash || ''
          });

      if (!safeHexEqual(providedSig, expectedSig)) {
        if (usingVerifiedToken) {
          return res.status(400).json({
            error: 'Verification token is invalid or already used. Please request a new code.'
          });
        }

        const nextAttempts = (account.failed_attempts || 0) + 1;
        const lockoutUntil =
          nextAttempts >= MAX_OTP_ATTEMPTS
            ? new Date(Date.now() + LOCKOUT_MS).toISOString()
            : null;

        await supabase
          .from(backend.table)
          .update({
            failed_attempts: nextAttempts,
            lockout_until: lockoutUntil,
            updated_at: new Date().toISOString()
          })
          .eq('id', account.id);

        const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
        return res.status(400).json({
          error:
            remaining > 0
              ? `Incorrect 6-digit code. ${remaining} attempt(s) remaining.`
              : 'Too many wrong attempts. Verification locked for 15 minutes.'
        });
      }

      const newSalt = crypto.randomBytes(16).toString('hex');
      const newPasswordHash = hashWorshipPassword(newPassword, newSalt);

      const { error: updateErr } = await supabase
        .from(backend.table)
        .update({
          salt: newSalt,
          password_hash: newPasswordHash,
          failed_attempts: 0,
          lockout_until: null,
          updated_at: new Date().toISOString()
        })
        .eq('id', account.id);

      if (updateErr) {
        return res.status(500).json({ error: updateErr.message || 'Failed to save new password.' });
      }

      return res.status(200).json({
        success: true,
        username: account.username
      });
    }

    return res.status(400).json({ error: 'Unknown recovery action.' });
  } catch (err: any) {
    console.error('Password recovery API error:', err);
    return res.status(500).json({
      error: err?.message || 'Failed to process email verification request.'
    });
  }
}
