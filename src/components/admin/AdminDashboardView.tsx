import { AvatarFrame, Verified } from '../common/RoleIdentity';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Shield,
  ChartColumn,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Search,
  RefreshCw,
  Copy,
  Check,
  Users,
  Crown,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  UserPlus,
} from 'lucide-react';
import { useWorship } from '../../context/WorshipContext';
import { AuthAccount, AuthService } from '../../services/auth';

import { Hills } from './Hills';
import { MinistryAnalytics } from './MinistryAnalytics';
import './team-access.css';

type AdminFilter = 'ALL' | 'ADMINS' | 'MEMBERS' | 'UNLINKED';

interface DirectoryAccountItem {
  id: string;
  authId?: string;
  username?: string;
  name: string;
  email: string;
  avatar: string;
  role: 'super_admin' | 'admin' | 'ministry_member';
  role_title: string;
  hasAuthAccount: boolean;
  created_at?: string;
  updated_at?: string;
}

export const AdminDashboardView: React.FC = () => {
  const {
    isOnline,
    currentUser,
    members,
    isAdmin,
    isSuperAdmin,
    adminResetMemberPassword,
    appointMemberAdmin,
  } = useWorship();

  const [analytics, setAnalytics] = useState(false);
  const [authAccounts, setAuthAccounts] = useState<AuthAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AdminFilter>('ALL');

  // Toast / status banner
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Role appointment loading state
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);
  const [confirmRoleTarget, setConfirmRoleTarget] = useState<{
    item: DirectoryAccountItem;
    makeAdmin: boolean;
  } | null>(null);

  // Reset Password Modal state
  const [resetTarget, setResetTarget] = useState<DirectoryAccountItem | null>(null);
  const [tempPassword, setTempPassword] = useState('');
  const [showTempPassword, setShowTempPassword] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetModalError, setResetModalError] = useState<string | null>(null);
  const [completedReset, setCompletedReset] = useState<{
    name: string;
    username: string;
    password: string;
    createdNewAuth?: boolean;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<'all' | 'password' | null>(null);

  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await AuthService.listAuthAccounts();
      if (res.success) {
        setAuthAccounts(res.accounts);
      } else {
        setLoadError(res.error || 'Could not load accounts.');
      }
    } catch {
      setLoadError('Could not load accounts. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) fetchAccounts();
  }, [fetchAccounts, isAdmin]);

  // Strictly merge ONLY Worship Team accounts (matched by exact member ID) + directory-only Worship Team members
  const unifiedAccounts = useMemo<DirectoryAccountItem[]>(() => {
    const items: DirectoryAccountItem[] = [];
    const matchedMemberIds = new Set<string>();

    for (const acc of authAccounts) {
      const matchingMember = members.find((m) => m.id === acc.id);

      if (matchingMember) {
        matchedMemberIds.add(matchingMember.id);
      }

      items.push({
        id: acc.id,
        authId: acc.id,
        username: acc.username,
        name: matchingMember?.name || acc.name,
        email: matchingMember?.email || acc.email,
        avatar: matchingMember?.avatar || acc.avatar,
        role: acc.role === 'super_admin' ? 'super_admin' : acc.role === 'admin' ? 'admin' : 'ministry_member',
        role_title: matchingMember?.role_title || acc.role_title || 'Worship Team Member',
        hasAuthAccount: true,
        created_at: acc.created_at,
        updated_at: acc.updated_at,
      });
    }

    // Include Worship Team directory members that were manually added without registering a login yet
    for (const mem of members) {
      if (!matchedMemberIds.has(mem.id)) {
        items.push({
          id: mem.id,
          username: mem.username,
          name: mem.name,
          email: mem.email,
          avatar: mem.avatar,
          role:
            mem.role === 'super_admin' ? 'super_admin' : mem.role === 'admin' ? 'admin' : 'ministry_member',
          role_title: mem.role_title || 'Worship Team Member',
          hasAuthAccount: false,
          created_at: mem.joined_at,
        });
      }
    }

    // Sort Super Admin first, then Admins, then Members alphabetically
    const rank = (r: DirectoryAccountItem['role']) => (r === 'super_admin' ? 0 : r === 'admin' ? 1 : 2);

    return items.sort((a, b) => {
      const diff = rank(a.role) - rank(b.role);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    });
  }, [authAccounts, members]);

  const adminCount = useMemo(
    () => unifiedAccounts.filter((a) => a.role === 'super_admin' || a.role === 'admin').length,
    [unifiedAccounts]
  );

  const memberCount = useMemo(
    () => unifiedAccounts.filter((a) => a.role === 'ministry_member').length,
    [unifiedAccounts]
  );

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedAccounts.filter((item) => {
      const isAnyAdmin = item.role === 'super_admin' || item.role === 'admin';
      if (filter === 'ADMINS' && !isAnyAdmin) return false;
      if (filter === 'MEMBERS' && isAnyAdmin) return false;
      if (filter === 'UNLINKED' && item.hasAuthAccount) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.username && ('@' + item.username.toLowerCase()).includes(q)) ||
        item.role_title.toLowerCase().includes(q)
      );
    });
  }, [unifiedAccounts, filter, search]);

  const openResetModal = (item: DirectoryAccountItem) => {
    setResetTarget(item);
    setTempPassword(AuthService.generateTempPassword());
    setShowTempPassword(false);
    setResetModalError(null);
    setCompletedReset(null);
    setCopiedField(null);
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetBusy || !isOnline) return;
    setResetModalError(null);
    setResetBusy(true);

    let res;
    try {
      res = await adminResetMemberPassword({
        targetId: resetTarget.authId || resetTarget.id,
        targetUsername: resetTarget.username,
        targetEmail: resetTarget.email,
        targetName: resetTarget.name,
        targetRoleTitle: resetTarget.role_title,
        newPassword: tempPassword,
      });
    } catch {
      setResetModalError('Could not confirm the change. Refresh accounts before trying again.');
      return;
    } finally {
      setResetBusy(false);
    }

    if (!res.success) {
      setResetModalError(res.error || 'Failed to reset member password.');
      return;
    }

    const finalUsername = res.username || resetTarget.username || 'member';
    setCompletedReset({
      name: resetTarget.name,
      username: finalUsername,
      password: tempPassword,
      createdNewAuth: res.createdNewAuth,
    });
    setBanner({
      type: 'success',
      message: `${res.createdNewAuth ? 'Login created' : 'Password reset'} for ${resetTarget.name} (@${finalUsername}).`,
    });
    fetchAccounts();
  };

  const handleCopyCredentials = async (mode: 'all' | 'password') => {
    if (!completedReset) return;
    setResetModalError(null);
    const text =
      mode === 'password'
        ? completedReset.password
        : `Hi ${completedReset.name}! Your Beholding Jesus Worship App login has been reset:\n• Username: @${completedReset.username}\n• Temporary Password: ${completedReset.password}\n\nOnce signed in, you can change it anytime under Account → Change Password.`;

    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(mode);
      setTimeout(() => setCopiedField(null), 2400);
    } catch {
      setResetModalError('Could not copy. Select the details and copy them manually.');
    }
  };

  const handleExecuteRoleChange = async () => {
    if (!confirmRoleTarget) return;
    const { item, makeAdmin } = confirmRoleTarget;
    if (!item.authId) return;

    setRoleBusyId(item.id);
    setConfirmRoleTarget(null);
    setBanner(null);

    let res;
    try {
      res = await appointMemberAdmin(item.authId, item.name, makeAdmin);
    } catch {
      setBanner({ type: 'error', message: 'Could not confirm the role change. Refresh accounts to check.' });
      return;
    } finally {
      setRoleBusyId(null);
    }

    if (res.success) {
      setBanner({
        type: 'success',
        message: makeAdmin
          ? `${item.name} (@${item.username}) is now appointed as an Admin.`
          : `Removed Admin access from ${item.name} (@${item.username}).`,
      });
      fetchAccounts();
    } else {
      setBanner({
        type: 'error',
        message: res.error || 'Could not update Admin status.',
      });
    }
  };

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto mt-10 bg-[#211C17] border border-[#393027] rounded-3xl p-8 text-center">
        <ShieldAlert className="w-10 h-10 text-[#E57373] mx-auto mb-3" />
        <h2 className="text-lg font-bold text-[#FFF5E6]">Admin Access Required</h2>
        <p className="text-xs text-[#B8ADA0] mt-1">
          Only appointed Ministry Admins can access account controls and password resets.
        </p>
      </div>
    );
  }

  const tabs = [
    ['ALL', 'Everyone', unifiedAccounts.length],
    ['ADMINS', 'Admins', adminCount],
    ['MEMBERS', 'Members', memberCount],
    ['UNLINKED', 'No login', unifiedAccounts.filter((item) => !item.hasAuthAccount).length],
  ] as const;

  const busy = loading || !!roleBusyId || resetBusy;
  const dismiss = () => {
    if (resetBusy) return;
    setResetTarget(null);
    setConfirmRoleTarget(null);
    setTempPassword('');
    setCompletedReset(null);
    setResetModalError(null);
  };

  return (
    <div className="team-access">
      <header className="team-intro">
        <Hills />
        <div>
          <span>
            {isSuperAdmin ? <Crown /> : <ShieldCheck />} {isSuperAdmin ? 'Super Admin' : 'Admin'}
          </span>
          <h1>{analytics ? 'Ministry analytics' : 'Team access'}</h1>
          <p>
            {analytics ? 'Explore service trends, song choices and serving balance.' : isSuperAdmin
              ? 'Manage logins, reset passwords and assign admins.'
              : 'Manage member logins and reset passwords. Only the Super Admin can change roles.'}
          </p>
        </div>
      </header>

      <div className="team-switch" role="group" aria-label="Admin sections">
        <button aria-pressed={!analytics} onClick={()=>setAnalytics(false)}><Users/> Team access</button>
        <button aria-pressed={analytics} onClick={()=>setAnalytics(true)}><ChartColumn/> Analytics</button>
      </div>
      {banner && (
        <div className={'team-alert ' + banner.type} role="status">
          {banner.type === 'success' ? <CheckCircle2 /> : <AlertCircle />}
          <span>{banner.message}</span>
          <button aria-label="Dismiss message" onClick={() => setBanner(null)}>
            <X />
          </button>
        </div>
      )}

      {analytics ? <MinistryAnalytics people={unifiedAccounts} accountsReady={!loading && !loadError}/> :
      <section className="team-list" aria-label="Team directory">
        <div className="team-tools">
          <h2>Directory</h2>
          <div className="team-search">
            <Search />
            <input
              aria-label="Search name, username or ministry"
              placeholder="Search the team"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button aria-label="Clear search" onClick={() => setSearch('')}>
                <X />
              </button>
            )}
          </div>
          <button
            className="team-refresh"
            title="Refresh accounts"
            aria-label="Refresh accounts"
            onClick={fetchAccounts}
            disabled={busy || !isOnline}
          >
            <RefreshCw className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
        <div className="team-tabs" role="group" aria-label="Filter directory">
          {tabs.map(([key, label, count]) => (
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {label} <span>{loading || loadError ? '–' : count}</span>
            </button>
          ))}
        </div>

        {loadError ? (
          <div className="team-empty" role="alert">
            <AlertCircle />
            {loadError}
            <button onClick={fetchAccounts}>Try again</button>
          </div>
        ) : loading && !authAccounts.length ? (
          <div className="team-empty" role="status">
            <RefreshCw className="animate-spin" />
            Loading accounts…
          </div>
        ) : !filteredAccounts.length ? (
          <div className="team-empty" role="status">
            <Users />
            {unifiedAccounts.length ? 'No matching accounts' : 'Your directory is empty'}
            {(search || filter !== 'ALL') && (
              <button
                onClick={() => {
                  setFilter('ALL');
                  setSearch('');
                }}
              >
                Show everyone
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="team-grid team-labels" aria-hidden="true">
              <span>Person</span>
              <span>Ministry</span>
              <span>Access</span>
              <span>Actions</span>
            </div>
            <ul>
              {filteredAccounts.map((item) => {
                const owner = item.role === 'super_admin';
                const admin = item.role === 'admin' || owner;
                const me =
                  item.id === currentUser.id ||
                  (item.username && item.username.toLowerCase() === currentUser.username?.toLowerCase());
                const action = item.hasAuthAccount ? 'Reset password' : 'Create login';
                const roleAction = admin ? 'Remove admin' : 'Make admin';
                return (
                  <li className="team-grid team-row" key={item.id}>
                    <div className="team-person">
                      <AvatarFrame id={item.id} role={item.role}>
                        <div className="team-avatar" aria-hidden="true">
                          {item.name
                            .trim()
                            .split(/\s+/)
                            .map((n) => n[0])
                            .slice(0, 2)
                            .join('')
                            .toUpperCase()}
                          {item.avatar?.includes('/') && (
                            <img alt="" src={item.avatar} onError={(e) => (e.currentTarget.hidden = true)} />
                          )}
                        </div>
                      </AvatarFrame>
                      <div>
                        <h3>
                          {item.name}<Verified id={item.id} role={item.role} />
                          {me && <small> (you)</small>}
                        </h3>
                        <p>{item.username ? '@' + item.username : 'No username'}</p>
                        <p className="team-compact">{item.role_title}</p>
                      </div>
                    </div>
                    <span className="team-ministry">{item.role_title}</span>
                    <span
                      className={
                        'team-badge ' +
                        (owner ? 'owner' : admin ? 'admin' : item.hasAuthAccount ? 'member' : '')
                      }
                    >
                      {owner ? (
                        <>
                          <Crown /> Super Admin
                        </>
                      ) : admin ? (
                        <>
                          <ShieldCheck /> Admin
                        </>
                      ) : item.hasAuthAccount ? (
                        'Member'
                      ) : (
                        'No login'
                      )}
                    </span>
                    <div className="team-actions">
                      {!me && !owner && (isSuperAdmin || !admin) ? (
                        <button
                          aria-label={action + ' for ' + item.name}
                          disabled={busy || !isOnline}
                          onClick={() => openResetModal(item)}
                        >
                          {item.hasAuthAccount ? <KeyRound /> : <UserPlus />}
                          {action}
                        </button>
                      ) : (
                        <span>
                          <Shield /> Protected
                        </span>
                      )}
                      {!owner && isSuperAdmin && item.hasAuthAccount && (
                        <button
                          className={admin ? 'revoke' : 'appoint'}
                          disabled={busy || !isOnline}
                          aria-label={roleAction + ' for ' + item.name}
                          onClick={() => setConfirmRoleTarget({ item, makeAdmin: !admin })}
                        >
                          <ShieldCheck />
                          {roleBusyId === item.id ? 'Updating…' : roleAction}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>}

      {confirmRoleTarget && (
        <TeamDialog
          title={confirmRoleTarget.makeAdmin ? 'Make admin?' : 'Remove admin access?'}
          close={dismiss}
        >
          <div className="team-target">
            {confirmRoleTarget.item.name} <span>@{confirmRoleTarget.item.username}</span>
          </div>
          <p>
            {confirmRoleTarget.makeAdmin
              ? 'This person can create logins and reset member passwords. Only the Super Admin can change admin roles.'
              : 'This person will lose access to the admin panel. Their member login will stay active.'}
          </p>
          <footer>
            <button onClick={dismiss}>Cancel</button>
            <button
              className={confirmRoleTarget.makeAdmin ? 'primary' : 'danger'}
              disabled={!isOnline}
              onClick={handleExecuteRoleChange}
            >
              {confirmRoleTarget.makeAdmin ? 'Make admin' : 'Remove admin'}
            </button>
          </footer>
        </TeamDialog>
      )}

      {resetTarget && (
        <TeamDialog
          close={dismiss}
          busy={resetBusy}
          title={
            completedReset ? 'Login ready' : resetTarget.hasAuthAccount ? 'Reset password' : 'Create login'
          }
        >
          <div className="team-target">
            {resetTarget.name}{' '}
            <span>
              {completedReset
                ? '@' + completedReset.username
                : resetTarget.username
                  ? '@' + resetTarget.username
                  : resetTarget.role_title}
            </span>
          </div>
          {resetModalError && <p role="alert">{resetModalError}</p>}
          {completedReset ? (
            <>
              <p>Share these details privately. Ask the member to change their password after signing in.</p>
              <div className="team-field">
                <code>{completedReset.password}</code>
                <button aria-label="Copy password" onClick={() => handleCopyCredentials('password')}>
                  {copiedField === 'password' ? <Check /> : <Copy />}
                </button>
              </div>
              <footer>
                <button onClick={dismiss}>Done</button>
                <button className="primary" onClick={() => handleCopyCredentials('all')}>
                  {copiedField === 'all' ? 'Copied!' : 'Copy login message'}
                </button>
              </footer>
            </>
          ) : (
            <form onSubmit={handleConfirmResetPassword}>
              <p>
                {resetTarget.hasAuthAccount
                  ? 'The current password will stop working as soon as you confirm.'
                  : 'A login will be created for this directory member.'}
              </p>
              <div className="team-generate">
                <label htmlFor="team-password">Temporary password</label>
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => setTempPassword(AuthService.generateTempPassword())}
                >
                  <RefreshCw /> Generate
                </button>
              </div>
              <div className="team-field">
                <input
                  id="team-password"
                  type={showTempPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  disabled={resetBusy}
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  placeholder="At least 6 characters"
                />
                <button
                  type="button"
                  aria-label={showTempPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowTempPassword(!showTempPassword)}
                >
                  {showTempPassword ? <EyeOff /> : <Eye />}
                </button>
              </div>
              <footer>
                <button type="button" disabled={resetBusy} onClick={dismiss}>
                  Cancel
                </button>
                <button
                  className="primary"
                  disabled={resetBusy || !isOnline || tempPassword.trim().length < 6}
                >
                  {resetBusy ? 'Saving…' : resetTarget.hasAuthAccount ? 'Reset password' : 'Create login'}
                </button>
              </footer>
            </form>
          )}
        </TeamDialog>
      )}
    </div>
  );
};

function TeamDialog({
  title,
  close,
  busy,
  children,
}: React.PropsWithChildren<{ title: string; close: () => void; busy?: boolean }>) {
  const ref = React.useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="team-dialog"
      aria-labelledby="team-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id="team-dialog-title">{title}</h2>
        <button aria-label="Close" disabled={busy} onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
