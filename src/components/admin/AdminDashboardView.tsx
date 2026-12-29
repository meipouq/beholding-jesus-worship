import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Search,
  RefreshCw,
  Copy,
  Check,
  Sparkles,
  Users,
  Crown,
  X,
  Eye,
  EyeOff,
  AtSign,
  CheckCircle2,
  AlertCircle,
  UserPlus,
  Info
} from 'lucide-react';
import { useWorship } from '../../context/WorshipContext';
import { AuthAccount, AuthService } from '../../services/auth';

type AdminFilter = 'ALL' | 'ADMINS' | 'MEMBERS';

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
    currentUser,
    members,
    isAdmin,
    isSuperAdmin,
    adminResetMemberPassword,
    appointMemberAdmin
  } = useWorship();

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
  const [showTempPassword, setShowTempPassword] = useState(true);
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
    const res = await AuthService.listAuthAccounts();
    if (res.success) {
      setAuthAccounts(res.accounts);
    } else {
      setLoadError(res.error || 'Could not fetch cloud accounts.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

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
        role:
          acc.role === 'super_admin'
            ? 'super_admin'
            : acc.role === 'admin'
            ? 'admin'
            : 'ministry_member',
        role_title: matchingMember?.role_title || acc.role_title || 'Worship Team Member',
        hasAuthAccount: true,
        created_at: acc.created_at,
        updated_at: acc.updated_at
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
            mem.role === 'super_admin'
              ? 'super_admin'
              : mem.role === 'admin'
              ? 'admin'
              : 'ministry_member',
          role_title: mem.role_title || 'Worship Team Member',
          hasAuthAccount: false,
          created_at: mem.joined_at
        });
      }
    }

    // Sort Super Admin first, then Admins, then Members alphabetically
    const rank = (r: DirectoryAccountItem['role']) =>
      r === 'super_admin' ? 0 : r === 'admin' ? 1 : 2;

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
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.username && item.username.toLowerCase().includes(q)) ||
        item.role_title.toLowerCase().includes(q)
      );
    });
  }, [unifiedAccounts, filter, search]);

  const openResetModal = (item: DirectoryAccountItem) => {
    setResetTarget(item);
    setTempPassword(AuthService.generateTempPassword());
    setShowTempPassword(true);
    setResetModalError(null);
    setCompletedReset(null);
    setCopiedField(null);
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetModalError(null);
    setResetBusy(true);

    const res = await adminResetMemberPassword({
      targetId: resetTarget.authId || resetTarget.id,
      targetUsername: resetTarget.username,
      targetEmail: resetTarget.email,
      targetName: resetTarget.name,
      targetRoleTitle: resetTarget.role_title,
      newPassword: tempPassword
    });

    setResetBusy(false);

    if (!res.success) {
      setResetModalError(res.error || 'Failed to reset member password.');
      return;
    }

    const finalUsername = res.username || resetTarget.username || 'member';
    setCompletedReset({
      name: resetTarget.name,
      username: finalUsername,
      password: tempPassword,
      createdNewAuth: res.createdNewAuth
    });
    setBanner({
      type: 'success',
      message: `Password reset for ${resetTarget.name} (@${finalUsername}).`
    });
    fetchAccounts();
  };

  const handleCopyCredentials = async (mode: 'all' | 'password') => {
    if (!completedReset) return;
    const text =
      mode === 'password'
        ? completedReset.password
        : `Hi ${completedReset.name}! Your Beholding Jesus Worship App login has been reset:\n• Username: @${completedReset.username}\n• Temporary Password: ${completedReset.password}\n\nOnce signed in, you can change it anytime under Account → Change Password.`;

    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(mode);
      setTimeout(() => setCopiedField(null), 2400);
    } catch {
      // Fallback ignores clipboard failure silently
    }
  };

  const handleExecuteRoleChange = async () => {
    if (!confirmRoleTarget) return;
    const { item, makeAdmin } = confirmRoleTarget;
    if (!item.authId) return;

    setRoleBusyId(item.id);
    setConfirmRoleTarget(null);
    setBanner(null);

    const res = await appointMemberAdmin(item.authId, item.name, makeAdmin);
    setRoleBusyId(null);

    if (res.success) {
      setBanner({
        type: 'success',
        message: makeAdmin
          ? `${item.name} (@${item.username}) is now appointed as an Admin.`
          : `Removed Admin access from ${item.name} (@${item.username}).`
      });
      fetchAccounts();
    } else {
      setBanner({
        type: 'error',
        message: res.error || 'Could not update Admin status.'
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

  return (
    <div className="space-y-5 pb-24 md:pb-8 max-w-7xl mx-auto animate-fade-in">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#262019] via-[#1E1913] to-[#15120E] border border-[#E5AF45]/35 p-5 sm:p-6 shadow-[0_10px_30px_rgba(0,0,0,0.35)]">
        <div className="absolute -right-12 -top-12 w-48 h-48 rounded-full bg-[#E5AF45]/10 blur-3xl pointer-events-none" />

        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#E5AF45] to-[#C88F28] text-[#100E0B] flex items-center justify-center shadow-[0_4px_16px_rgba(229,175,69,0.35)] shrink-0">
              <ShieldCheck className="w-6 h-6 stroke-[2.2]" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold text-[#FFF5E6] leading-tight">
                  Worship Team Admin Panel
                </h1>
                {isSuperAdmin ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-gradient-to-r from-[#FFC85C] to-[#E5AF45] text-[#100E0B] shadow-xs">
                    <Crown className="w-3 h-3" />
                    Super Admin
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#E5AF45]/20 text-[#FFC85C] border border-[#E5AF45]/40">
                    Appointed Admin
                  </span>
                )}
              </div>
              <p className="text-xs text-[#B8ADA0] mt-1 max-w-2xl leading-relaxed">
                {isSuperAdmin
                  ? 'You are signed in as Super Admin (@quopiem) — you can reset any password and appoint or remove Worship Team Admins.'
                  : 'You are signed in as an Appointed Admin — you can reset member passwords. Only Super Admin (@quopiem) can appoint or remove Admins.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchAccounts}
            disabled={loading}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#181510] hover:bg-[#29231C] text-[#FFF5E6] border border-[#393027] hover:border-[#E5AF45]/50 text-xs font-bold transition-all active:scale-95 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#E5AF45] ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Syncing...' : 'Refresh Accounts'}</span>
          </button>
        </div>

        {/* Quick 2-item visual legend so it's effortless to understand */}
        <div className="relative mt-4 pt-4 border-t border-[#393027]/80 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] text-[#B8ADA0]">
          <div className="flex items-center gap-2 bg-[#181510]/70 px-3 py-2 rounded-xl border border-[#393027]/70">
            <KeyRound className="w-3.5 h-3.5 text-[#E5AF45] shrink-0" />
            <span>
              <strong className="text-[#FFF5E6]">Reset Password:</strong> Generates a temporary password you can copy & send to a member.
            </span>
          </div>
          <div className="flex items-center gap-2 bg-[#181510]/70 px-3 py-2 rounded-xl border border-[#393027]/70">
            <Crown className="w-3.5 h-3.5 text-[#E5AF45] shrink-0" />
            <span>
              <strong className="text-[#FFF5E6]">Appoint Admin:</strong> Lets a trusted member access this panel to help manage accounts.
            </span>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 animate-fade-in ${
            banner.type === 'success'
              ? 'bg-emerald-950/40 border-[#79BB8B]/40 text-[#79BB8B]'
              : 'bg-red-950/40 border-[#E57373]/40 text-[#E57373]'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="font-semibold">{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded-lg hover:bg-black/20 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Filter Cards */}
      <div className="grid grid-cols-3 gap-3">
        {[
          {
            id: 'ALL' as AdminFilter,
            label: 'All Accounts',
            count: unifiedAccounts.length,
            icon: <Users className="w-4 h-4" />
          },
          {
            id: 'ADMINS' as AdminFilter,
            label: 'Appointed Admins',
            count: adminCount,
            icon: <Crown className="w-4 h-4" />
          },
          {
            id: 'MEMBERS' as AdminFilter,
            label: 'Team Members',
            count: memberCount,
            icon: <Shield className="w-4 h-4" />
          }
        ].map((card) => {
          const active = filter === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setFilter(card.id)}
              className={`p-3.5 sm:p-4 rounded-2xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                active
                  ? 'bg-gradient-to-br from-[#29231C] to-[#1D1813] border-[#E5AF45]/70 shadow-[0_4px_18px_rgba(229,175,69,0.14)]'
                  : 'bg-[#211C17] border-[#393027] hover:border-[#E5AF45]/40'
              }`}
            >
              <div className="min-w-0">
                <p
                  className={`text-[10px] sm:text-[11px] font-bold uppercase tracking-wide truncate ${
                    active ? 'text-[#FFC85C]' : 'text-[#B8ADA0]'
                  }`}
                >
                  {card.label}
                </p>
                <p className="text-lg sm:text-2xl font-black text-[#FFF5E6] mt-0.5 leading-none">
                  {card.count}
                </p>
              </div>
              <div
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                  active
                    ? 'bg-[#E5AF45] text-[#100E0B] border-[#FFC85C]'
                    : 'bg-[#181510] text-[#E5AF45] border-[#393027]'
                }`}
              >
                {card.icon}
              </div>
            </button>
          );
        })}
      </div>

      {/* Search Bar */}
      <div className="bg-[#211C17] p-3.5 sm:p-4 rounded-3xl border border-[#393027] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search member by name, @username, or ministry role..."
            className="w-full text-xs pl-10 pr-4 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] placeholder:text-[#B8ADA0]/60 focus:outline-none focus:border-[#E5AF45]"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {(['ALL', 'ADMINS', 'MEMBERS'] as AdminFilter[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                filter === tab
                  ? 'bg-[#E5AF45] text-[#100E0B]'
                  : 'bg-[#181510] text-[#B8ADA0] border border-[#393027] hover:text-[#FFF5E6]'
              }`}
            >
              {tab === 'ALL' ? 'All' : tab === 'ADMINS' ? 'Admins' : 'Members'}
            </button>
          ))}
        </div>
      </div>

      {/* Accounts List / Cards */}
      {loadError ? (
        <div className="bg-[#211C17] border border-[#E57373]/40 rounded-3xl p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-[#E57373] mx-auto" />
          <p className="text-sm font-bold text-[#FFF5E6]">Unable to load cloud accounts</p>
          <p className="text-xs text-[#B8ADA0]">{loadError}</p>
          <button
            type="button"
            onClick={fetchAccounts}
            className="px-4 py-2 rounded-xl bg-[#E5AF45] text-[#100E0B] text-xs font-black cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : loading && unifiedAccounts.length === 0 ? (
        <div className="bg-[#211C17] border border-[#393027] rounded-3xl p-12 text-center">
          <RefreshCw className="w-6 h-6 text-[#E5AF45] animate-spin mx-auto mb-2" />
          <p className="text-xs text-[#B8ADA0] font-medium">Loading registered worship team accounts...</p>
        </div>
      ) : filteredAccounts.length === 0 ? (
        <div className="bg-[#211C17] border border-[#393027] rounded-3xl p-10 text-center">
          <Users className="w-8 h-8 text-[#E5AF45] mx-auto mb-2" />
          <h3 className="text-sm font-bold text-[#FFF5E6]">No matching accounts found</h3>
          <p className="text-xs text-[#B8ADA0] mt-1">
            Try clearing your search or switching back to "All Accounts".
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredAccounts.map((item) => {
            const isAccountSuperAdmin = item.role === 'super_admin';
            const isAccountAdmin = item.role === 'admin' || isAccountSuperAdmin;
            const isMe =
              item.id === currentUser.id ||
              (item.username &&
                currentUser.username &&
                item.username.toLowerCase() === currentUser.username.toLowerCase());
            const canResetThisAccount = isSuperAdmin || !isAccountAdmin;
            const initials = item.name
              .split(' ')
              .map((n) => n[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();

            return (
              <div
                key={item.id}
                className={`rounded-3xl p-5 border transition-all flex flex-col justify-between gap-4 shadow-sm ${
                  isAccountSuperAdmin
                    ? 'bg-gradient-to-b from-[#2E251A] to-[#1D1711] border-[#FFC85C]/65 shadow-[0_6px_24px_rgba(229,175,69,0.14)]'
                    : isAccountAdmin
                    ? 'bg-gradient-to-b from-[#272019] to-[#1C1712] border-[#E5AF45]/45 hover:border-[#E5AF45]/75'
                    : 'bg-[#211C17] border-[#393027] hover:border-[#E5AF45]/40'
                }`}
              >
                {/* Top Member Info */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-2xl bg-[#100E0B] text-[#E5AF45] border flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden ${
                        isAccountSuperAdmin
                          ? 'border-[#FFC85C] ring-2 ring-[#FFC85C]/30'
                          : isAccountAdmin
                          ? 'border-[#E5AF45] ring-2 ring-[#E5AF45]/20'
                          : 'border-[#393027]'
                      }`}
                    >
                      {item.avatar && (item.avatar.includes('/') || item.avatar.startsWith('data:image')) ? (
                        <img
                          src={item.avatar}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        initials
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-sm font-bold text-[#FFF5E6] truncate">
                          {item.name}
                        </h3>
                        {isMe && (
                          <span className="px-1.5 py-0.5 rounded-md bg-[#E5AF45] text-[#100E0B] text-[9px] font-black uppercase">
                            You
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        {item.username ? (
                          <span className="text-xs font-semibold text-[#E5AF45]">
                            @{item.username}
                          </span>
                        ) : (
                          <span className="text-[11px] italic text-[#B8ADA0]">
                            No login username yet
                          </span>
                        )}
                        <span className="text-[#393027]">•</span>
                        <span className="text-xs text-[#B8ADA0] truncate">
                          {item.role_title}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Role Badge */}
                  {isAccountSuperAdmin ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-gradient-to-r from-[#FFC85C] to-[#E5AF45] text-[#100E0B] shadow-xs shrink-0">
                      <Crown className="w-3 h-3 text-[#100E0B]" />
                      Super Admin
                    </span>
                  ) : isAccountAdmin ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#E5AF45]/20 text-[#FFC85C] border border-[#E5AF45]/50 shrink-0">
                      <ShieldCheck className="w-3 h-3 text-[#FFC85C]" />
                      Admin
                    </span>
                  ) : item.hasAuthAccount ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#181510] text-[#B8ADA0] border border-[#393027] shrink-0">
                      Member
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-950/40 text-[#FFC85C] border border-amber-800/40 shrink-0">
                      Directory Only
                    </span>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="pt-3.5 border-t border-[#393027]/80 flex flex-wrap items-center justify-between gap-2">
                  {/* Reset / Set Password Button */}
                  {canResetThisAccount ? (
                    <button
                      type="button"
                      onClick={() => openResetModal(item)}
                      className="flex-1 min-w-[145px] py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_3px_12px_rgba(229,175,69,0.22)] transition-all active:scale-95 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5 stroke-[2.3]" />
                      <span>{item.hasAuthAccount ? 'Reset Password' : 'Create Login'}</span>
                    </button>
                  ) : (
                    <span className="flex-1 min-w-[145px] py-2.5 px-3 rounded-xl bg-[#181510] border border-[#393027] text-[11px] font-semibold text-[#B8ADA0] flex items-center justify-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-[#E5AF45]" />
                      <span>Protected Account</span>
                    </span>
                  )}

                  {/* Appoint / Remove Admin Controls (Super Admin Only) */}
                  {isAccountSuperAdmin ? (
                    <span className="flex-1 min-w-[145px] py-2.5 px-3.5 rounded-xl bg-[#181510] border border-[#FFC85C]/35 text-[#FFC85C] text-xs font-bold flex items-center justify-center gap-1.5">
                      <Crown className="w-3.5 h-3.5" />
                      <span>Owner Account</span>
                    </span>
                  ) : !isSuperAdmin ? (
                    <span className="text-[11px] text-[#B8ADA0] px-2 flex items-center gap-1">
                      <Crown className="w-3.5 h-3.5 text-[#E5AF45]" />
                      <span>{isAccountAdmin ? 'Appointed by Super Admin' : 'Super Admin appoints'}</span>
                    </span>
                  ) : item.hasAuthAccount ? (
                    isAccountAdmin ? (
                      <button
                        type="button"
                        disabled={roleBusyId === item.id}
                        onClick={() => setConfirmRoleTarget({ item, makeAdmin: false })}
                        className="flex-1 min-w-[145px] py-2.5 px-3.5 rounded-xl bg-[#181510] hover:bg-red-950/30 text-[#B8ADA0] hover:text-[#E57373] border border-[#393027] hover:border-[#E57373]/40 text-xs font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>{roleBusyId === item.id ? 'Updating...' : 'Remove Admin'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={roleBusyId === item.id}
                        onClick={() => setConfirmRoleTarget({ item, makeAdmin: true })}
                        className="flex-1 min-w-[145px] py-2.5 px-3.5 rounded-xl bg-[#29231C] hover:bg-[#332B22] text-[#FFC85C] border border-[#E5AF45]/35 hover:border-[#E5AF45] text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 disabled:opacity-40 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{roleBusyId === item.id ? 'Appointing...' : 'Appoint Admin'}</span>
                      </button>
                    )
                  ) : (
                    <span className="text-[11px] text-[#B8ADA0] px-2 flex items-center gap-1">
                      <Info className="w-3.5 h-3.5 text-[#E5AF45]" />
                      <span>Create login first to appoint</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 1: CONFIRM APPOINT / REMOVE ADMIN */}
      {/* ================================================================= */}
      {confirmRoleTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setConfirmRoleTarget(null)}
        >
          <div
            className="bg-[#211C17] border border-[#393027] rounded-3xl max-w-md w-full p-6 shadow-2xl text-[#FFF5E6] animate-slide-up space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0 ${
                    confirmRoleTarget.makeAdmin
                      ? 'bg-[#E5AF45]/15 border-[#E5AF45]/50 text-[#FFC85C]'
                      : 'bg-red-950/40 border-[#E57373]/40 text-[#E57373]'
                  }`}
                >
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#FFF5E6]">
                    {confirmRoleTarget.makeAdmin ? 'Appoint as Ministry Admin?' : 'Remove Admin Access?'}
                  </h3>
                  <p className="text-xs text-[#E5AF45] font-semibold">
                    {confirmRoleTarget.item.name}{' '}
                    {confirmRoleTarget.item.username ? `(@${confirmRoleTarget.item.username})` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmRoleTarget(null)}
                className="p-1 rounded-full text-[#B8ADA0] hover:text-[#FFF5E6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[#B8ADA0] leading-relaxed bg-[#181510] p-3.5 rounded-2xl border border-[#393027]">
              {confirmRoleTarget.makeAdmin
                ? `${confirmRoleTarget.item.name} will see the Admin Panel in their navigation and will be able to reset forgotten passwords and manage Admin roles.`
                : `${confirmRoleTarget.item.name} will return to a regular Worship Team Member account and will no longer see the Admin Panel.`}
            </p>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmRoleTarget(null)}
                className="flex-1 py-2.5 rounded-2xl bg-[#181510] hover:bg-[#29231C] border border-[#393027] text-xs font-bold text-[#B8ADA0] hover:text-[#FFF5E6] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteRoleChange}
                className={`flex-1 py-2.5 rounded-2xl text-xs font-black cursor-pointer transition-all ${
                  confirmRoleTarget.makeAdmin
                    ? 'bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] shadow-[0_4px_16px_rgba(229,175,69,0.3)]'
                    : 'bg-[#E57373] hover:bg-[#ef8686] text-[#100E0B]'
                }`}
              >
                {confirmRoleTarget.makeAdmin ? 'Yes, Appoint Admin' : 'Remove Admin'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 2: RESET / CREATE MEMBER PASSWORD */}
      {/* ================================================================= */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setResetTarget(null)}
        >
          <div
            className="bg-[#211C17] border border-[#393027] rounded-3xl max-w-md w-full p-6 shadow-2xl text-[#FFF5E6] animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3.5 border-b border-[#393027]">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-[#181510] border border-[#E5AF45]/40 text-[#E5AF45] flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#FFF5E6]">
                    {completedReset
                      ? 'Password Ready to Share'
                      : resetTarget.hasAuthAccount
                      ? 'Reset Member Password'
                      : 'Create Member Login'}
                  </h3>
                  <p className="text-[11px] text-[#B8ADA0]">
                    {resetTarget.name} • {resetTarget.role_title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1.5 rounded-full text-[#B8ADA0] hover:text-[#FFF5E6] hover:bg-[#29231C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* STEP A: Set Temporary Password */}
            {!completedReset ? (
              <form onSubmit={handleConfirmResetPassword} className="mt-4 space-y-4">
                {resetModalError && (
                  <div className="p-3 rounded-2xl bg-red-950/40 border border-[#E57373]/30 text-[#E57373] text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{resetModalError}</span>
                  </div>
                )}

                <div className="p-3.5 rounded-2xl bg-[#181510] border border-[#393027] flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#B8ADA0]">
                      Account Username
                    </p>
                    <p className="text-sm font-black text-[#E5AF45] flex items-center gap-1 mt-0.5">
                      <AtSign className="w-3.5 h-3.5" />
                      <span>
                        {resetTarget.username ||
                          resetTarget.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18)}
                      </span>
                    </p>
                  </div>
                  <span className="text-[10px] px-2.5 py-1 rounded-full bg-[#211C17] border border-[#393027] text-[#B8ADA0] font-semibold">
                    {resetTarget.hasAuthAccount ? 'Existing Account' : 'New Login'}
                  </span>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-[#B8ADA0]">
                      New / Temporary Password
                    </label>
                    <button
                      type="button"
                      onClick={() => setTempPassword(AuthService.generateTempPassword())}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#E5AF45] hover:text-[#FFC85C] cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Generate Another</span>
                    </button>
                  </div>

                  <div className="relative">
                    <input
                      type={showTempPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={tempPassword}
                      onChange={(e) => setTempPassword(e.target.value)}
                      placeholder="Enter at least 6 characters"
                      className="w-full text-sm font-mono font-bold tracking-wide pl-4 pr-10 py-3 rounded-2xl border border-[#E5AF45]/50 bg-[#181510] text-[#FFF5E6] focus:outline-none focus:border-[#FFC85C]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTempPassword(!showTempPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#B8ADA0] hover:text-[#FFF5E6] cursor-pointer"
                    >
                      {showTempPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#B8ADA0] mt-1.5">
                    You can type any custom password above or keep the generated one.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setResetTarget(null)}
                    className="px-4 py-3 rounded-2xl bg-[#181510] hover:bg-[#29231C] border border-[#393027] text-xs font-bold text-[#B8ADA0] hover:text-[#FFF5E6] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetBusy || tempPassword.trim().length < 6}
                    className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] text-xs font-black shadow-[0_4px_18px_rgba(229,175,69,0.3)] flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{resetBusy ? 'Saving to Cloud...' : 'Confirm Password Reset'}</span>
                  </button>
                </div>
              </form>
            ) : (
              /* STEP B: Ready-to-copy credentials card */
              <div className="mt-4 space-y-4">
                <div className="p-3 rounded-2xl bg-emerald-950/40 border border-[#79BB8B]/40 text-[#79BB8B] text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {completedReset.createdNewAuth
                      ? `Created login account for ${completedReset.name}!`
                      : `Password updated for ${completedReset.name}!`}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-[#181510] border border-[#E5AF45]/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#B8ADA0] font-semibold">Username</span>
                    <span className="text-xs font-black text-[#FFF5E6]">@{completedReset.username}</span>
                  </div>
                  <div className="h-[1px] bg-[#393027]" />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#B8ADA0] font-semibold">Temporary Password</span>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-mono font-black text-[#FFC85C]">
                        {completedReset.password}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyCredentials('password')}
                        className="p-1.5 rounded-lg bg-[#211C17] hover:bg-[#29231C] border border-[#393027] text-[#E5AF45] cursor-pointer"
                        title="Copy password only"
                      >
                        {copiedField === 'password' ? (
                          <Check className="w-3.5 h-3.5 text-[#79BB8B]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => handleCopyCredentials('all')}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] text-xs font-black shadow-[0_4px_18px_rgba(229,175,69,0.3)] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {copiedField === 'all' ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Copied Message for Messenger / Chat!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copy Login Message to Send</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setResetTarget(null)}
                    className="w-full py-2.5 rounded-2xl bg-[#181510] hover:bg-[#29231C] border border-[#393027] text-xs font-bold text-[#B8ADA0] hover:text-[#FFF5E6] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
