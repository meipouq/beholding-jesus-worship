import { AvatarFrame, Verified } from '../common/RoleIdentity';
import React, { useState, useEffect } from 'react';
import {
  X,
  Lock,
  User,
  AtSign,
  Eye,
  EyeOff,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Music,
  Mic2,
  ArrowRight,
  Shield,
  KeyRound,
  Church
} from 'lucide-react';
import { useWorship } from '../../context/WorshipContext';
import { AuthService } from '../../services/auth';
import { TeamMember } from '../../types';
import { Logo } from '../common/Logo';
import {
  MINISTRY_ROLE_OPTIONS,
  VOCAL_RANGES,
  deriveInstrumentForRole,
  isVocalRoleTitle
} from '../../utils/teamRoles';

export const AuthModal: React.FC = () => {
  const {
    currentUser,
    isAuthenticated,
    isAdmin,
    isSuperAdmin,
    hasAnyAdmin,
    isAuthModalOpen,
    setIsAuthModalOpen,
    setActiveModule,
    loginUser,
    registerUser,
    logoutUser,
    selfResetPassword,
    changeOwnPassword,
    claimInitialAdmin
  } = useWorship();

  const [mode, setMode] = useState<'login' | 'register' | 'change_password' | 'reset'>('login');

  // Login form state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(null);

  // Change own password state (when logged in)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newOwnPassword, setNewOwnPassword] = useState('');
  const [confirmOwnPassword, setConfirmOwnPassword] = useState('');
  const [showOwnPasswords, setShowOwnPasswords] = useState(false);
  const [changePwLoading, setChangePwLoading] = useState(false);
  const [changePwError, setChangePwError] = useState<string | null>(null);
  const [changePwSuccess, setChangePwSuccess] = useState<string | null>(null);

  // Self-service reset password state
  const [resetUsername, setResetUsername] = useState('');
  const [resetFullName, setResetFullName] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Claim initial admin state
  const [claimLoading, setClaimLoading] = useState(false);
  const [claimMessage, setClaimMessage] = useState<string | null>(null);

  // Register form state
  const [regFullName, setRegFullName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regVocalRange, setRegVocalRange] = useState<TeamMember['vocal_range']>('Alto');
  const [regRoleTitle, setRegRoleTitle] = useState('Worship Team Vocalist');
  const [regInstrument, setRegInstrument] = useState('Vocals');
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<string | null>(null);

  // Username live availability check
  const [usernameStatus, setUsernameStatus] = useState<{ checking: boolean; available?: boolean; message?: string }>({ checking: false });

  useEffect(() => {
    if (isAuthModalOpen) {
      setLoginError(null);
      setLoginSuccess(null);
      setRegError(null);
      setChangePwError(null);
      setChangePwSuccess(null);
      setResetError(null);
      setClaimMessage(null);
      setMode(isAuthenticated ? 'change_password' : 'login');
    }
  }, [isAuthModalOpen, isAuthenticated]);

  // Debounced username availability check
  useEffect(() => {
    const raw = regUsername.trim();
    if (!raw || raw.length < 3) {
      setUsernameStatus({ checking: false });
      return;
    }

    setUsernameStatus({ checking: true });
    const timer = setTimeout(async () => {
      const res = await AuthService.checkUsernameAvailable(raw);
      setUsernameStatus({
        checking: false,
        available: res.available,
        message: res.available ? 'Username is available' : res.error
      });
    }, 400);

    return () => clearTimeout(timer);
  }, [regUsername]);

  if (!isAuthModalOpen) return null;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);

    try {
      const res = await loginUser(loginUsername, loginPassword);
      if (res.success) {
        setIsAuthModalOpen(false);
        setLoginPassword('');
      } else {
        setLoginError(res.error || 'Login failed. Please check credentials.');
      }
    } catch (err: any) {
      setLoginError(err.message || 'An unexpected error occurred.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setRegSuccess(null);

    if (regPassword !== regConfirmPassword) {
      setRegError('Passwords do not match. Please ensure both fields are identical.');
      return;
    }

    setRegLoading(true);
    try {
      const res = await registerUser({
        username: regUsername,
        fullName: regFullName,
        password: regPassword,
        roleTitle: regRoleTitle,
        vocalRange: regVocalRange,
        instrument: regInstrument
      });

      if (res.success) {
        setRegSuccess(`Account @${regUsername} successfully created!`);
        setTimeout(() => {
          setIsAuthModalOpen(false);
        }, 800);
      } else {
        setRegError(res.error || 'Failed to register account.');
      }
    } catch (err: any) {
      setRegError(err.message || 'Registration failed.');
    } finally {
      setRegLoading(false);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangePwError(null);
    setChangePwSuccess(null);

    if (newOwnPassword !== confirmOwnPassword) {
      setChangePwError('New passwords do not match.');
      return;
    }

    setChangePwLoading(true);
    try {
      const res = await changeOwnPassword(currentPassword, newOwnPassword);
      if (res.success) {
        setChangePwSuccess('Your password has been updated!');
        setCurrentPassword('');
        setNewOwnPassword('');
        setConfirmOwnPassword('');
      } else {
        setChangePwError(res.error || 'Could not update password.');
      }
    } catch (err: any) {
      setChangePwError(err.message || 'Password update failed.');
    } finally {
      setChangePwLoading(false);
    }
  };

  const handleSelfResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);

    if (resetNewPassword !== resetConfirmPassword) {
      setResetError('Passwords do not match.');
      return;
    }

    setResetLoading(true);
    try {
      const res = await selfResetPassword(resetUsername, resetFullName, resetNewPassword);
      if (res.success) {
        const cleanUser = resetUsername.trim().toLowerCase().replace(/^@/, '');
        setLoginUsername(cleanUser);
        setLoginPassword('');
        setLoginError(null);
        setLoginSuccess(`Password updated for @${cleanUser}. Sign in with your new password below.`);
        setResetNewPassword('');
        setResetConfirmPassword('');
        setMode('login');
      } else {
        setResetError(res.error || 'Could not reset password.');
      }
    } catch (err: any) {
      setResetError(err.message || 'Password reset failed.');
    } finally {
      setResetLoading(false);
    }
  };

  const handleClaimAdmin = async () => {
    setClaimLoading(true);
    setClaimMessage(null);
    const res = await claimInitialAdmin();
    setClaimLoading(false);
    if (res.success) {
      setClaimMessage('You are now appointed as Ministry Admin!');
    } else {
      setClaimMessage(res.error || 'Could not claim Admin role.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in"
      onClick={() => setIsAuthModalOpen(false)}
    >
      <div
        className="bg-[#211C17] rounded-3xl max-w-lg w-full p-5 sm:p-7 shadow-2xl border border-[#393027] text-[#FFF5E6] animate-slide-up max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#393027]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#181510] border border-[#393027] flex items-center justify-center text-[#E5AF45] shadow-soft">
              <Church className="w-5 h-5 text-[#E5AF45]" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#FFF5E6] leading-tight">
                Beholding Jesus Church
              </h2>
              <p className="text-[11px] text-[#B8ADA0] font-medium">
                Worship Team Live Account Portal
              </p>
            </div>
          </div>

          <button
            onClick={() => setIsAuthModalOpen(false)}
            className="p-1.5 rounded-full text-[#B8ADA0] hover:text-[#FFF5E6] hover:bg-[#29231C] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Current Active Account Status */}
        {isAuthenticated && currentUser && (
          <div className="my-3.5 p-3.5 rounded-2xl bg-[#181510] border border-[#393027] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarFrame id={currentUser.id}>
                  <div className="w-9 h-9 rounded-full bg-[#211C17] border border-[#393027] text-[#FFF5E6] flex items-center justify-center text-xs font-bold shrink-0 overflow-hidden shadow-2xs ring-1 ring-[#E5AF45]/30">
                    <img
                      src={currentUser.avatar && currentUser.avatar.includes('/') ? currentUser.avatar : '/images/worship_team_profile.png'}
                      alt={currentUser.name}
                      className="w-full h-full rounded-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/images/worship_team_profile.png';
                      }}
                    />
                  </div>
                </AvatarFrame>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-xs font-bold text-[#FFF5E6] truncate">
                      {currentUser.name}<Verified id={currentUser.id} /> {currentUser.username ? <span className="text-[#E5AF45] font-medium">(@{currentUser.username})</span> : null}
                    </p>
                    {isSuperAdmin ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-gradient-to-r from-[#FFC85C] to-[#E5AF45] text-[#100E0B]">
                        <Shield className="w-2.5 h-2.5" />
                        Super Admin
                      </span>
                    ) : isAdmin ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-[#E5AF45]/20 text-[#FFC85C] border border-[#E5AF45]/40">
                        <Shield className="w-2.5 h-2.5" />
                        Admin
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[10px] text-[#B8ADA0] truncate">
                    {currentUser.role_title || 'Worship Team Member'} • Active
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  logoutUser();
                  setIsAuthModalOpen(false);
                  setLoginUsername('');
                  setLoginPassword('');
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-bold text-[#B8ADA0] hover:text-[#E57373] hover:bg-[#29231C] border border-[#393027] shadow-2xs hover:shadow-soft active:scale-95 transition-all shrink-0 cursor-pointer"
              >
                Sign Out
              </button>
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setActiveModule('admin');
                  setIsAuthModalOpen(false);
                }}
                className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-[#29231C] to-[#211C17] hover:border-[#E5AF45]/60 border border-[#E5AF45]/30 text-[#FFC85C] text-xs font-bold flex items-center justify-between transition-all cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Shield className="w-3.5 h-3.5 text-[#E5AF45]" />
                  <span>Open Admin Panel (Reset Accounts & Appoint Admins)</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

            {!hasAnyAdmin && !isAdmin && (
              <div className="p-2.5 rounded-xl bg-[#211C17] border border-[#E5AF45]/35 flex items-center justify-between gap-2">
                <p className="text-[11px] text-[#B8ADA0]">
                  No Ministry Admin is set yet. Initialize your account as the first Admin:
                </p>
                <button
                  type="button"
                  disabled={claimLoading}
                  onClick={handleClaimAdmin}
                  className="px-3 py-1.5 rounded-lg bg-[#E5AF45] hover:bg-[#FFC85C] text-[#100E0B] text-[11px] font-black shrink-0 cursor-pointer"
                >
                  {claimLoading ? 'Setting...' : 'Claim Admin'}
                </button>
              </div>
            )}

            {claimMessage && (
              <p className="text-[11px] text-[#79BB8B] font-semibold px-1">{claimMessage}</p>
            )}
          </div>
        )}

        {/* Inspiring Scripture Banner */}
        <div className="mb-4 p-3 rounded-2xl bg-[#181510] border border-[#E5AF45]/30 text-[#FFF5E6]">
          <p className="text-[11px] italic font-medium leading-relaxed text-[#FFF5E6]/90">
            "God is Spirit, and those who worship Him must worship in spirit and truth."
          </p>
          <span className="text-[10px] font-bold tracking-wider text-[#E5AF45] uppercase block mt-0.5">
            — John 4:24
          </span>
        </div>

        {/* Tab Selector */}
        <div className="flex items-center bg-[#181510] p-1.5 rounded-2xl mb-4 border border-[#393027] gap-1">
          {isAuthenticated && (
            <button
              type="button"
              onClick={() => {
                setMode('change_password');
                setChangePwError(null);
                setChangePwSuccess(null);
              }}
              className={`flex-1 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                mode === 'change_password'
                  ? 'bg-[#E5AF45] text-[#100E0B] shadow-soft'
                  : 'text-[#B8ADA0] hover:text-[#FFF5E6] hover:bg-[#29231C]'
              }`}
            >
              Change Password
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setLoginError(null);
            }}
            className={`flex-1 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
              mode === 'login' || mode === 'reset'
                ? 'bg-[#E5AF45] text-[#100E0B] shadow-soft'
                : 'text-[#B8ADA0] hover:text-[#FFF5E6] hover:bg-[#29231C]'
            }`}
          >
            {isAuthenticated ? 'Switch Account' : 'Sign In'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setRegError(null);
            }}
            className={`flex-1 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
              mode === 'register'
                ? 'bg-[#E5AF45] text-[#100E0B] shadow-soft'
                : 'text-[#B8ADA0] hover:text-[#FFF5E6] hover:bg-[#29231C]'
            }`}
          >
            New Account
          </button>
        </div>

        {/* MODE: CHANGE OWN PASSWORD (WHEN LOGGED IN) */}
        {mode === 'change_password' && isAuthenticated && (
          <form onSubmit={handleChangeOwnPassword} className="space-y-3.5">
            {changePwError && (
              <div className="p-3 rounded-2xl bg-[#E57373]/10 border border-[#E57373]/30 text-[#E57373] text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E57373]" />
                <span>{changePwError}</span>
              </div>
            )}

            {changePwSuccess && (
              <div className="p-3 rounded-2xl bg-[#79BB8B]/10 border border-[#79BB8B]/30 text-[#79BB8B] text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#79BB8B]" />
                <span>{changePwSuccess}</span>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                Current Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showOwnPasswords ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter your current password"
                  autoComplete="current-password"
                  className="w-full text-xs pl-10 pr-10 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:ring-1 focus:ring-[#E5AF45] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowOwnPasswords(!showOwnPasswords)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#B8ADA0] hover:text-[#FFF5E6]"
                >
                  {showOwnPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                  New Password (min 6 chars)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showOwnPasswords ? 'text' : 'password'}
                    required
                    value={newOwnPassword}
                    onChange={(e) => setNewOwnPassword(e.target.value)}
                    placeholder="New password"
                    autoComplete="new-password"
                    className="w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:ring-1 focus:ring-[#E5AF45] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                  Confirm New Password
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showOwnPasswords ? 'text' : 'password'}
                    required
                    value={confirmOwnPassword}
                    onChange={(e) => setConfirmOwnPassword(e.target.value)}
                    placeholder="Re-type new password"
                    autoComplete="new-password"
                    className={`w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border bg-[#181510] text-[#FFF5E6] focus:outline-none ${
                      confirmOwnPassword && newOwnPassword !== confirmOwnPassword
                        ? 'border-[#E57373]'
                        : confirmOwnPassword && newOwnPassword === confirmOwnPassword
                        ? 'border-[#79BB8B]'
                        : 'border-[#393027] focus:border-[#E5AF45]'
                    }`}
                  />
                </div>
              </div>
            </div>

            {confirmOwnPassword && newOwnPassword !== confirmOwnPassword && (
              <p className="text-[11px] text-[#E57373] font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>New passwords do not match.</span>
              </p>
            )}

            <button
              type="submit"
              disabled={
                changePwLoading ||
                !currentPassword ||
                newOwnPassword.length < 6 ||
                newOwnPassword !== confirmOwnPassword
              }
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] text-xs font-black tracking-wide shadow-[0_4px_18px_rgba(229,175,69,0.3)] flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-40 cursor-pointer"
            >
              {changePwLoading ? (
                <span>Updating Password...</span>
              ) : (
                <>
                  <KeyRound className="w-4 h-4 text-[#100E0B]" />
                  <span>Update My Password</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* MODE: LOGIN */}
        {mode === 'login' && (
          <form onSubmit={handleLoginSubmit} className="space-y-3.5">
            {loginError && (
              <div className="p-3 rounded-2xl bg-[#E57373]/10 border border-[#E57373]/30 text-[#E57373] text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E57373]" />
                <span>{loginError}</span>
              </div>
            )}

            {loginSuccess && (
              <div className="p-3 rounded-2xl bg-[#79BB8B]/10 border border-[#79BB8B]/30 text-[#79BB8B] text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#79BB8B]" />
                <span>{loginSuccess}</span>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                Unique Username
              </label>
              <div className="relative">
                <AtSign className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                  placeholder="Enter your username"
                  autoComplete="username"
                  className="w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:ring-1 focus:ring-[#E5AF45] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-[#B8ADA0]">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setResetUsername(loginUsername);
                    setResetError(null);
                    setMode('reset');
                  }}
                  className="text-[11px] font-bold text-[#E5AF45] hover:text-[#FFC85C] cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your account password"
                  autoComplete="current-password"
                  className="w-full text-xs pl-10 pr-10 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:ring-1 focus:ring-[#E5AF45] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword(!showLoginPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#B8ADA0] hover:text-[#FFF5E6]"
                  tabIndex={-1}
                >
                  {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading || !loginUsername.trim() || !loginPassword.trim()}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] text-xs font-black tracking-wide shadow-[0_4px_18px_rgba(229,175,69,0.3)] flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-40 group cursor-pointer"
            >
              {loginLoading ? (
                <span>Signing in to live account...</span>
              ) : (
                <>
                  <span>Sign In as Worship Author</span>
                  <ArrowRight className="w-4 h-4 text-[#100E0B] group-hover:translate-x-1 transition-transform" />
                </>
              )}
            </button>
          </form>
        )}

        {/* MODE: SELF-SERVICE RESET PASSWORD */}
        {mode === 'reset' && (
          <form onSubmit={handleSelfResetSubmit} className="space-y-3">
            {resetError && (
              <div className="p-3 rounded-2xl bg-[#E57373]/10 border border-[#E57373]/30 text-[#E57373] text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E57373]" />
                <span>{resetError}</span>
              </div>
            )}

            <div className="p-3 rounded-2xl bg-[#181510] border border-[#E5AF45]/25 text-[11px] text-[#B8ADA0]">
              Enter your <strong className="text-[#FFF5E6]">@username</strong> and exact <strong className="text-[#FFF5E6]">registered full name</strong> to set a new password.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                  Username *
                </label>
                <div className="relative">
                  <AtSign className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={resetUsername}
                    onChange={(e) => setResetUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                    placeholder="e.g. mikoworship"
                    className="w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                  Registered Full Name *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={resetFullName}
                    onChange={(e) => setResetFullName(e.target.value)}
                    placeholder="e.g. John Miko Sarsalijo"
                    className="w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                  New Password * (min 6 chars)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showResetPw ? 'text' : 'password'}
                    required
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder="New password"
                    className="w-full text-xs pl-10 pr-10 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPw(!showResetPw)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#B8ADA0] hover:text-[#FFF5E6]"
                  >
                    {showResetPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                  Confirm New Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showResetPw ? 'text' : 'password'}
                    required
                    value={resetConfirmPassword}
                    onChange={(e) => setResetConfirmPassword(e.target.value)}
                    placeholder="Re-type password"
                    className={`w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border bg-[#181510] text-[#FFF5E6] focus:outline-none ${
                      resetConfirmPassword && resetNewPassword !== resetConfirmPassword
                        ? 'border-[#E57373]'
                        : resetConfirmPassword && resetNewPassword === resetConfirmPassword
                        ? 'border-[#79BB8B]'
                        : 'border-[#393027] focus:border-[#E5AF45]'
                    }`}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setMode('login')}
                className="px-4 py-3 rounded-2xl bg-[#181510] hover:bg-[#29231C] border border-[#393027] text-xs font-bold text-[#B8ADA0] hover:text-[#FFF5E6] cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={
                  resetLoading ||
                  !resetUsername.trim() ||
                  !resetFullName.trim() ||
                  resetNewPassword.length < 6 ||
                  resetNewPassword !== resetConfirmPassword
                }
                className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] text-xs font-black shadow-[0_4px_18px_rgba(229,175,69,0.3)] flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>{resetLoading ? 'Updating...' : 'Save New Password'}</span>
              </button>
            </div>
          </form>
        )}

        {/* MODE: REGISTER */}
        {mode === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="space-y-3">
            {regError && (
              <div className="p-3 rounded-2xl bg-[#E57373]/10 border border-[#E57373]/30 text-[#E57373] text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E57373]" />
                <span>{regError}</span>
              </div>
            )}

            {regSuccess && (
              <div className="p-3 rounded-2xl bg-[#79BB8B]/10 border border-[#79BB8B]/30 text-[#79BB8B] text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#79BB8B]" />
                <span>{regSuccess}</span>
              </div>
            )}

            {/* Full Name */}
            <div>
              <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                Full Name *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={regFullName}
                  onChange={(e) => setRegFullName(e.target.value)}
                  placeholder="e.g. John Miko Sarsalijo"
                  className="w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:ring-1 focus:ring-[#E5AF45] focus:outline-none"
                />
              </div>
            </div>

            {/* Username */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-[#B8ADA0]">
                  Username *
                </label>
                {usernameStatus.checking ? (
                  <span className="text-[10px] text-[#B8ADA0]">Checking...</span>
                ) : usernameStatus.available !== undefined ? (
                  <span className={`text-[10px] font-bold ${usernameStatus.available ? 'text-[#79BB8B]' : 'text-[#E57373]'}`}>
                    {usernameStatus.message}
                  </span>
                ) : null}
              </div>
              <div className="relative">
                <AtSign className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))}
                  placeholder="e.g. mikoworship or sarah_vocals"
                  className="w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:ring-1 focus:ring-[#E5AF45] focus:outline-none"
                />
              </div>
            </div>

            {/* Ministry Role & Conditional Vocal Range */}
            {(() => {
              const isVocalRole = isVocalRoleTitle(regRoleTitle);
              return (
                <div className={isVocalRole ? "grid grid-cols-2 gap-2.5" : "space-y-1"}>
                  <div>
                    <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                      Ministry Role
                    </label>
                    <select
                      value={regRoleTitle}
                      onChange={(e) => {
                        const newRole = e.target.value;
                        setRegRoleTitle(newRole);
                        setRegInstrument(deriveInstrumentForRole(newRole));
                        if (!isVocalRoleTitle(newRole)) {
                          setRegVocalRange('Instrumentalist');
                        } else if (regVocalRange === 'Instrumentalist') {
                          setRegVocalRange('Soprano');
                        }
                      }}
                      className="w-full text-xs px-3 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:ring-1 focus:ring-[#E5AF45] focus:outline-none cursor-pointer"
                    >
                      {MINISTRY_ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value} className="bg-[#181510] text-[#FFF5E6]">
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {isVocalRole && (
                    <div>
                      <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                        Vocal Range
                      </label>
                      <select
                        value={regVocalRange}
                        onChange={(e) => setRegVocalRange(e.target.value as any)}
                        className="w-full text-xs px-3 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:ring-1 focus:ring-[#E5AF45] focus:outline-none cursor-pointer"
                      >
                        {VOCAL_RANGES.map((range) => (
                          <option key={range} value={range} className="bg-[#181510] text-[#FFF5E6]">
                            {range}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Password */}
            <div>
              <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                Password * (min 6 characters)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showRegPassword ? 'text' : 'password'}
                  required
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Create a secure password"
                  className="w-full text-xs pl-10 pr-10 py-2.5 rounded-2xl border border-[#393027] bg-[#181510] text-[#FFF5E6] focus:border-[#E5AF45] focus:ring-1 focus:ring-[#E5AF45] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPassword(!showRegPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#B8ADA0] hover:text-[#FFF5E6]"
                >
                  {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div>
              <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                Confirm Password *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showRegPassword ? 'text' : 'password'}
                  required
                  value={regConfirmPassword}
                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                  placeholder="Re-type your password"
                  className={`w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border bg-[#181510] text-[#FFF5E6] focus:outline-none transition-colors ${
                    regConfirmPassword && regPassword !== regConfirmPassword
                      ? 'border-[#E57373] focus:border-[#E57373] focus:ring-1 focus:ring-[#E57373]'
                      : regConfirmPassword && regPassword === regConfirmPassword
                      ? 'border-[#79BB8B] focus:border-[#79BB8B] focus:ring-1 focus:ring-[#79BB8B]'
                      : 'border-[#393027] focus:border-[#E5AF45] focus:ring-1 focus:ring-[#E5AF45]'
                  }`}
                />
              </div>
              {/* Password Match Status */}
              {regConfirmPassword && regPassword !== regConfirmPassword && (
                <p className="text-[11px] text-[#E57373] font-semibold flex items-center gap-1.5 mt-1.5 px-0.5 animate-fade-in">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#E57373]" />
                  <span>Passwords do not match. Please ensure both fields are identical.</span>
                </p>
              )}
              {regConfirmPassword && regPassword === regConfirmPassword && regPassword.length >= 6 && (
                <p className="text-[11px] text-[#79BB8B] font-semibold flex items-center gap-1.5 mt-1.5 px-0.5 animate-fade-in">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#79BB8B]" />
                  <span>Passwords match</span>
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={
                regLoading ||
                !regFullName.trim() ||
                !regUsername.trim() ||
                !regPassword ||
                regPassword !== regConfirmPassword ||
                usernameStatus.available === false
              }
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] text-xs font-black tracking-wide shadow-[0_4px_18px_rgba(229,175,69,0.3)] flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-40 group cursor-pointer"
            >
              {regLoading ? (
                <span>Registering to Supabase Cloud...</span>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-[#100E0B] group-hover:rotate-12 transition-transform" />
                  <span>Create Account & Start Serving</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
