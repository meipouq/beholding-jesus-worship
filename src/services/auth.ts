import { SupabaseClient } from '@supabase/supabase-js';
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

interface AuthBackendInfo {
  table: 'worship_team_auth' | 'church_members_auth';
  dedicated: boolean;
  teamMemberIds: Set<string>;
}

// Separate localStorage key exclusively for the Worship Team App
const STORAGE_SESSION_KEY = 'bjc_worship_team_only_session_v3';
const LEGACY_SESSION_KEY = 'bjc_worship_auth_session_v2';
const SALT_SECRET = 'bjc_salt_key_2026';

let cachedDedicatedTableAvailable: boolean | null = null;

function resolveWorshipAccountRole(
  dbRole: string | undefined | null,
  username: string | undefined | null,
  dedicated: boolean
): AccountRole {
  const normUser = (username || '').trim().toLowerCase();
  if (
    dbRole === 'worship_super_admin' ||
    (dedicated && dbRole === 'super_admin') ||
    normUser === 'quopiem'
  ) {
    return 'super_admin';
  }
  if (dbRole === 'worship_admin' || (dedicated && dbRole === 'admin')) {
    return 'admin';
  }
  return 'ministry_member';
}

function isInitialFounderOrLeader(name?: string, username?: string, roleTitle?: string): boolean {
  const normUser = (username || '').trim().toLowerCase();
  const normName = (name || '').trim().toLowerCase();
  const normTitle = (roleTitle || '').trim().toLowerCase();
  return (
    normUser === 'quopiem' ||
    normName.includes('john miko') ||
    normTitle.includes('worship leader') ||
    normTitle.includes('ministry head') ||
    normTitle.includes('music director')
  );
}

export class AuthService {
  // Resolve dedicated `worship_team_auth` table if created, otherwise strictly scope to `team_members` IDs
  private static async resolveBackend(client: SupabaseClient): Promise<AuthBackendInfo> {
    const { data: teamRows } = await client.from('team_members').select('id');
    const teamMemberIds = new Set<string>((teamRows || []).map((r: any) => String(r.id)));

    if (cachedDedicatedTableAvailable !== false) {
      const { error } = await client.from('worship_team_auth').select('id').limit(1);
      if (!error) {
        cachedDedicatedTableAvailable = true;

        // One-time auto-seed if worship_team_auth was just created empty
        const { count } = await client
          .from('worship_team_auth')
          .select('id', { count: 'exact', head: true });

        if (count === 0 && teamMemberIds.size > 0) {
          try {
            const { data: legacyRows } = await client
              .from('church_members_auth')
              .select('*')
              .in('id', Array.from(teamMemberIds));

            if (legacyRows && legacyRows.length > 0) {
              const migrated = legacyRows.map((row: any) => ({
                id: row.id,
                username: row.username,
                name: row.name,
                email: row.email,
                role:
                  row.role === 'worship_admin' ||
                  isInitialFounderOrLeader(row.name, row.username, row.role_title)
                    ? 'worship_admin'
                    : 'worship_member',
                role_title: row.role_title,
                avatar: row.avatar,
                bio: row.bio,
                salt: row.salt,
                password_hash: row.password_hash,
                failed_attempts: row.failed_attempts || 0,
                lockout_until: row.lockout_until || null,
                created_at: row.created_at || new Date().toISOString(),
                updated_at: new Date().toISOString()
              }));
              await client.from('worship_team_auth').upsert(migrated);
            }
          } catch (seedErr) {
            console.warn('Auto-seed worship_team_auth note:', seedErr);
          }
        }

        return { table: 'worship_team_auth', dedicated: true, teamMemberIds };
      }

      if (
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        error.message?.includes('worship_team_auth')
      ) {
        cachedDedicatedTableAvailable = false;
      }
    }

    return { table: 'church_members_auth', dedicated: false, teamMemberIds };
  }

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
    let hash = 0;
    const str = salt + password + SALT_SECRET;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash |= 0;
    }
    return Math.abs(hash).toString(16).padStart(64, '0');
  }

  // 3. Get currently saved Worship Team session
  static getSession(): TeamMember | null {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = localStorage.getItem(STORAGE_SESSION_KEY);
        if (raw) return JSON.parse(raw);

        // Migrate legacy session only if it isn't an obvious BJC-only ID prefix (`user-...` or `usr-owner-...`)
        const legacyRaw = localStorage.getItem(LEGACY_SESSION_KEY);
        if (legacyRaw) {
          const parsed = JSON.parse(legacyRaw);
          if (
            parsed &&
            typeof parsed.id === 'string' &&
            !parsed.id.startsWith('user-') &&
            parsed.id !== 'usr-owner-001'
          ) {
            localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(parsed));
            localStorage.removeItem(LEGACY_SESSION_KEY);
            return parsed;
          }
          localStorage.removeItem(LEGACY_SESSION_KEY);
        }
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
        localStorage.removeItem(LEGACY_SESSION_KEY);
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
        localStorage.removeItem(LEGACY_SESSION_KEY);
      }
    } catch (e) {
      console.error('Failed to clear auth session:', e);
    }
  }

  // 6. Check if username is available for the Worship Team App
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
        const backend = await this.resolveBackend(client);
        const { data, error } = await client
          .from(backend.table)
          .select('id')
          .ilike('username', username);

        if (!error && data && data.length > 0) {
          if (backend.dedicated || data.some((r: any) => backend.teamMemberIds.has(r.id))) {
            return { available: false, error: `Username @${username} is already taken on Worship Team.` };
          }
          // Taken in legacy shared table due to DB unique constraint before running separation SQL
          return {
            available: false,
            error: `Username @${username} is used in BJC App. Run supabase_separate_worship_auth.sql or pick another username.`
          };
        }
      } catch (err) {
        console.warn('Username check warning:', err);
      }
    }

    return { available: true };
  }

  // 7. Register a new Worship Team member (strictly isolated from BJC App)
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

    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return { success: false, error: 'Please enter a valid email address (Gmail, Yahoo, Outlook, etc.).' };
    }

    const check = await this.checkUsernameAvailable(username);
    if (!check.available) {
      return { success: false, error: check.error || 'Username is not available.' };
    }

    if (!data.password || data.password.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters long.' };
    }

    const client = getSupabase();
    if (!client) {
      return { success: false, error: 'Database is currently offline. Please check your network connection.' };
    }

    const backend = await this.resolveBackend(client);
    const salt = this.generateSalt();
    const passwordHash = await this.hashPassword(data.password, salt);
    const userId = `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const resolvedRoleTitle = data.roleTitle || 'Worship Team Vocalist';
    const resolvedVocalRange = deriveVocalRangeForRole(resolvedRoleTitle, data.vocalRange);
    const resolvedInstrument = deriveInstrumentForRole(resolvedRoleTitle, data.instrument);
    const resolvedEmail = rawEmail || `${username}@beholdingjesus.org`;

    // First Worship Team member ever becomes initial Worship Admin
    const isFirstWorshipAccount = backend.teamMemberIds.size === 0;
    const initialRole: AccountRole = isFirstWorshipAccount ? 'admin' : 'ministry_member';
    const dbRole = initialRole === 'admin' ? 'worship_admin' : 'worship_member';

    const newMember: TeamMember = {
      id: userId,
      username,
      name: fullName,
      email: resolvedEmail,
      avatar: fullName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase(),
      role: initialRole,
      role_title: resolvedRoleTitle,
      vocal_range: resolvedVocalRange,
      instrument: resolvedInstrument,
      availability: 'Available',
      joined_at: new Date().toISOString().slice(0, 10)
    };

    try {
      // 1. Save to team_members first so this ID is officially registered as a Worship Team member
      const sanitizedMember = sanitizeRecordForSupabase('team_members', newMember);
      const { error: teamErr } = await client.from('team_members').upsert([sanitizedMember]);
      if (teamErr) {
        console.error('Team member insert error:', teamErr);
        return { success: false, error: teamErr.message || 'Failed to save Worship Team member profile.' };
      }

      // 2. Save to Worship Team auth table
      const { error: authErr } = await client.from(backend.table).insert({
        id: userId,
        username,
        name: fullName,
        email: resolvedEmail,
        role: dbRole,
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
        // Roll back team_members row if auth creation failed
        await client.from('team_members').delete().eq('id', userId);
        console.error('Supabase auth insert error:', authErr);
        return { success: false, error: authErr.message || 'Failed to create Worship Team login account.' };
      }
    } catch (err: any) {
      console.error('Registration cloud sync failed:', err);
      return { success: false, error: err.message || 'Failed to connect to database for registration.' };
    }

    this.saveSession(newMember);
    return { success: true, user: newMember };
  }

  // 8. Log in ONLY with a Worship Team account (blocks BJC Church App accounts)
  static async loginUser(
    rawUsername: string,
    rawPassword: string
  ): Promise<{ success: boolean; user?: TeamMember; error?: string }> {
    const username = rawUsername.trim().toLowerCase().replace(/^@/, '');
    const password = rawPassword;

    if (!username || !password) {
      return { success: false, error: 'Please enter both username and password.' };
    }

    const client = getSupabase();
    if (client) {
      try {
        const backend = await this.resolveBackend(client);
        const { data, error } = await client
          .from(backend.table)
          .select('*')
          .ilike('username', username);

        if (!error && data && data.length > 0) {
          const userRecord = data[0];

          // Strict app boundary: must exist in `team_members` when using the shared database
          if (!backend.dedicated && !backend.teamMemberIds.has(userRecord.id)) {
            return {
              success: false,
              error: `@${username} is a BJC Church App account, not a Worship Team account. Please sign in with your Worship Team username or register a Worship Team account.`
            };
          }

          const salt = userRecord.salt || 'default_salt';
          const expectedHash = userRecord.password_hash;
          const computedHash = await this.hashPassword(password, salt);
          const isMatch = computedHash === expectedHash;

          if (!isMatch) {
            return { success: false, error: 'Incorrect password. Please try again or tap "Forgot password?".' };
          }

          // Fetch matching Worship Team profile
          let teamRow: any = null;
          try {
            const { data: teamData } = await client
              .from('team_members')
              .select('*')
              .eq('id', userRecord.id)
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

          let resolvedAccountRole: AccountRole = resolveWorshipAccountRole(
            userRecord.role,
            userRecord.username,
            backend.dedicated
          );

          // Ensure @quopiem is persisted as worship_super_admin in DB
          if (userRecord.username?.toLowerCase() === 'quopiem' && userRecord.role !== 'worship_super_admin') {
            client
              .from(backend.table)
              .update({ role: 'worship_super_admin', updated_at: new Date().toISOString() })
              .eq('id', userRecord.id)
              .then(() => {});
          }

          // Auto-bootstrap initial Worship Team Admin if zero Worship Admins exist yet
          if (resolvedAccountRole === 'ministry_member') {
            try {
              const worshipAccounts = await this.listAuthAccounts();
              const anyWorshipAdmin = worshipAccounts.accounts.some(
                a => a.role === 'super_admin' || a.role === 'admin'
              );
              if (
                !anyWorshipAdmin &&
                isInitialFounderOrLeader(teamRow?.name || userRecord.name, userRecord.username, roleTitle)
              ) {
                await client
                  .from(backend.table)
                  .update({ role: 'worship_admin', updated_at: new Date().toISOString() })
                  .eq('id', userRecord.id);
                resolvedAccountRole = 'admin';
              }
            } catch {
              // ignore bootstrap check failure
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

          if (userRecord.failed_attempts && userRecord.failed_attempts > 0) {
            client
              .from(backend.table)
              .update({ failed_attempts: 0, lockout_until: null })
              .eq('id', userRecord.id)
              .then(() => {});
          }

          this.saveSession(loggedInMember);
          return { success: true, user: loggedInMember };
        }

        return {
          success: false,
          error: `No Worship Team account found for @${username}. Please check your username or register.`
        };
      } catch (err: any) {
        console.warn('Cloud login network error, trying offline local fallback:', err);
      }
    }

    // Offline-only local fallback check (only runs when Supabase is unreachable)
    try {
      const { StorageService } = await import('./storage');
      const localMembers = StorageService.getMembers();
      const localMatch = localMembers.find(
        m =>
          (m.username && m.username.toLowerCase() === username) ||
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
      error: `No Worship Team account found for @${username}.`
    };
  }

  // 9. Self-Service Password Reset (strictly for Worship Team accounts only)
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
      const backend = await this.resolveBackend(client);
      const { data: rows, error: fetchErr } = await client
        .from(backend.table)
        .select('id, username, name')
        .ilike('username', username)
        .limit(1);

      if (
        fetchErr ||
        !rows ||
        rows.length === 0 ||
        (!backend.dedicated && !backend.teamMemberIds.has(rows[0].id))
      ) {
        return {
          success: false,
          error: `No Worship Team account found for @${username}.`
        };
      }

      const account = rows[0];
      // Also check name in team_members in case they updated their profile name
      const { data: teamRows } = await client
        .from('team_members')
        .select('name')
        .eq('id', account.id)
        .limit(1);

      const authStoredName = (account.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const teamStoredName = (teamRows?.[0]?.name || '').trim().toLowerCase().replace(/\s+/g, ' ');

      if (normalizedInputName !== authStoredName && normalizedInputName !== teamStoredName) {
        return {
          success: false,
          error: 'Full name does not match this Worship Team account. Enter your exact registered full name or ask a Worship Team Admin to reset it.'
        };
      }

      const salt = this.generateSalt();
      const passwordHash = await this.hashPassword(newPassword, salt);

      const { error: updateErr } = await client
        .from(backend.table)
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

  // 10. Logged-in Worship Team Member: Change Own Password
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
      const backend = await this.resolveBackend(client);
      const { data: rows, error: fetchErr } = await client
        .from(backend.table)
        .select('id, salt, password_hash')
        .ilike('username', username)
        .limit(1);

      if (
        fetchErr ||
        !rows ||
        rows.length === 0 ||
        (!backend.dedicated && !backend.teamMemberIds.has(rows[0].id))
      ) {
        return { success: false, error: `Worship Team account @${username} was not found.` };
      }

      const account = rows[0];
      const computedCurrent = await this.hashPassword(currentPassword, account.salt || 'default_salt');
      if (computedCurrent !== account.password_hash) {
        return { success: false, error: 'Current password is incorrect.' };
      }

      const newSalt = this.generateSalt();
      const newHash = await this.hashPassword(newPassword, newSalt);

      const { error: updateErr } = await client
        .from(backend.table)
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

  // 11. Admin: List ONLY Worship Team accounts (never includes BJC Church App accounts)
  static async listAuthAccounts(): Promise<{
    success: boolean;
    accounts: AuthAccount[];
    dedicatedTable: boolean;
    error?: string;
  }> {
    const client = getSupabase();
    if (!client) {
      return { success: false, accounts: [], dedicatedTable: false, error: 'Database is offline.' };
    }

    try {
      const backend = await this.resolveBackend(client);

      if (!backend.dedicated && backend.teamMemberIds.size === 0) {
        return { success: true, accounts: [], dedicatedTable: false };
      }

      let query = client
        .from(backend.table)
        .select('id, username, name, email, role, role_title, avatar, bio, failed_attempts, lockout_until, created_at, updated_at')
        .order('created_at', { ascending: true });

      if (!backend.dedicated) {
        query = query.in('id', Array.from(backend.teamMemberIds));
      }

      const { data, error } = await query;

      if (error) {
        return { success: false, accounts: [], dedicatedTable: backend.dedicated, error: error.message };
      }

      const accounts: AuthAccount[] = (data || [])
        .filter((row: any) => backend.dedicated || backend.teamMemberIds.has(row.id))
        .map((row: any) => ({
          id: row.id,
          username: row.username,
          name: row.name,
          email: row.email || `${row.username}@beholdingjesus.org`,
          role: resolveWorshipAccountRole(row.role, row.username, backend.dedicated),
          role_title: row.role_title || 'Worship Team Member',
          avatar:
            row.avatar ||
            row.name?.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase() ||
            'WM',
          bio: row.bio,
          failed_attempts: row.failed_attempts || 0,
          lockout_until: row.lockout_until || null,
          created_at: row.created_at,
          updated_at: row.updated_at
        }));

      return { success: true, accounts, dedicatedTable: backend.dedicated };
    } catch (err: any) {
      return {
        success: false,
        accounts: [],
        dedicatedTable: false,
        error: err.message || 'Failed to load Worship Team accounts.'
      };
    }
  }

  // 12. Admin / Super Admin: Reset a Worship Team member's password
  static async adminResetMemberPassword(params: {
    targetId?: string;
    targetUsername?: string;
    targetEmail?: string;
    targetName?: string;
    targetRoleTitle?: string;
    newPassword: string;
    actingIsSuperAdmin?: boolean;
  }): Promise<{ success: boolean; username?: string; createdNewAuth?: boolean; error?: string }> {
    const {
      targetId,
      targetUsername,
      targetEmail,
      targetName,
      targetRoleTitle,
      newPassword,
      actingIsSuperAdmin = false
    } = params;

    if (!newPassword || newPassword.length < 6) {
      return { success: false, error: 'Temporary password must be at least 6 characters long.' };
    }

    const client = getSupabase();
    if (!client) {
      return { success: false, error: 'Database is offline.' };
    }

    try {
      const backend = await this.resolveBackend(client);
      let existingRow: any = null;

      if (targetId) {
        if (!backend.dedicated && !backend.teamMemberIds.has(targetId)) {
          return { success: false, error: 'This account is not a member of the Worship Team.' };
        }
        const { data } = await client
          .from(backend.table)
          .select('id, username, name, role')
          .eq('id', targetId)
          .limit(1);
        if (data && data.length > 0) existingRow = data[0];
      }

      if (!existingRow && targetUsername) {
        const { data } = await client
          .from(backend.table)
          .select('id, username, name, role')
          .ilike('username', targetUsername.trim().toLowerCase().replace(/^@/, ''))
          .limit(1);
        if (
          data &&
          data.length > 0 &&
          (backend.dedicated || backend.teamMemberIds.has(data[0].id))
        ) {
          existingRow = data[0];
        }
      }

      if (existingRow) {
        const targetRole = resolveWorshipAccountRole(
          existingRow.role,
          existingRow.username,
          backend.dedicated
        );
        // Only Super Admin can reset passwords for Super Admin or other Admins
        if ((targetRole === 'super_admin' || targetRole === 'admin') && !actingIsSuperAdmin) {
          return {
            success: false,
            error: 'Only the Super Admin (@quopiem) can reset an Admin or Super Admin password.'
          };
        }
      }

      const salt = this.generateSalt();
      const passwordHash = await this.hashPassword(newPassword, salt);

      if (existingRow) {
        const { error: updateErr } = await client
          .from(backend.table)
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

      // Create a new Worship Team auth row linked to the member's exact `team_members.id`
      if (!targetId || (!backend.dedicated && !backend.teamMemberIds.has(targetId))) {
        return { success: false, error: 'Target member must exist in the Worship Team directory.' };
      }

      const baseUsername = (
        targetUsername ||
        (targetEmail ? targetEmail.split('@')[0] : '') ||
        (targetName || 'worship').toLowerCase().replace(/[^a-z0-9]/g, '')
      )
        .toLowerCase()
        .replace(/[^a-z0-9_.]/g, '')
        .slice(0, 20) || 'worship';

      let finalUsername = baseUsername.length >= 3 ? baseUsername : `${baseUsername}01`;
      const avail = await this.checkUsernameAvailable(finalUsername);
      if (!avail.available) {
        finalUsername = `${finalUsername.slice(0, 17)}_wt${Math.floor(10 + Math.random() * 89)}`;
      }

      const displayName = targetName || finalUsername;

      const { error: insertErr } = await client.from(backend.table).insert({
        id: targetId,
        username: finalUsername,
        name: displayName,
        email: targetEmail || `${finalUsername}@beholdingjesus.org`,
        role: 'worship_member',
        role_title: targetRoleTitle || 'Worship Team Member',
        avatar: displayName.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase(),
        bio: `Worship team servant (${targetRoleTitle || 'Worship Team Member'}).`,
        salt,
        password_hash: passwordHash,
        failed_attempts: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      if (insertErr) {
        return { success: false, error: insertErr.message || 'Failed to create Worship Team login.' };
      }

      return { success: true, username: finalUsername, createdNewAuth: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Admin password reset failed.' };
    }
  }

  // 13. Super Admin: Appoint or Remove Worship Team Admin privilege
  static async setMemberAdminRole(
    targetAccountId: string,
    makeAdmin: boolean
  ): Promise<{ success: boolean; error?: string }> {
    const client = getSupabase();
    if (!client) {
      return { success: false, error: 'Database is offline.' };
    }

    try {
      const backend = await this.resolveBackend(client);

      if (!backend.dedicated && !backend.teamMemberIds.has(targetAccountId)) {
        return { success: false, error: 'Cannot modify non-Worship Team accounts.' };
      }

      const listed = await this.listAuthAccounts();
      const targetAcc = listed.accounts.find(a => a.id === targetAccountId);
      if (targetAcc?.role === 'super_admin') {
        return {
          success: false,
          error: 'Super Admin (@quopiem) is the permanent owner account and cannot be demoted.'
        };
      }

      if (!makeAdmin) {
        const currentAdmins = listed.accounts.filter(
          a => a.role === 'super_admin' || a.role === 'admin'
        );
        if (currentAdmins.length <= 1 && currentAdmins.some(a => a.id === targetAccountId)) {
          return {
            success: false,
            error: 'At least one Worship Team Admin is required.'
          };
        }
      }

      const { error } = await client
        .from(backend.table)
        .update({
          role: makeAdmin ? 'worship_admin' : 'worship_member',
          updated_at: new Date().toISOString()
        })
        .eq('id', targetAccountId);

      if (error) {
        return { success: false, error: error.message || 'Failed to update Worship Team Admin role.' };
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update Worship Team Admin role.' };
    }
  }

  // 14. Live Role Sync & Strict Worship Team Session Verification
  static async syncUserRoleFromCloud(user: TeamMember): Promise<{
    role: AccountRole;
    hasAnyAdmin: boolean;
    isValidWorshipMember: boolean;
    badgeRoles?: Map<string, AccountRole>;
    username?: string;
    accountId?: string;
  }> {
    const fallbackRole: AccountRole =
      user.role === 'super_admin'
        ? 'super_admin'
        : user.role === 'admin'
        ? 'admin'
        : 'ministry_member';
    const client = getSupabase();
    if (!client) {
      return {
        role: fallbackRole,
        hasAnyAdmin: fallbackRole === 'super_admin' || fallbackRole === 'admin',
        isValidWorshipMember: true,
        username: user.username
      };
    }

    try {
      const listed = await this.listAuthAccounts();
      if (!listed.success) {
        return {
          role: fallbackRole,
          hasAnyAdmin: true,
          isValidWorshipMember: true,
          username: user.username
        };
      }

      const accounts = listed.accounts;
      const badgeRoles = new Map(accounts.map(a => [a.id, a.role]));
      let hasAnyAdmin = accounts.some(a => a.role === 'super_admin' || a.role === 'admin');

      const matched = accounts.find(
        a =>
          a.id === user.id ||
          (user.username && a.username.toLowerCase() === user.username.toLowerCase())
      );

      // If logged-in session does NOT match any Worship Team account (e.g. leftover BJC App session like `@johnmiko` usr-owner-001)
      if (!matched) {
        const { data: teamCheck } = await client
          .from('team_members')
          .select('id')
          .eq('id', user.id)
          .limit(1);

        if (!teamCheck || teamCheck.length === 0) {
          return {
            role: 'ministry_member',
            hasAnyAdmin,
            isValidWorshipMember: false
          };
        }

        return {
          role: fallbackRole,
          badgeRoles,
          hasAnyAdmin,
          isValidWorshipMember: true,
          username: user.username
        };
      }

      let resolvedRole: AccountRole = matched.role;

      // Auto-appoint initial Worship Team Admin if zero Worship Admins exist yet
      if (
        !hasAnyAdmin &&
        (isInitialFounderOrLeader(matched.name, matched.username, user.role_title || matched.role_title) ||
          accounts.length === 1)
      ) {
        const backend = await this.resolveBackend(client);
        const { error: promoteErr } = await client
          .from(backend.table)
          .update({ role: 'worship_admin', updated_at: new Date().toISOString() })
          .eq('id', matched.id);

        if (!promoteErr) {
          resolvedRole = 'admin';
          hasAnyAdmin = true;
        }
      }

      badgeRoles.set(matched.id, resolvedRole);
      return {
        badgeRoles,
        role: resolvedRole,
        hasAnyAdmin,
        isValidWorshipMember: true,
        username: matched.username || user.username,
        accountId: matched.id
      };
    } catch {
      return {
        role: fallbackRole,
        hasAnyAdmin: true,
        isValidWorshipMember: true,
        username: user.username
      };
    }
  }

  // 15. Claim Initial Worship Team Admin (only when 0 Worship Admins exist)
  static async claimInitialAdmin(user: TeamMember): Promise<{ success: boolean; error?: string }> {
    const client = getSupabase();
    if (!client) return { success: false, error: 'Database is offline.' };

    try {
      const listed = await this.listAuthAccounts();
      if (!listed.success) return { success: false, error: listed.error || 'Could not check accounts.' };

      if (listed.accounts.some(a => a.role === 'super_admin' || a.role === 'admin')) {
        return {
          success: false,
          error: 'A Worship Team Super Admin is already appointed. Ask @quopiem to promote your account.'
        };
      }

      const matched = listed.accounts.find(
        a =>
          a.id === user.id ||
          (user.username && a.username.toLowerCase() === user.username.toLowerCase())
      );

      if (!matched) {
        return { success: false, error: 'Your Worship Team login account could not be found.' };
      }

      const backend = await this.resolveBackend(client);
      const { error } = await client
        .from(backend.table)
        .update({ role: 'worship_admin', updated_at: new Date().toISOString() })
        .eq('id', matched.id);

      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to claim Worship Admin role.' };
    }
  }

  // 16. Generate a clean, easy-to-share temporary password
  static generateTempPassword(): string {
    const words = ['Worship', 'Praise', 'Grace', 'Glory', 'Psalms', 'Jesus'];
    const word = words[Math.floor(Math.random() * words.length)];
    const digits = Math.floor(1000 + Math.random() * 9000);
    return `${word}${digits}!`;
  }

  // 17. Check whether an email is a real recovery email (not an auto-generated placeholder)
  static isRealRecoveryEmail(email?: string | null): boolean {
    if (!email) return false;
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return false;
    if (clean.endsWith('@beholdingjesus.org')) return false;
    return true;
  }

  // 18. Link or Update a Logged-In Member's Recovery Gmail Address
  static async updateRecoveryEmail(
    user: TeamMember,
    rawNewEmail: string
  ): Promise<{ success: boolean; email?: string; error?: string }> {
    const cleanEmail = rawNewEmail.trim().toLowerCase();
    if (!this.isRealRecoveryEmail(cleanEmail)) {
      return {
        success: false,
        error: 'Please enter a valid personal email address such as Gmail or Yahoo (not @beholdingjesus.org).'
      };
    }

    const client = getSupabase();
    if (!client) {
      return { success: false, error: 'Database is offline. Reconnect to save your recovery email.' };
    }

    try {
      const backend = await this.resolveBackend(client);

      // Update auth table
      const { error: authErr } = await client
        .from(backend.table)
        .update({ email: cleanEmail, updated_at: new Date().toISOString() })
        .eq('id', user.id);

      if (authErr && user.username) {
        await client
          .from(backend.table)
          .update({ email: cleanEmail, updated_at: new Date().toISOString() })
          .ilike('username', user.username);
      }

      // Update team_members profile table as well
      await client
        .from('team_members')
        .update({ email: cleanEmail })
        .eq('id', user.id);

      return { success: true, email: cleanEmail };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to save recovery email.' };
    }
  }

  // 19. Request a 6-Digit Gmail Recovery Code via Vercel Serverless API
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
        body: JSON.stringify({ action: 'send_code', identifier: clean })
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          success: false,
          error:
            'Gmail recovery API is only active on Vercel (or `vercel dev`). Use the "Verify Full Name" tab locally, or test on your deployed app once GMAIL_USER & GMAIL_APP_PASSWORD are set.'
        };
      }

      const data = await resp.json();
      if (!resp.ok || !data.success) {
        return {
          success: false,
          error: data.error || 'Could not send verification code.'
        };
      }

      return {
        success: true,
        challengeToken: data.challengeToken,
        username: data.username,
        maskedEmail: data.maskedEmail
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Network error while sending verification code to your email.'
      };
    }
  }

  // 20. Verify 6-Digit Gmail Code Only (returns short-lived resetToken to unlock Step 3)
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
          otp: params.otp.trim()
        })
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          success: false,
          error: 'Verification API did not respond with JSON. Please check your connection.'
        };
      }

      const data = await resp.json();
      if (!resp.ok || !data.success || !data.resetToken) {
        return {
          success: false,
          error: data.error || 'Invalid or expired 6-digit code.'
        };
      }

      return {
        success: true,
        resetToken: data.resetToken,
        username: data.username
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Network error while verifying code.'
      };
    }
  }

  // 21. Save New Password using verified resetToken (or legacy challengeToken + otp)
  static async verifyGmailResetCode(params: {
    resetToken?: string;
    challengeToken?: string;
    otp?: string;
    newPassword: string;
  }): Promise<{ success: boolean; username?: string; error?: string }> {
    if (!params.resetToken && (!params.otp || !/^\d{6}$/.test(params.otp.trim()))) {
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
          challengeToken: params.challengeToken,
          otp: params.otp?.trim(),
          newPassword: params.newPassword
        })
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          success: false,
          error: 'Verification API did not respond with JSON. Please check your connection.'
        };
      }

      const data = await resp.json();
      if (!resp.ok || !data.success) {
        return {
          success: false,
          error: data.error || 'Verification session expired or invalid. Please request a new code.'
        };
      }

      return {
        success: true,
        username: data.username
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Network error while saving your new password.'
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
