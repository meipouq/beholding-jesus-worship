import { AccountRole, TeamMember } from '../types';
import { deriveInstrumentForRole, deriveVocalRangeForRole } from '../utils/teamRoles';

export interface AuthAccount {
  id: string;
  username: string;
  name: string;
  email: string;
  role: AccountRole;
  role_title: string;
  avatar: string;
  bio?: string;
  vocal_range?: TeamMember['vocal_range'];
  instrument?: string;
  failed_attempts?: number;
  lockout_until?: string | null;
  created_at?: string;
  updated_at?: string;
}

const STORAGE_SESSION_KEY = 'bjc_worship_team_only_session_v3';
const LEGACY_SESSION_KEY = 'bjc_worship_auth_session_v2';

export type CodeEntry = { challengeToken: string; otp: string };
export type AccountResult = {
  challengeToken?: string;
  remainingMs?: number;
  success: boolean;
  error?: string;
  status?: number;
  recoveryVerified?: boolean;
  available?: boolean;
  user?: TeamMember;
  members?: TeamMember[];
  accounts?: AuthAccount[];
  username?: string;
  role?: AccountRole;
  badges?: Record<string, AccountRole>;
};

export class AuthService {
  static async request(action: string, params: Record<string, unknown> = {}): Promise<AccountResult> {
    try {
      const response = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, action, actor: this.getSession()?.id }),
      });
      const result = await response.json();
      return { ...result, success: response.ok && result.success === true, status: response.status };
    } catch {
      return { success: false, error: 'Cannot reach the account service. Check your connection.' };
    }
  }

  // Offline display cache only. The server requires its own session cookie.
  static getSession(): TeamMember | null {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_SESSION_KEY) || 'null');
    } catch {
      return null;
    }
  }

  // Save session to localStorage
  static saveSession(member: TeamMember): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(member));
        localStorage.removeItem(LEGACY_SESSION_KEY);
      }
    } catch (e) {
      console.error('Failed to save auth session:', e);
    }
  }

  // Clear session
  static clearSession(remote = true): void {
    if (remote) void this.request('logout');
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.removeItem(STORAGE_SESSION_KEY);
        localStorage.removeItem(LEGACY_SESSION_KEY);
      }
    } catch (e) {
      console.error('Failed to clear auth session:', e);
    }
  }

  // Check if username is available for the Worship Team App
  static async checkUsernameAvailable(rawUsername: string): Promise<{ available: boolean; error?: string }> {
    const username = rawUsername.trim().toLowerCase();
    if (!username) {
      return { available: false, error: 'Username is required' };
    }
    if (username.length < 3 || username.length > 25) {
      return { available: false, error: 'Username must be 3-25 characters' };
    }
    if (!/^[a-z0-9_.]+$/.test(username)) {
      return {
        available: false,
        error: 'Username can only contain letters, numbers, underscores, and periods',
      };
    }

    const result = await this.request('available', { username });
    return {
      available: !!result.available,
      error: result.available ? undefined : result.error || 'Username already taken.',
    };
  }

  // Register a new Worship Team member (strictly isolated from BJC App)
  static async registerUser(data: {
    username: string;
    fullName: string;
    password: string;
    email?: string;
    roleTitle?: string;
    vocalRange?: TeamMember['vocal_range'];
    instrument?: string;
  }): Promise<{ success: boolean; user?: TeamMember; error?: string }> {
    const username = data.username.trim().toLowerCase();
    const fullName = data.fullName.trim();
    const rawEmail = (data.email || '').trim().toLowerCase();

    if (!fullName || fullName.length < 2) {
      return { success: false, error: 'Please enter your full name (at least 2 characters).' };
    }

    if (rawEmail && !this.isRealRecoveryEmail(rawEmail)) {
      return { success: false, error: 'Please enter a valid email address (Gmail, Yahoo, Outlook, etc.).' };
    }

    const check = await this.checkUsernameAvailable(username);
    if (!check.available) {
      return { success: false, error: check.error || 'Username is not available.' };
    }

    if (!data.password || data.password.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters long.' };
    }

    const role_title = data.roleTitle || 'Worship Team Vocalist';
    const profile = {
      name: fullName,
      role_title,
      avatar: fullName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase(),
      vocal_range: deriveVocalRangeForRole(role_title, data.vocalRange),
      instrument: deriveInstrumentForRole(role_title, data.instrument),
    };
    const result = await this.request('register', { username, password: data.password, profile });
    if (result.success && result.user) this.saveSession(result.user);
    return result;
  }

  static async loginUser(username: string, password: string, entry?: CodeEntry) {
    const result = await this.request('login', { username, password, ...entry });
    if (result.success && result.user) this.saveSession(result.user);
    return result;
  }

  static changeOwnPassword(
    username: string,
    currentPassword: string,
    newPassword: string,
    entry?: CodeEntry
  ) {
    return this.request('change', { username, currentPassword, newPassword, ...entry });
  }

  static async listAuthAccounts() {
    const result = await this.request('list');
    return { ...result, accounts: result.accounts || [], dedicatedTable: true };
  }

  static adminResetMemberPassword(params: {
    targetId?: string;
    targetUsername?: string;
    newPassword: string;
  }) {
    return this.request('reset_member', {
      target: params.targetId,
      username: params.targetUsername,
      newPassword: params.newPassword,
    });
  }

  static setMemberAdminRole(target: string, promote: boolean) {
    return this.request('role', { target, promote });
  }

  static async syncUserRoleFromCloud(user: TeamMember) {
    const result = await this.request('me');
    return {
      recoveryVerified: result.recoveryVerified,
      isValidWorshipMember: result.status !== 401,
      role: result.success && result.role ? result.role : ('ministry_member' as AccountRole),
      username: result.username || user.username,
      badgeRoles: new Map(Object.entries(result.badges || {})),
    };
  }

  static generateTempPassword(): string {
    return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
      b.toString(16).padStart(2, '0')
    ).join('');
  }

  // Check whether an email is a real recovery email (not an auto-generated placeholder)
  static isRealRecoveryEmail(email?: string | null): boolean {
    if (!email) return false;
    const clean = email.trim().toLowerCase();
    return (
      clean.length <= 254 &&
      /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(clean) &&
      !clean.endsWith('@beholdingjesus.org')
    );
  }

  static async recoveryLink(
    accountId: string,
    params: { email: string; currentPassword: string } | { challengeToken: string; otp: string }
  ): Promise<{ success: boolean; email?: string; challengeToken?: string; error?: string }> {
    try {
      const response = await fetch('/api/password-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'otp' in params ? 'confirm_link' : 'send_link_code',
          accountId,
          ...params,
        }),
      });
      const result = await response.json();
      if (response.ok && result.success) return result;
      return { success: false, error: result.error || 'Unable to verify this address.' };
    } catch {
      return { success: false, error: 'Email verification is unavailable. Please try again later.' };
    }
  }

  // Request a 6-Digit Gmail Recovery Code via Vercel Serverless API
  static async requestGmailResetCode(identifier: string): Promise<{
    success: boolean;
    challengeToken?: string;
    username?: string;
    maskedEmail?: string;
    error?: string;
  }> {
    const clean = identifier.trim();
    if (!clean) {
      return { success: false, error: 'Please enter your @username or linked email address.' };
    }

    try {
      const resp = await fetch('/api/password-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_code', identifier: clean }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          success: false,
          error:
            'Email recovery API is only active on Vercel (or `vercel dev`). Please test on your deployed app or ask a Worship Team Admin to reset your password.',
        };
      }

      const data = await resp.json();
      if (!resp.ok || !data.success) {
        return {
          success: false,
          error: data.error || 'Could not send verification code.',
        };
      }

      return {
        success: true,
        challengeToken: data.challengeToken,
        username: data.username,
        maskedEmail: data.maskedEmail,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Network error while sending verification code to your email.',
      };
    }
  }

  // Verify 6-Digit Gmail Code Only (returns short-lived resetToken to unlock Step 3)
  static async verifyGmailOtpOnly(params: {
    challengeToken: string;
    otp: string;
  }): Promise<{ success: boolean; resetToken?: string; username?: string; error?: string }> {
    if (!params.otp || !/^\d{6}$/.test(params.otp.trim())) {
      return { success: false, error: 'Please enter the 6-digit code from your email.' };
    }

    try {
      const resp = await fetch('/api/password-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_code',
          challengeToken: params.challengeToken,
          otp: params.otp.trim(),
        }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          success: false,
          error: 'Verification API did not respond with JSON. Please check your connection.',
        };
      }

      const data = await resp.json();
      if (!resp.ok || !data.success || !data.resetToken) {
        return {
          success: false,
          error: data.error || 'Invalid or expired 6-digit code.',
        };
      }

      return {
        success: true,
        resetToken: data.resetToken,
        username: data.username,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Network error while verifying code.',
      };
    }
  }

  // Save New Password using verified resetToken
  static async verifyGmailResetCode(params: {
    resetToken: string;
    newPassword: string;
  }): Promise<{ success: boolean; username?: string; error?: string }> {
    if (!params.resetToken) {
      return { success: false, error: 'Please verify your 6-digit code first.' };
    }
    if (!params.newPassword || params.newPassword.length < 6) {
      return { success: false, error: 'New password must be at least 6 characters long.' };
    }

    try {
      const resp = await fetch('/api/password-recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_and_reset',
          resetToken: params.resetToken,
          newPassword: params.newPassword,
        }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          success: false,
          error: 'Verification API did not respond with JSON. Please check your connection.',
        };
      }

      const data = await resp.json();
      if (!resp.ok || !data.success) {
        return {
          success: false,
          error: data.error || 'Verification session expired or invalid. Please request a new code.',
        };
      }

      return {
        success: true,
        username: data.username,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Network error while saving your new password.',
      };
    }
  }

  // Backward-compatible alias
  static async resetPassword(
    rawUsername: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> {
    return this.adminResetMemberPassword({ targetUsername: rawUsername, newPassword });
  }
}
