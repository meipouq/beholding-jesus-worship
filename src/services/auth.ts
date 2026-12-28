import type { TeamMember } from '../types';
import { getSupabase } from './supabase';
import { deriveInstrumentForRole, deriveVocalRangeForRole } from '../utils/teamRoles';

export type Access = 'member' | 'admin' | 'owner';
export type AccessInfo = {
  access: Access;
  profile: TeamMember;
  username: string;
  pending: number;
  alert?: { at: string; actor: string; action: string; target: string };
  notice?: string;
};
export const labels = { member: 'Member', admin: 'Admin', owner: 'Super Admin' };
const saved = 'bjc_worship_profile_v3';
export class SessionExpired extends Error {}
export async function account<T>(
  action: string,
  values: Record<string, unknown> = {},
  authenticated = true,
): Promise<T> {
  if (!navigator.onLine) throw Error('Connect to the internet to manage your account.');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authenticated) {
    const session = await getSupabase()?.auth.getSession();
    if (session?.error) {
      if (session.error.name === 'AuthRetryableFetchError') throw session.error;
      throw new SessionExpired('Please sign in again.');
    }
    const token = session?.data.session?.access_token;
    if (!token) throw new SessionExpired('Please sign in again.');
    headers.Authorization = 'Bearer ' + token;
  }
  const response = await fetch('/api/accounts', {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...values, action }),
    cache: 'no-store',
  });
  if (response.status === 401 && authenticated) throw new SessionExpired('Please sign in again.');
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Account service unavailable. Please try again later.');
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Unable to complete your request.');
  return data;
}
export class AuthService {
  static getSession(): TeamMember | null {
    try {
      return JSON.parse(localStorage.getItem(saved) || 'null');
    } catch {
      return null;
    }
  }
  static saveSession(member: TeamMember) {
    localStorage.setItem(saved, JSON.stringify(member));
  }
  static clearSession() {
    localStorage.removeItem(saved);
    localStorage.removeItem('bjc_worship_auth_session_v2');
    void getSupabase()?.auth.signOut({ scope: 'local' });
  }
  static async checkUsernameAvailable(username: string) {
    try {
      return await account<{ available: boolean; error?: string }>('available', { username }, false);
    } catch {
      return { available: false, error: 'Unable to check username. Please try again.' };
    }
  }
  static async registerUser(data: {
    username: string;
    fullName: string;
    password: string;
    roleTitle?: string;
    vocalRange?: TeamMember['vocal_range'];
    instrument?: string;
  }) {
    const title = data.roleTitle || 'Worship Team Vocalist';
    await account(
      'register',
      {
        ...data,
        roleTitle: title,
        vocalRange: deriveVocalRangeForRole(title, data.vocalRange),
        instrument: deriveInstrumentForRole(title, data.instrument),
      },
      false,
    );
    return this.loginUser(data.username, data.password);
  }
  static async loginUser(
    username: string,
    password: string,
  ): Promise<{ success: boolean; user?: TeamMember; error?: string }> {
    const client = getSupabase();
    if (!client) throw Error('Connection unavailable.');
    const tokens = await account<{ access_token: string; refresh_token: string }>(
      'login',
      { username, password },
      false,
    );
    const { error } = await client.auth.setSession(tokens);
    if (error) throw Error('Sign-in failed. Try again.');
    const info = await account<AccessInfo>('me');
    const user = { ...info.profile, username: info.username };
    this.saveSession(user);
    return { success: true, user };
  }
}
