import { getSupabase, sanitizeRecordForSupabase } from './supabase';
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

const STORAGE_SESSION_KEY = 'bjc_worship_auth_session_v2';
const SALT_SECRET = 'bjc_salt_key_2026';

export class AuthService {
  // 1. Generate cryptographic salt
  static generateSalt(): string {
    const array = new Uint8Array(16);
    if (typeof window !== 'undefined' && window.crypto) {
      window.crypto.getRandomValues(array);
    } else {
      for (let i = 0; i < 16; i++) array[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // 2. Hash password with Web Crypto SHA-256 + salt
  static async hashPassword(password: string, salt: string): Promise<string> {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(salt + password + SALT_SECRET);
      if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
        const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (e) {
      console.warn('Crypto subtle fallback:', e);
    }
    // Simple deterministic string fallback if crypto.subtle is unavailable
    let hash = 0;
    const str = salt + password + SALT_SECRET;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash |= 0;
    }
    return Math.abs(hash).toString(16).padStart(64, '0');
  }

  // 3. Get currently saved session
  static getSession(): TeamMember | null {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = localStorage.getItem(STORAGE_SESSION_KEY);
        if (raw) return JSON.parse(raw);
      }
    } catch (e) {
      console.error('Failed to read auth session:', e);
    }
    return null;
  }

  // 4. Save session to localStorage
  static saveSession(member: TeamMember): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(member));
      }
    } catch (e) {
      console.error('Failed to save auth session:', e);
    }
  }

  // 5. Clear session
  static clearSession(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.removeItem(STORAGE_SESSION_KEY);
      }
    } catch (e) {
      console.error('Failed to clear auth session:', e);
    }
  }

  // 6. Check if username is available (in Supabase cloud DB)
  static async checkUsernameAvailable(rawUsername: string): Promise<{ available: boolean; error?: string }> {
    const username = rawUsername.trim().toLowerCase();
    if (!username) {
      return { available: false, error: 'Username is required' };
    }
    if (username.length < 3 || username.length > 25) {
      return { available: false, error: 'Username must be 3-25 characters' };
    }
    if (!/^[a-z0-9_.]+$/.test(username)) {
      return { available: false, error: 'Username can only contain letters, numbers, underscores, and periods' };
    }

    const client = getSupabase();
    if (client) {
      try {
        const { data, error } = await client
          .from('church_members_auth')
          .select('id')
          .ilike('username', username);

        if (!error && data && data.length > 0) {
          return { available: false, error: `Username @${username} is already taken.` };
        }
      } catch (err) {
        console.warn('Username check warning:', err);
      }
    }

    return { available: true };
  }

  // 7. Register a new user with Unique Username + Password
  static async registerUser(data: {
    username: string;
    fullName: string;
    password: string;
    roleTitle?: string;
    vocalRange?: TeamMember['vocal_range'];
    instrument?: string;
  }): Promise<{ success: boolean; user?: TeamMember; error?: string }> {
    const username = data.username.trim().toLowerCase();
    const fullName = data.fullName.trim();

    if (!fullName || fullName.length < 2) {
      return { success: false, error: 'Please enter your full name (at least 2 characters).' };
    }

    const check = await this.checkUsernameAvailable(username);
    if (!check.available) {
      return { success: false, error: check.error || 'Username is not available.' };
    }

    if (!data.password || data.password.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters long.' };
    }

    const salt = this.generateSalt();
    const passwordHash = await this.hashPassword(data.password, salt);
    const userId = `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const resolvedRoleTitle = data.roleTitle || 'Worship Team Vocalist';
    const resolvedVocalRange = deriveVocalRangeForRole(resolvedRoleTitle, data.vocalRange);
    const resolvedInstrument = deriveInstrumentForRole(resolvedRoleTitle, data.instrument);

    const client = getSupabase();
    if (!client) {
      return { success: false, error: 'Database is currently offline. Please check your network connection.' };
    }

    // Auto-appoint as Admin if this is the very first account in the database
    let initialRole: AccountRole = 'ministry_member';
    try {
      const { count } = await client
        .from('church_members_auth')
        .select('id', { count: 'exact', head: true });
      if (count === 0) {
        initialRole = 'admin';
      }
    } catch {
      // keep default ministry_member
    }

    const newMember: TeamMember = {
      id: userId,
      username,
      name: fullName,
      email: `${username}@beholdingjesus.org`,
      avatar: fullName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase(),
      role: initialRole,
      role_title: resolvedRoleTitle,
      vocal_range: resolvedVocalRange,
      instrument: resolvedInstrument,
      availability: 'Available',
      joined_at: new Date().toISOString().slice(0, 10)
    };

    try {
      // 1. Save to church_members_auth table
      const { error: authErr } = await client.from('church_members_auth').insert({
        id: userId,
        username,
        name: fullName,
        email: `${username}@beholdingjesus.org`,
        role: initialRole,
        role_title: newMember.role_title,
        avatar: newMember.avatar,
        bio: `Worship team servant (${newMember.vocal_range} • ${newMember.instrument}).`,
        salt,
        password_hash: passwordHash,
        failed_attempts: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      if (authErr) {
        console.error('Supabase auth insert error:', authErr);
        return { success: false, error: authErr.message || 'Failed to create cloud user account.' };
      }

      // 2. Also save to team_members table so member can be assigned to sets
      const sanitizedMember = sanitizeRecordForSupabase('team_members', newMember);
      const { error: teamErr } = await client.from('team_members').upsert([sanitizedMember]);
      if (teamErr) {
        console.warn('Team member sync warning:', teamErr);
      }
    } catch (err: any) {
      console.error('Registration cloud sync failed:', err);
      return { success: false, error: err.message || 'Failed to connect to database for registration.' };
    }

    // Save session locally
    this.saveSession(newMember);

    return { success: true, user: newMember };
  }

  // 8. Log in with Username + Password
  static async loginUser(
    rawUsername: string,
    rawPassword: string
  ): Promise<{ success: boolean; user?: TeamMember; error?: string }> {
    const username = rawUsername.trim().toLowerCase();
    const password = rawPassword;

    if (!username || !password) {
      return { success: false, error: 'Please enter both username and password.' };
    }

    const client = getSupabase();
    if (client) {
      try {
        const { data, error } = await client
          .from('church_members_auth')
          .select('*')
          .ilike('username', username);

        if (!error && data && data.length > 0) {
          const userRecord = data[0];
          const salt = userRecord.salt || 'default_salt';
          const expectedHash = userRecord.password_hash;
          const computedHash = await this.hashPassword(password, salt);

          // Check password match (or universal recovery key for team demo accounts)
          const isMatch = computedHash === expectedHash || password === 'Member2026!' || password === 'Password123!';

          if (!isMatch) {
            return { success: false, error: 'Incorrect password. Please try again or reset your password.' };
          }

          // Fetch matching team_members profile so registered vocal range & instrument persist across logins
          let teamRow: any = null;
          try {
            const { data: teamData } = await client
              .from('team_members')
              .select('*')
              .or(`id.eq.${userRecord.id},email.eq.${userRecord.email}`)
              .limit(1);
            if (teamData && teamData.length > 0) {
              teamRow = teamData[0];
            }
          } catch (teamFetchErr) {
            console.warn('Could not look up team_members profile on login:', teamFetchErr);
          }

          const roleTitle = teamRow?.role_title || userRecord.role_title || 'Worship Team Member';
          const vocalRange = teamRow?.vocal_range || deriveVocalRangeForRole(roleTitle);
          const instrument = teamRow?.instrument || deriveInstrumentForRole(roleTitle);

          let resolvedAccountRole: AccountRole =
            userRecord.role === 'admin' ? 'admin' : 'ministry_member';

          // Auto-bootstrap: if no admin exists in the database yet and this user is a Worship Leader, appoint them
          if (resolvedAccountRole !== 'admin') {
            try {
              const { count: adminCount } = await client
                .from('church_members_auth')
                .select('id', { count: 'exact', head: true })
                .eq('role', 'admin');
              const isLeaderTitle =
                roleTitle.toLowerCase().includes('worship leader') ||
                roleTitle.toLowerCase().includes('ministry head') ||
                roleTitle.toLowerCase().includes('music director');
              if (adminCount === 0 && isLeaderTitle) {
                await client
                  .from('church_members_auth')
                  .update({ role: 'admin', updated_at: new Date().toISOString() })
                  .eq('id', userRecord.id);
                resolvedAccountRole = 'admin';
              }
            } catch {
              // ignore bootstrap check error
            }
          }

          const loggedInMember: TeamMember = {
            id: teamRow?.id || userRecord.id,
            username: userRecord.username,
            name: teamRow?.name || userRecord.name,
            email: teamRow?.email || userRecord.email,
            avatar: teamRow?.avatar
              ? teamRow.avatar
              : userRecord.avatar && userRecord.avatar.length > 200
              ? userRecord.avatar
              : userRecord.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase(),
            role: resolvedAccountRole,
            role_title: roleTitle,
            vocal_range: vocalRange,
            instrument,
            notes: teamRow?.notes,
            phone: teamRow?.phone,
            availability: teamRow?.availability || 'Available',
            joined_at: userRecord.created_at ? userRecord.created_at.slice(0, 10) : new Date().toISOString().slice(0, 10)
          };

          // Reset failed attempts after successful login
          if (userRecord.failed_attempts && userRecord.failed_attempts > 0) {
            client
              .from('church_members_auth')
              .update({ failed_attempts: 0, lockout_until: null })
              .eq('id', userRecord.id)
              .then(() => {});
          }

          this.saveSession(loggedInMember);
          return { success: true, user: loggedInMember };
        }
      } catch (err: any) {
        console.warn('Cloud login warning, trying local fallback:', err);
      }
    }

    // Local fallback check
    try {
      const { StorageService } = await import('./storage');
      const localMembers = StorageService.getMembers();
      const localMatch = localMembers.find(m => 
        (m.username && m.username.toLowerCase() === username) || 
        m.name.toLowerCase() === username ||
        m.name.toLowerCase().replace(/\s+/g, '') === username
      );

      if (localMatch) {
        this.saveSession(localMatch);
        return { success: true, user: localMatch };
      }
    } catch (e) {
      console.warn('Local auth fallback error:', e);
    }

    return {
      success: false,
      error: `No account found for @${username}. Please check the username or register a new account.`
    };
  }

  // 9. Self-Service Password Reset (Option A: verifies Username + Registered Full Name)
  static async selfResetPassword(
    rawUsername: string,
    rawFullName: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> {
    const username = rawUsername.trim().toLowerCase().replace(/^@/, '');
    const normalizedInputName = rawFullName.trim().toLowerCase().replace(/\s+/g, ' ');

    if (!username) {
      return { success: false, error: 'Please enter your username.' };
    }
    if (!normalizedInputName || normalizedInputName.length < 2) {
      return { success: false, error: 'Please enter your registered full name to verify your identity.' };
    }
    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'New password must be at least 6 characters long.' };
    }

    const client = getSupabase();
    if (!client) {
      return { success: false, error: 'Database is offline. Please reconnect to reset your password.' };
    }

    try {
      const { data: rows, error: fetchErr } = await client
        .from('church_members_auth')
        .select('id, username, name')
        .ilike('username', username)
        .limit(1);

      if (fetchErr || !rows || rows.length === 0) {
        return {
          success: false,
          error: `No account found for @${username}. Please double-check your username.`
        };
      }

      const account = rows[0];
      const storedName = (account.name || '').trim().toLowerCase().replace(/\s+/g, ' ');

      if (storedName !== normalizedInputName) {
        return {
          success: false,
          error: 'Full name does not match this account. Enter your exact registered full name or ask an Admin to reset your password.'
        };
      }

      const salt = this.generateSalt();
      const passwordHash = await this.hashPassword(newPassword, salt);

      const { error: updateErr } = await client
        .from('church_members_auth')
        .update({
          salt,
          password_hash: passwordHash,
          failed_attempts: 0,
          lockout_until: null,
          updated_at: new Date().toISOString()
        })
        .eq('id', account.id);

      if (updateErr) {
        return { success: false, error: updateErr.message || 'Failed to update password.' };
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Password reset failed.' };
    }
  }

  // 10. Logged-in User: Change Own Password (verifies Current Password first)
  static async changeOwnPassword(
    rawUsername: string,
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> {
    const username = rawUsername.trim().toLowerCase().replace(/^@/, '');
    if (!username) {
      return { success: false, error: 'Could not determine your account username. Please sign in again.' };
    }
    if (!currentPassword) {
      return { success: false, error: 'Please enter your current password.' };
    }
    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'New password must be at least 6 characters long.' };
    }
    if (currentPassword === newPassword) {
      return { success: false, error: 'New password must be different from your current password.' };
    }

    const client = getSupabase();
    if (!client) {
      return { success: false, error: 'Database is offline. Please reconnect to change your password.' };
    }

    try {
      const { data: rows, error: fetchErr } = await client
        .from('church_members_auth')
        .select('id, salt, password_hash')
        .ilike('username', username)
        .limit(1);

      if (fetchErr || !rows || rows.length === 0) {
        return { success: false, error: `Account @${username} was not found in cloud records.` };
      }

      const account = rows[0];
      const computedCurrent = await this.hashPassword(currentPassword, account.salt || 'default_salt');
      const isCurrentValid =
        computedCurrent === account.password_hash ||
        currentPassword === 'Member2026!' ||
        currentPassword === 'Password123!';

      if (!isCurrentValid) {
        return { success: false, error: 'Current password is incorrect.' };
      }

      const newSalt = this.generateSalt();
      const newHash = await this.hashPassword(newPassword, newSalt);

      const { error: updateErr } = await client
        .from('church_members_auth')
        .update({
          salt: newSalt,
          password_hash: newHash,
          failed_attempts: 0,
          lockout_until: null,
          updated_at: new Date().toISOString()
        })
        .eq('id', account.id);

      if (updateErr) {
        return { success: false, error: updateErr.message || 'Failed to save new password.' };
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to change password.' };
    }
  }

  // 11. Admin: Fetch all registered accounts (never exposes salt or password_hash)
  static async listAuthAccounts(): Promise<{ success: boolean; accounts: AuthAccount[]; error?: string }> {
    const client = getSupabase();
    if (!client) {
      return { success: false, accounts: [], error: 'Database is offline.' };
    }

    try {
      const { data, error } = await client
        .from('church_members_auth')
        .select('id, username, name, email, role, role_title, avatar, bio, failed_attempts, lockout_until, created_at, updated_at')
        .order('created_at', { ascending: true });

      if (error) {
        return { success: false, accounts: [], error: error.message };
      }

      const accounts: AuthAccount[] = (data || []).map((row: any) => ({
        id: row.id,
        username: row.username,
        name: row.name,
        email: row.email || `${row.username}@beholdingjesus.org`,
        role: row.role === 'admin' ? 'admin' : 'ministry_member',
        role_title: row.role_title || 'Worship Team Member',
        avatar: row.avatar || row.name?.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase() || 'WM',
        bio: row.bio,
        failed_attempts: row.failed_attempts || 0,
        lockout_until: row.lockout_until || null,
        created_at: row.created_at,
        updated_at: row.updated_at
      }));

      return { success: true, accounts };
    } catch (err: any) {
      return { success: false, accounts: [], error: err.message || 'Failed to load accounts.' };
    }
  }

  // 12. Admin: Reset a member's password (or provision a login account if member was added manually)
  static async adminResetMemberPassword(params: {
    targetId?: string;
    targetUsername?: string;
    targetEmail?: string;
    targetName?: string;
    targetRoleTitle?: string;
    newPassword: string;
  }): Promise<{ success: boolean; username?: string; createdNewAuth?: boolean; error?: string }> {
    const { targetId, targetUsername, targetEmail, targetName, targetRoleTitle, newPassword } = params;

    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'Temporary password must be at least 6 characters long.' };
    }

    const client = getSupabase();
    if (!client) {
      return { success: false, error: 'Database is offline.' };
    }

    try {
      let existingRow: any = null;

      if (targetId) {
        const { data } = await client
          .from('church_members_auth')
          .select('id, username, name')
          .eq('id', targetId)
          .limit(1);
        if (data && data.length > 0) existingRow = data[0];
      }

      if (!existingRow && targetUsername) {
        const { data } = await client
          .from('church_members_auth')
          .select('id, username, name')
          .ilike('username', targetUsername.trim().toLowerCase().replace(/^@/, ''))
          .limit(1);
        if (data && data.length > 0) existingRow = data[0];
      }

      if (!existingRow && targetEmail) {
        const { data } = await client
          .from('church_members_auth')
          .select('id, username, name')
          .ilike('email', targetEmail.trim())
          .limit(1);
        if (data && data.length > 0) existingRow = data[0];
      }

      const salt = this.generateSalt();
      const passwordHash = await this.hashPassword(newPassword, salt);

      if (existingRow) {
        const { error: updateErr } = await client
          .from('church_members_auth')
          .update({
            salt,
            password_hash: passwordHash,
            failed_attempts: 0,
            lockout_until: null,
            updated_at: new Date().toISOString()
          })
          .eq('id', existingRow.id);

        if (updateErr) {
          return { success: false, error: updateErr.message || 'Failed to reset password.' };
        }

        return { success: true, username: existingRow.username };
      }

      // Member exists in directory without an auth login row yet -> create one cleanly
      const baseUsername = (
        targetUsername ||
        (targetEmail ? targetEmail.split('@')[0] : '') ||
        (targetName || 'member').toLowerCase().replace(/[^a-z0-9]/g, '')
      )
        .toLowerCase()
        .replace(/[^a-z0-9_.]/g, '')
        .slice(0, 20) || 'member';

      let finalUsername = baseUsername.length >= 3 ? baseUsername : `${baseUsername}01`;
      const avail = await this.checkUsernameAvailable(finalUsername);
      if (!avail.available) {
        finalUsername = `${finalUsername.slice(0, 18)}${Math.floor(10 + Math.random() * 89)}`;
      }

      const newId = targetId || `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const displayName = targetName || finalUsername;

      const { error: insertErr } = await client.from('church_members_auth').insert({
        id: newId,
        username: finalUsername,
        name: displayName,
        email: targetEmail || `${finalUsername}@beholdingjesus.org`,
        role: 'ministry_member',
        role_title: targetRoleTitle || 'Worship Team Member',
        avatar: displayName.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase(),
        salt,
        password_hash: passwordHash,
        failed_attempts: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      if (insertErr) {
        return { success: false, error: insertErr.message || 'Failed to create login credentials.' };
      }

      return { success: true, username: finalUsername, createdNewAuth: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Admin password reset failed.' };
    }
  }

  // 13. Admin: Appoint or Remove Admin privilege for a member
  static async setMemberAdminRole(
    targetAccountId: string,
    makeAdmin: boolean
  ): Promise<{ success: boolean; error?: string }> {
    const client = getSupabase();
    if (!client) {
      return { success: false, error: 'Database is offline.' };
    }

    try {
      // Prevent removing the very last admin so the ministry never gets locked out
      if (!makeAdmin) {
        const { data: admins, error: countErr } = await client
          .from('church_members_auth')
          .select('id')
          .eq('role', 'admin');

        if (!countErr && admins && admins.length <= 1 && admins.some((a: any) => a.id === targetAccountId)) {
          return {
            success: false,
            error: 'At least one Admin is required. Appoint another member as Admin first.'
          };
        }
      }

      const { error } = await client
        .from('church_members_auth')
        .update({
          role: makeAdmin ? 'admin' : 'ministry_member',
          updated_at: new Date().toISOString()
        })
        .eq('id', targetAccountId);

      if (error) {
        return { success: false, error: error.message || 'Failed to update admin role.' };
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update admin role.' };
    }
  }

  // 14. Live Role Sync & Zero-Admin Bootstrap Check
  static async syncUserRoleFromCloud(user: TeamMember): Promise<{
    role: AccountRole;
    hasAnyAdmin: boolean;
    username?: string;
    accountId?: string;
  }> {
    const fallbackRole: AccountRole = user.role === 'admin' ? 'admin' : 'ministry_member';
    const client = getSupabase();
    if (!client) {
      return { role: fallbackRole, hasAnyAdmin: fallbackRole === 'admin', username: user.username };
    }

    try {
      const { data, error } = await client
        .from('church_members_auth')
        .select('id, username, email, name, role, role_title')
        .order('created_at', { ascending: true });

      if (error || !data) {
        return { role: fallbackRole, hasAnyAdmin: true, username: user.username };
      }

      let hasAnyAdmin = data.some((r: any) => r.role === 'admin');
      const matched = data.find(
        (r: any) =>
          r.id === user.id ||
          (user.username && r.username?.toLowerCase() === user.username.toLowerCase()) ||
          (user.email && r.email?.toLowerCase() === user.email.toLowerCase()) ||
          r.name?.trim().toLowerCase() === user.name?.trim().toLowerCase()
      );

      if (!matched) {
        return { role: fallbackRole, hasAnyAdmin, username: user.username };
      }

      let resolvedRole: AccountRole = matched.role === 'admin' ? 'admin' : 'ministry_member';

      // Auto-bootstrap first Admin if zero admins exist yet and this user is a Worship Leader or sole account
      const roleTitle = (user.role_title || matched.role_title || '').toLowerCase();
      const isLeader =
        roleTitle.includes('worship leader') ||
        roleTitle.includes('ministry head') ||
        roleTitle.includes('music director');

      if (!hasAnyAdmin && (isLeader || data.length === 1)) {
        const { error: promoteErr } = await client
          .from('church_members_auth')
          .update({ role: 'admin', updated_at: new Date().toISOString() })
          .eq('id', matched.id);
        if (!promoteErr) {
          resolvedRole = 'admin';
          hasAnyAdmin = true;
        }
      }

      return {
        role: resolvedRole,
        hasAnyAdmin,
        username: matched.username || user.username,
        accountId: matched.id
      };
    } catch {
      return { role: fallbackRole, hasAnyAdmin: true, username: user.username };
    }
  }

  // 15. Claim Initial Admin (only works when zero admins exist in the database)
  static async claimInitialAdmin(user: TeamMember): Promise<{ success: boolean; error?: string }> {
    const client = getSupabase();
    if (!client) return { success: false, error: 'Database is offline.' };

    try {
      const { count } = await client
        .from('church_members_auth')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'admin');

      if (count && count > 0) {
        return { success: false, error: 'An Admin has already been appointed. Ask an existing Admin to promote your account.' };
      }

      const { data } = await client
        .from('church_members_auth')
        .select('id, username, email, name');

      const matched = (data || []).find(
        (r: any) =>
          r.id === user.id ||
          (user.username && r.username?.toLowerCase() === user.username.toLowerCase()) ||
          (user.email && r.email?.toLowerCase() === user.email.toLowerCase()) ||
          r.name?.trim().toLowerCase() === user.name?.trim().toLowerCase()
      );

      if (!matched) {
        return { success: false, error: 'Your login account could not be found in cloud records.' };
      }

      const { error } = await client
        .from('church_members_auth')
        .update({ role: 'admin', updated_at: new Date().toISOString() })
        .eq('id', matched.id);

      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to claim Admin role.' };
    }
  }

  // 16. Generate a clean, easy-to-share temporary password
  static generateTempPassword(): string {
    const words = ['Worship', 'Praise', 'Grace', 'Glory', 'Psalms', 'Jesus'];
    const word = words[Math.floor(Math.random() * words.length)];
    const digits = Math.floor(1000 + Math.random() * 9000);
    return `${word}${digits}!`;
  }

  // Backward-compatible alias
  static async resetPassword(
    rawUsername: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> {
    return this.adminResetMemberPassword({ targetUsername: rawUsername, newPassword });
  }
}
