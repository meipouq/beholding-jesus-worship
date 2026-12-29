import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  Music2,
  Users,
  Heart,
  ArrowLeft,
  AtSign,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Download,
  KeyRound,
  Mail,
  X
} from 'lucide-react';
import { useWorship } from '../../context/WorshipContext';
import { AuthService } from '../../services/auth';
import { StorageService } from '../../services/storage';
import { TeamMember } from '../../types';
import {
  MINISTRY_ROLE_OPTIONS,
  VOCAL_RANGES,
  deriveInstrumentForRole,
  isVocalRoleTitle
} from '../../utils/teamRoles';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const AuthGatewayView: React.FC = () => {
  const {
    loginUser,
    registerUser,
    selfResetPassword,
    requestGmailResetCode,
    verifyGmailOtpOnly,
    verifyGmailResetCode
  } = useWorship();

  // Mode: 'landing' (mockup visual) | 'login' | 'register' | 'reset'
  const [viewMode, setViewMode] = useState<'landing' | 'login' | 'register' | 'reset'>('landing');

  // PWA Install state
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallHelp, setShowInstallHelp] = useState(false);

  // Login form state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState<string | null>(null);

  // Reset Password method switcher: 'gmail' (6-digit code) | 'name' (Full Name verification)
  const [resetMethod, setResetMethod] = useState<'gmail' | 'name'>('gmail');

  // Gmail OTP Reset state (strict 3-step flow: Send → Verify Code → New Password)
  const [gmailIdentifier, setGmailIdentifier] = useState('');
  const [gmailChallengeToken, setGmailChallengeToken] = useState<string | null>(null);
  const [gmailResetToken, setGmailResetToken] = useState<string | null>(null);
  const [gmailVerifiedUsername, setGmailVerifiedUsername] = useState<string | null>(null);
  const [gmailMaskedHint, setGmailMaskedHint] = useState<string | null>(null);
  const [gmailOtpCode, setGmailOtpCode] = useState('');
  const [gmailNewPassword, setGmailNewPassword] = useState('');
  const [gmailConfirmPassword, setGmailConfirmPassword] = useState('');
  const [showGmailPassword, setShowGmailPassword] = useState(false);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);

  // Self-service Reset Password state (Full Name verification)
  const [resetUsername, setResetUsername] = useState('');
  const [resetFullName, setResetFullName] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Register form state
  const [regFullName, setRegFullName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regVocalRange, setRegVocalRange] = useState<TeamMember['vocal_range']>('Alto');
  const [regRoleTitle, setRegRoleTitle] = useState('Worship Team Vocalist');
  const [regInstrument, setRegInstrument] = useState('Vocals');
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<{ checking: boolean; available?: boolean; message?: string }>({ checking: false });

  // Known local members for quick-select
  const [availableMembers, setAvailableMembers] = useState<TeamMember[]>([]);

  useEffect(() => {
    try {
      const mems = StorageService.getMembers();
      setAvailableMembers(mems);
    } catch (e) {
      console.warn('Failed to load local members:', e);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  // Debounced username check for register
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
    }, 350);

    return () => clearTimeout(timer);
  }, [regUsername]);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setDeferredPrompt(null);
        }
      } catch (err) {
        console.warn('PWA install error:', err);
        setShowInstallHelp(true);
      }
    } else {
      setShowInstallHelp(true);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginSuccess(null);
    setLoginLoading(true);

    try {
      const res = await loginUser(loginUsername, loginPassword);
      if (!res.success) {
        setLoginError(res.error || 'Login failed. Please check your username and password.');
      }
    } catch (err: any) {
      setLoginError(err.message || 'An unexpected error occurred during login.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSendGmailCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setGmailError(null);
    setGmailBusy(true);
    try {
      const res = await requestGmailResetCode(gmailIdentifier);
      if (res.success && res.challengeToken) {
        setGmailChallengeToken(res.challengeToken);
        setGmailResetToken(null);
        setGmailVerifiedUsername(res.username || null);
        setGmailMaskedHint(res.maskedEmail || 'your email');
        setGmailOtpCode('');
        setGmailNewPassword('');
        setGmailConfirmPassword('');
      } else {
        setGmailError(res.error || 'Could not send verification code to your email.');
      }
    } catch (err: any) {
      setGmailError(err.message || 'Failed to send verification code.');
    } finally {
      setGmailBusy(false);
    }
  };

  const handleVerifyGmailOtpOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    setGmailError(null);
    if (!gmailChallengeToken) return;

    setGmailBusy(true);
    try {
      const res = await verifyGmailOtpOnly({
        challengeToken: gmailChallengeToken,
        otp: gmailOtpCode
      });

      if (res.success && res.resetToken) {
        setGmailResetToken(res.resetToken);
        setGmailVerifiedUsername(res.username || gmailVerifiedUsername);
        setGmailChallengeToken(null);
        setGmailOtpCode('');
      } else {
        setGmailError(res.error || 'Invalid or expired 6-digit code.');
      }
    } catch (err: any) {
      setGmailError(err.message || 'Code verification failed.');
    } finally {
      setGmailBusy(false);
    }
  };

  const handleSaveGmailNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setGmailError(null);
    if (!gmailResetToken) return;

    if (gmailNewPassword !== gmailConfirmPassword) {
      setGmailError('Passwords do not match. Please ensure both fields are identical.');
      return;
    }

    setGmailBusy(true);
    try {
      const res = await verifyGmailResetCode({
        resetToken: gmailResetToken,
        newPassword: gmailNewPassword
      });

      if (res.success) {
        const cleanUser = (res.username || gmailVerifiedUsername || gmailIdentifier)
          .trim()
          .toLowerCase()
          .replace(/^@/, '');
        if (!cleanUser.includes('@')) {
          setLoginUsername(cleanUser);
        }
        setLoginPassword('');
        setLoginError(null);
        setLoginSuccess(
          `Password verified via email and updated${res.username ? ` for @${res.username}` : ''}! Sign in below.`
        );
        setGmailChallengeToken(null);
        setGmailResetToken(null);
        setGmailVerifiedUsername(null);
        setGmailOtpCode('');
        setGmailNewPassword('');
        setGmailConfirmPassword('');
        setViewMode('login');
      } else {
        setGmailError(res.error || 'Verification session expired. Please request a new code.');
      }
    } catch (err: any) {
      setGmailError(err.message || 'Could not update password.');
    } finally {
      setGmailBusy(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);

    if (resetNewPassword !== resetConfirmPassword) {
      setResetError('Passwords do not match. Please ensure both fields are identical.');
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
        setLoginSuccess(`Password updated for @${cleanUser}! You can now sign in with your new password.`);
        setResetNewPassword('');
        setResetConfirmPassword('');
        setViewMode('login');
      } else {
        setResetError(res.error || 'Could not reset password.');
      }
    } catch (err: any) {
      setResetError(err.message || 'An unexpected error occurred.');
    } finally {
      setResetLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setRegSuccess(null);

    if (regPassword !== regConfirmPassword) {
      setRegError('Passwords do not match. Please verify that both passwords are identical.');
      return;
    }

    setRegLoading(true);
    try {
      const res = await registerUser({
        username: regUsername,
        fullName: regFullName,
        password: regPassword,
        email: regEmail,
        roleTitle: regRoleTitle,
        vocalRange: regVocalRange,
        instrument: regInstrument
      });

      if (res.success) {
        setRegSuccess(`Welcome @${regUsername}! Logging you in...`);
      } else {
        setRegError(res.error || 'Failed to create account.');
      }
    } catch (err: any) {
      setRegError(err.message || 'Registration failed.');
    } finally {
      setRegLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#100E0B] flex items-center justify-center p-0 sm:p-4 selection:bg-[#E5AF45]/30">
      {/* Mobile viewport container matching reference layout */}
      <div className="w-full sm:max-w-[430px] min-h-screen sm:min-h-[860px] sm:max-h-[96vh] bg-[#181510] text-[#FFF5E6] sm:rounded-[38px] shadow-2xl border-0 sm:border sm:border-[#393027] flex flex-col justify-between relative overflow-y-auto overflow-x-hidden animate-fade-in">
        
        {/* Organic curved waves overlay at top */}
        <div className="absolute top-0 left-0 right-0 h-64 pointer-events-none opacity-20 overflow-hidden">
          <svg
            viewBox="0 0 430 260"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full object-cover"
            preserveAspectRatio="none"
          >
            <path
              d="M-20,40 C80,90 140,-10 260,60 C360,120 400,30 460,80 L460,-20 L-20,-20 Z"
              fill="#E5AF45"
            />
            <path
              d="M-30,120 C60,170 170,80 290,140 C380,190 420,110 470,160 L470,-20 L-30,-20 Z"
              fill="#29231C"
              opacity="0.6"
            />
          </svg>
        </div>

        {/* ============================================================ */}
        {/* VIEW MODE: LANDING (Exact Match to Mockup) */}
        {/* ============================================================ */}
        {viewMode === 'landing' && (
          <div className="flex-1 flex flex-col justify-between relative z-10">
            {/* Top Content Block */}
            <div className="px-6 pt-7 sm:pt-9 pb-2 flex flex-col items-center text-center">
              {/* Circular Worship Team Emblem */}
              <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-full overflow-hidden flex items-center justify-center transition-transform duration-300 hover:scale-105 border-2 border-[#E5AF45]/60 ring-2 ring-[#E5AF45]/20 shadow-xl bg-white p-0">
                <img
                  src="/images/worship_team_profile.png"
                  alt="Beholding Jesus Worship Team"
                  className="w-full h-full object-cover rounded-full"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/apple-touch-icon.png';
                  }}
                />
              </div>

              {/* Title & Subtitle */}
              <h1 className="font-serif text-[29px] sm:text-[33px] text-[#FFF5E6] font-normal tracking-tight leading-[1.14] mt-3 sm:mt-4">
                Worship Together.<br />
                Anywhere, Anytime.
              </h1>

              <p className="text-[#B8ADA0] text-[13px] sm:text-[14px] max-w-[280px] sm:max-w-[300px] mx-auto leading-relaxed mt-2 font-normal">
                Join our worship community, access songs, and be part of something greater.
              </p>

              {/* Action Buttons & Triad */}
              <div className="flex flex-col items-center w-full max-w-[315px] mx-auto mt-4 sm:mt-5">
                {/* Login Button */}
                <button
                  type="button"
                  onClick={() => setViewMode('login')}
                  className="w-full py-3.5 px-6 rounded-full bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] active:scale-[0.98] text-[#100E0B] font-black text-sm tracking-wide flex items-center justify-center gap-2 shadow-[0_4px_18px_rgba(229,175,69,0.3)] transition-all cursor-pointer group"
                >
                  <span>Login</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </button>

                {/* Register Button */}
                <button
                  type="button"
                  onClick={() => setViewMode('register')}
                  className="w-full py-3.5 px-6 rounded-full bg-[#211C17] hover:bg-[#29231C] active:scale-[0.98] text-[#FFF5E6] border border-[#393027] hover:border-[#E5AF45]/40 font-bold text-sm tracking-wide flex items-center justify-center gap-2 shadow-sm transition-all mt-2.5 cursor-pointer group"
                >
                  <span>Register</span>
                  <ArrowRight className="w-4 h-4 text-[#E5AF45] group-hover:translate-x-1 transition-transform" />
                </button>

                {/* Divider: Get the App */}
                <div className="w-full flex items-center gap-3 my-3.5 sm:my-4">
                  <div className="flex-1 h-[1px] bg-[#393027]" />
                  <span className="text-[11px] sm:text-xs text-[#B8ADA0] font-medium tracking-wide">
                    Get the App
                  </span>
                  <div className="flex-1 h-[1px] bg-[#393027]" />
                </div>

                {/* Install App Button */}
                <button
                  type="button"
                  onClick={handleInstallClick}
                  className="w-full py-3.5 px-6 rounded-full bg-[#211C17] hover:bg-[#29231C] active:scale-[0.98] text-[#E5AF45] hover:text-[#FFC85C] border border-[#E5AF45]/40 hover:border-[#E5AF45] font-bold text-sm tracking-wide flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  <span>Install App</span>
                </button>

                {/* Triad Features (Music, Community, Inspired) */}
                <div className="w-full grid grid-cols-3 divide-x divide-[#393027] mt-4 text-center">
                  <div className="flex flex-col items-center justify-center px-1">
                    <Music2 className="w-5 h-5 text-[#E5AF45] stroke-[1.6]" />
                    <span className="text-[10px] sm:text-[11px] text-[#FFF5E6] font-medium leading-tight mt-1.5">
                      Worship<br />Music
                    </span>
                  </div>
                  <div className="flex flex-col items-center justify-center px-1">
                    <Users className="w-5 h-5 text-[#E5AF45] stroke-[1.6]" />
                    <span className="text-[10px] sm:text-[11px] text-[#FFF5E6] font-medium leading-tight mt-1.5">
                      Community
                    </span>
                  </div>
                  <div className="flex flex-col items-center justify-center px-1">
                    <Heart className="w-5 h-5 text-[#E5AF45] stroke-[1.6]" />
                    <span className="text-[10px] sm:text-[11px] text-[#FFF5E6] font-medium leading-tight mt-1.5">
                      Be Inspired
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Worship Silhouette with Golden Cross */}
            <div className="w-full relative mt-auto block leading-none">
              <div className="absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-[#181510] via-[#181510]/60 to-transparent pointer-events-none" />
              <img
                src="/images/gateway_cross_silhouette.png"
                alt="Worship Congregation Facing Cross"
                className="w-full h-[180px] sm:h-[210px] object-cover object-top block"
              />
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW MODE: LOGIN */}
        {/* ============================================================ */}
        {viewMode === 'login' && (
          <div className="flex-1 flex flex-col justify-between relative z-10 px-6 pt-6 pb-6 animate-slide-up">
            <div>
              {/* Back button */}
              <button
                type="button"
                onClick={() => setViewMode('landing')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B8ADA0] hover:text-[#FFF5E6] bg-[#29231C] px-3 py-1.5 rounded-full border border-[#393027] shadow-sm transition-all active:scale-95 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>

              {/* Header */}
              <div className="flex items-center gap-3 mt-4 mb-4">
                <div className="w-12 h-12 rounded-2xl bg-[#100E0B] border border-[#E5AF45]/40 p-1 shadow-sm shrink-0 overflow-hidden">
                  <img
                    src="/images/worship_team_profile.png"
                    alt="Emblem"
                    className="w-full h-full object-cover rounded-xl"
                  />
                </div>
                <div>
                  <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#FFF5E6] leading-tight">
                    Sign In
                  </h2>
                  <p className="text-xs text-[#B8ADA0] font-medium">
                    Beholding Jesus Worship Team Portal
                  </p>
                </div>
              </div>

              {/* Login Form */}
              <form onSubmit={handleLoginSubmit} className="space-y-3.5 mt-2">
                {loginError && (
                  <div className="p-3 rounded-2xl bg-red-950/40 border border-[#E57373]/30 text-[#E57373] text-xs flex items-start gap-2 animate-fade-in">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E57373]" />
                    <span>{loginError}</span>
                  </div>
                )}

                {loginSuccess && (
                  <div className="p-3 rounded-2xl bg-emerald-950/40 border border-[#79BB8B]/30 text-[#79BB8B] text-xs flex items-start gap-2 animate-fade-in">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#79BB8B]" />
                    <span>{loginSuccess}</span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                    Username
                  </label>
                  <div className="relative">
                    <AtSign className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                      placeholder="e.g. mikoworship or anjelo"
                      autoComplete="username"
                      className="w-full text-xs pl-10 pr-3 py-3 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm font-medium"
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
                        setGmailIdentifier(loginUsername);
                        setResetError(null);
                        setGmailError(null);
                        setViewMode('reset');
                      }}
                      className="text-[11px] font-bold text-[#E5AF45] hover:text-[#FFC85C] transition-colors cursor-pointer"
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
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className="w-full text-xs pl-10 pr-10 py-3 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm font-medium"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword(!showLoginPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#B8ADA0] hover:text-[#FFF5E6] cursor-pointer"
                    >
                      {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loginLoading || !loginUsername.trim() || !loginPassword.trim()}
                  className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] font-black text-sm tracking-wide flex items-center justify-center gap-2 shadow-[0_4px_18px_rgba(229,175,69,0.3)] transition-all active:scale-[0.98] disabled:opacity-40 cursor-pointer mt-2"
                >
                  {loginLoading ? (
                    <span>Signing In...</span>
                  ) : (
                    <>
                      <span>Sign In & Enter App</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Bottom Switch Link */}
            <div className="text-center pt-4">
              <p className="text-xs text-[#B8ADA0]">
                Don't have an account yet?{' '}
                <button
                  type="button"
                  onClick={() => setViewMode('register')}
                  className="font-bold text-[#E5AF45] underline underline-offset-2 hover:text-[#FFC85C] cursor-pointer"
                >
                  Register here
                </button>
              </p>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW MODE: SELF-SERVICE RESET PASSWORD */}
        {/* ============================================================ */}
        {viewMode === 'reset' && (
          <div className="flex-1 flex flex-col justify-between relative z-10 px-6 pt-6 pb-6 animate-slide-up">
            <div>
              {/* Back button */}
              <button
                type="button"
                onClick={() => {
                  setGmailChallengeToken(null);
                  setGmailResetToken(null);
                  setGmailVerifiedUsername(null);
                  setGmailOtpCode('');
                  setGmailNewPassword('');
                  setGmailConfirmPassword('');
                  setGmailError(null);
                  setViewMode('login');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B8ADA0] hover:text-[#FFF5E6] bg-[#29231C] px-3 py-1.5 rounded-full border border-[#393027] shadow-sm transition-all active:scale-95 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Sign In</span>
              </button>

              {/* Header */}
              <div className="flex items-center gap-3 mt-4 mb-3">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#29231C] to-[#100E0B] border border-[#E5AF45]/50 flex items-center justify-center shadow-sm shrink-0">
                  <KeyRound className="w-5 h-5 text-[#E5AF45]" />
                </div>
                <div>
                  <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#FFF5E6] leading-tight">
                    Reset Password
                  </h2>
                  <p className="text-xs text-[#B8ADA0] font-medium">
                    Choose Email 6-digit code or Full Name verification
                  </p>
                </div>
              </div>

              {/* Recovery Method Switcher: Email Code vs Full Name */}
              <div className="flex items-center bg-[#211C17] p-1 rounded-2xl mb-3.5 border border-[#393027] gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setResetMethod('gmail');
                    setGmailError(null);
                  }}
                  className={`flex-1 py-2 px-2.5 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    resetMethod === 'gmail'
                      ? 'bg-[#E5AF45] text-[#100E0B] shadow-xs'
                      : 'text-[#B8ADA0] hover:text-[#FFF5E6]'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetMethod('name');
                    setResetError(null);
                  }}
                  className={`flex-1 py-2 px-2.5 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    resetMethod === 'name'
                      ? 'bg-[#E5AF45] text-[#100E0B] shadow-xs'
                      : 'text-[#B8ADA0] hover:text-[#FFF5E6]'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Verify Full Name</span>
                </button>
              </div>

              {/* METHOD A: GMAIL 6-DIGIT CODE (STRICT 3-STEP FLOW) */}
              {resetMethod === 'gmail' && (
                <>
                  {/* Step Progress Pills */}
                  {(() => {
                    const step = gmailResetToken ? 3 : gmailChallengeToken ? 2 : 1;
                    return (
                      <div className="grid grid-cols-3 gap-1.5 mb-3.5 text-[10px] font-bold">
                        {[
                          { n: 1, label: 'Send Code' },
                          { n: 2, label: 'Verify Code' },
                          { n: 3, label: 'New Password' }
                        ].map((s) => (
                          <div
                            key={s.n}
                            className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-xl border transition-all ${
                              step === s.n
                                ? 'bg-[#E5AF45]/20 border-[#E5AF45] text-[#FFC85C]'
                                : step > s.n
                                ? 'bg-emerald-950/35 border-[#79BB8B]/40 text-[#79BB8B]'
                                : 'bg-[#211C17] border-[#393027] text-[#B8ADA0]/70'
                            }`}
                          >
                            <span>{step > s.n ? '✓' : `${s.n}.`}</span>
                            <span className="truncate">{s.label}</span>
                          </div>
                        ))}
                      </div>
                    );
                  })()}

                  {/* STEP 1: Enter Username or Linked Email */}
                  {!gmailChallengeToken && !gmailResetToken && (
                    <form onSubmit={handleSendGmailCode} className="space-y-3.5">
                      <div className="p-3 rounded-2xl bg-[#211C17] border border-[#E5AF45]/25 text-[11px] text-[#B8ADA0] leading-relaxed">
                        Enter your <strong className="text-[#FFF5E6]">@username</strong> or linked <strong className="text-[#FFF5E6]">email (Gmail, Yahoo, Outlook, etc.)</strong> and we'll send you a 6-digit recovery code.
                      </div>

                      {gmailError && (
                        <div className="p-3 rounded-2xl bg-red-950/40 border border-[#E57373]/30 text-[#E57373] text-xs flex items-start gap-2 animate-fade-in">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E57373]" />
                          <span>{gmailError}</span>
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                          Username or Recovery Email *
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            required
                            value={gmailIdentifier}
                            onChange={(e) => setGmailIdentifier(e.target.value.trim())}
                            placeholder="e.g. mikoworship or you@gmail.com / @yahoo.com"
                            className="w-full text-xs pl-10 pr-3 py-3 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm font-medium"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={gmailBusy || !gmailIdentifier.trim()}
                        className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] font-black text-sm tracking-wide flex items-center justify-center gap-2 shadow-[0_4px_18px_rgba(229,175,69,0.3)] transition-all active:scale-[0.98] disabled:opacity-40 cursor-pointer"
                      >
                        <Mail className="w-4 h-4" />
                        <span>{gmailBusy ? 'Sending 6-Digit Code...' : 'Send 6-Digit Code to Email'}</span>
                      </button>
                    </form>
                  )}

                  {/* STEP 2: Verify 6-Digit Code ONLY (New Password fields stay hidden until verified) */}
                  {gmailChallengeToken && !gmailResetToken && (
                    <form onSubmit={handleVerifyGmailOtpOnly} className="space-y-3.5 animate-fade-in">
                      <div className="p-3 rounded-2xl bg-emerald-950/40 border border-[#79BB8B]/35 text-[#79BB8B] text-xs flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>
                            Sent 6-digit code to <strong>{gmailMaskedHint}</strong>. Verify it first to unlock password reset.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setGmailChallengeToken(null);
                            setGmailOtpCode('');
                            setGmailError(null);
                          }}
                          className="text-[11px] font-bold underline shrink-0 cursor-pointer text-[#FFC85C]"
                        >
                          Change
                        </button>
                      </div>

                      {gmailError && (
                        <div className="p-3 rounded-2xl bg-red-950/40 border border-[#E57373]/30 text-[#E57373] text-xs flex items-start gap-2 animate-fade-in">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E57373]" />
                          <span>{gmailError}</span>
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                          Enter 6-Digit Code from Email *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          required
                          autoFocus
                          value={gmailOtpCode}
                          onChange={(e) => setGmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="000000"
                          className="w-full text-center font-mono text-xl tracking-[0.5em] font-black py-3 rounded-2xl border border-[#E5AF45]/60 bg-[#211C17] text-[#FFC85C] focus:outline-none focus:border-[#FFC85C]"
                        />
                        <p className="text-[11px] text-[#B8ADA0] text-center mt-1.5">
                          Code expires in 10 minutes. Check Spam if you don't see it.
                        </p>
                      </div>

                      <button
                        type="submit"
                        disabled={gmailBusy || gmailOtpCode.length !== 6}
                        className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] font-black text-sm tracking-wide flex items-center justify-center gap-2 shadow-[0_4px_18px_rgba(229,175,69,0.3)] transition-all active:scale-[0.98] disabled:opacity-40 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{gmailBusy ? 'Verifying Code...' : 'Verify Code'}</span>
                      </button>
                    </form>
                  )}

                  {/* STEP 3: Create New Password (ONLY shown after server verifies the 6-digit code) */}
                  {gmailResetToken && (
                    <form onSubmit={handleSaveGmailNewPassword} className="space-y-3 animate-fade-in">
                      <div className="p-3 rounded-2xl bg-emerald-950/40 border border-[#79BB8B]/35 text-[#79BB8B] text-xs flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          Code verified{gmailVerifiedUsername ? <> for <strong>@{gmailVerifiedUsername}</strong></> : ''}! Create your new password below.
                        </span>
                      </div>

                      {gmailError && (
                        <div className="p-3 rounded-2xl bg-red-950/40 border border-[#E57373]/30 text-[#E57373] text-xs flex items-start gap-2 animate-fade-in">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E57373]" />
                          <span>{gmailError}</span>
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                          New Password * (min 6 characters)
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type={showGmailPassword ? 'text' : 'password'}
                            required
                            autoFocus
                            autoComplete="new-password"
                            value={gmailNewPassword}
                            onChange={(e) => setGmailNewPassword(e.target.value)}
                            placeholder="Enter new password"
                            className="w-full text-xs pl-10 pr-10 py-2.5 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowGmailPassword(!showGmailPassword)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#B8ADA0] hover:text-[#FFF5E6] cursor-pointer"
                          >
                            {showGmailPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
                            type={showGmailPassword ? 'text' : 'password'}
                            required
                            autoComplete="new-password"
                            value={gmailConfirmPassword}
                            onChange={(e) => setGmailConfirmPassword(e.target.value)}
                            placeholder="Re-type new password"
                            className={`w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border bg-[#211C17] text-[#FFF5E6] focus:outline-none ${
                              gmailConfirmPassword && gmailNewPassword !== gmailConfirmPassword
                                ? 'border-[#E57373]'
                                : gmailConfirmPassword && gmailNewPassword === gmailConfirmPassword
                                ? 'border-[#79BB8B]'
                                : 'border-[#393027] focus:border-[#E5AF45]'
                            }`}
                          />
                        </div>
                        {gmailConfirmPassword && gmailNewPassword !== gmailConfirmPassword && (
                          <p className="text-[11px] text-[#E57373] font-semibold flex items-center gap-1.5 mt-1.5 px-0.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Passwords do not match.</span>
                          </p>
                        )}
                        {gmailConfirmPassword && gmailNewPassword === gmailConfirmPassword && gmailNewPassword.length >= 6 && (
                          <p className="text-[11px] text-[#79BB8B] font-semibold flex items-center gap-1.5 mt-1.5 px-0.5">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Passwords match</span>
                          </p>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={
                          gmailBusy ||
                          gmailNewPassword.length < 6 ||
                          gmailNewPassword !== gmailConfirmPassword
                        }
                        className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] font-black text-sm tracking-wide flex items-center justify-center gap-2 shadow-[0_4px_18px_rgba(229,175,69,0.3)] transition-all active:scale-[0.98] disabled:opacity-40 cursor-pointer mt-1"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>{gmailBusy ? 'Saving Password...' : 'Save New Password'}</span>
                      </button>
                    </form>
                  )}
                </>
              )}

              {/* METHOD B: VERIFY FULL NAME */}
              {resetMethod === 'name' && (
                <>
                  {/* Helpful Guide Pill */}
                  <div className="mb-3.5 p-3 rounded-2xl bg-[#211C17] border border-[#E5AF45]/25 text-[11px] text-[#B8ADA0] leading-relaxed">
                    Enter your <strong className="text-[#FFF5E6]">@username</strong> and exact <strong className="text-[#FFF5E6]">registered full name</strong>. You can also ask a Ministry Admin to reset it from the Admin Panel.
                  </div>

                  <form onSubmit={handleResetSubmit} className="space-y-3">
                {resetError && (
                  <div className="p-3 rounded-2xl bg-red-950/40 border border-[#E57373]/30 text-[#E57373] text-xs flex items-start gap-2 animate-fade-in">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E57373]" />
                    <span>{resetError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                    Your Username *
                  </label>
                  <div className="relative">
                    <AtSign className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={resetUsername}
                      onChange={(e) => setResetUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                      placeholder="e.g. mikoworship"
                      autoComplete="username"
                      className="w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm font-medium"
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
                      className="w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm font-medium"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#B8ADA0] mb-1">
                    New Password * (min 6 characters)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showResetPassword ? 'text' : 'password'}
                      required
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      autoComplete="new-password"
                      className="w-full text-xs pl-10 pr-10 py-2.5 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm font-medium"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword(!showResetPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#B8ADA0] hover:text-[#FFF5E6] cursor-pointer"
                    >
                      {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
                      type={showResetPassword ? 'text' : 'password'}
                      required
                      value={resetConfirmPassword}
                      onChange={(e) => setResetConfirmPassword(e.target.value)}
                      placeholder="Re-type new password"
                      autoComplete="new-password"
                      className={`w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border bg-[#211C17] text-[#FFF5E6] focus:outline-none shadow-sm font-medium transition-colors ${
                        resetConfirmPassword && resetNewPassword !== resetConfirmPassword
                          ? 'border-[#E57373] focus:border-[#E57373]'
                          : resetConfirmPassword && resetNewPassword === resetConfirmPassword
                          ? 'border-[#79BB8B] focus:border-[#79BB8B]'
                          : 'border-[#393027] focus:border-[#E5AF45]'
                      }`}
                    />
                  </div>

                  {resetConfirmPassword && resetNewPassword !== resetConfirmPassword && (
                    <p className="text-[11px] text-[#E57373] font-semibold flex items-center gap-1.5 mt-1.5 px-0.5 animate-fade-in">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#E57373]" />
                      <span>Passwords do not match.</span>
                    </p>
                  )}
                  {resetConfirmPassword && resetNewPassword === resetConfirmPassword && resetNewPassword.length >= 6 && (
                    <p className="text-[11px] text-[#79BB8B] font-semibold flex items-center gap-1.5 mt-1.5 px-0.5 animate-fade-in">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#79BB8B]" />
                      <span>Passwords match</span>
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={
                    resetLoading ||
                    !resetUsername.trim() ||
                    !resetFullName.trim() ||
                    resetNewPassword.length < 6 ||
                    resetNewPassword !== resetConfirmPassword
                  }
                  className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] font-black text-sm tracking-wide flex items-center justify-center gap-2 shadow-[0_4px_18px_rgba(229,175,69,0.3)] transition-all active:scale-[0.98] disabled:opacity-40 cursor-pointer mt-2"
                >
                    {resetLoading ? (
                      <span>Updating Password...</span>
                    ) : (
                      <>
                        <KeyRound className="w-4 h-4" />
                        <span>Save New Password</span>
                      </>
                    )}
                  </button>
                </form>
                </>
              )}
            </div>

            <div className="text-center pt-4">
              <p className="text-xs text-[#B8ADA0]">
                Remembered your password?{' '}
                <button
                  type="button"
                  onClick={() => setViewMode('login')}
                  className="font-bold text-[#E5AF45] underline underline-offset-2 hover:text-[#FFC85C] cursor-pointer"
                >
                  Sign In
                </button>
              </p>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW MODE: REGISTER */}
        {/* ============================================================ */}
        {viewMode === 'register' && (
          <div className="flex-1 flex flex-col justify-between relative z-10 px-6 pt-6 pb-6 animate-slide-up">
            <div>
              {/* Back button */}
              <button
                type="button"
                onClick={() => setViewMode('landing')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B8ADA0] hover:text-[#FFF5E6] bg-[#29231C] px-3 py-1.5 rounded-full border border-[#393027] shadow-sm transition-all active:scale-95 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>

              {/* Header */}
              <div className="flex items-center gap-3 mt-3 mb-3">
                <div className="w-11 h-11 rounded-2xl bg-[#100E0B] border border-[#E5AF45]/40 p-1 shadow-sm shrink-0 overflow-hidden">
                  <img
                    src="/images/worship_team_profile.png"
                    alt="Emblem"
                    className="w-full h-full object-cover rounded-xl"
                  />
                </div>
                <div>
                  <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#FFF5E6] leading-tight">
                    Create Account
                  </h2>
                  <p className="text-[11px] text-[#B8ADA0] font-medium">
                    Join Beholding Jesus Worship Ministry
                  </p>
                </div>
              </div>

              {/* Register Form */}
              <form onSubmit={handleRegisterSubmit} className="space-y-2.5">
                {regError && (
                  <div className="p-2.5 rounded-2xl bg-red-950/40 border border-[#E57373]/30 text-[#E57373] text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E57373]" />
                    <span>{regError}</span>
                  </div>
                )}

                {regSuccess && (
                  <div className="p-2.5 rounded-2xl bg-emerald-950/40 border border-[#79BB8B]/30 text-[#79BB8B] text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-[#79BB8B]" />
                    <span>{regSuccess}</span>
                  </div>
                )}

                {/* Full Name */}
                <div>
                  <label className="block text-[11px] font-bold text-[#B8ADA0] mb-0.5">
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
                      className="w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm font-medium"
                    />
                  </div>
                </div>

                {/* Username */}
                <div>
                  <div className="flex items-center justify-between mb-0.5">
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
                      placeholder="e.g. mikoworship"
                      className="w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm font-medium"
                    />
                  </div>
                </div>

                {/* Recovery Email (Optional / Recommended) */}
                <div>
                  <label className="block text-[11px] font-bold text-[#B8ADA0] mb-0.5">
                    Recovery Email <span className="text-[#E5AF45] font-medium">(Gmail, Yahoo, Outlook, etc.)</span>
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#B8ADA0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="e.g. name@gmail.com or name@yahoo.com"
                      autoComplete="email"
                      className="w-full text-xs pl-10 pr-3 py-2.5 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm font-medium"
                    />
                  </div>
                </div>

                {/* Ministry Role & Conditional Vocal Range */}
                {(() => {
                  const isVocalRole = isVocalRoleTitle(regRoleTitle);
                  return (
                    <div className={isVocalRole ? "grid grid-cols-2 gap-2" : "space-y-1"}>
                      <div>
                        <label className="block text-[11px] font-bold text-[#B8ADA0] mb-0.5">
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
                          className="w-full text-xs px-2.5 py-2.5 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm cursor-pointer font-medium"
                        >
                          {MINISTRY_ROLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value} className="bg-[#211C17] text-[#FFF5E6]">
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {isVocalRole && (
                        <div>
                          <label className="block text-[11px] font-bold text-[#B8ADA0] mb-0.5">
                            Vocal Range
                          </label>
                          <select
                            value={regVocalRange}
                            onChange={(e) => setRegVocalRange(e.target.value as any)}
                            className="w-full text-xs px-2.5 py-2.5 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm cursor-pointer font-medium"
                          >
                            {VOCAL_RANGES.map((range) => (
                              <option key={range} value={range} className="bg-[#211C17] text-[#FFF5E6]">
                                {range}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Password & Confirm */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-[#B8ADA0] mb-0.5">
                      Password *
                    </label>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-[#B8ADA0] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="min 6 chars"
                        className="w-full text-xs pl-8 pr-2 py-2.5 rounded-2xl border border-[#393027] bg-[#211C17] text-[#FFF5E6] focus:outline-none focus:border-[#E5AF45] shadow-sm font-medium"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#B8ADA0] mb-0.5">
                      Confirm Password *
                    </label>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-[#B8ADA0] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        placeholder="re-type"
                        className={`w-full text-xs pl-8 pr-2 py-2.5 rounded-2xl border bg-[#211C17] text-[#FFF5E6] focus:outline-none shadow-sm font-medium transition-colors ${
                          regConfirmPassword && regPassword !== regConfirmPassword
                            ? 'border-[#E57373] focus:border-[#E57373]'
                            : regConfirmPassword && regPassword === regConfirmPassword
                            ? 'border-[#79BB8B] focus:border-[#79BB8B]'
                            : 'border-[#393027] focus:border-[#E5AF45]'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                {/* Password Validation Feedback */}
                {regConfirmPassword && regPassword !== regConfirmPassword && (
                  <p className="text-[11px] text-[#E57373] font-semibold flex items-center gap-1.5 mt-0.5 px-1 animate-fade-in">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#E57373]" />
                    <span>Passwords do not match. Please ensure both fields are identical.</span>
                  </p>
                )}
                {regConfirmPassword && regPassword === regConfirmPassword && regPassword.length >= 6 && (
                  <p className="text-[11px] text-[#79BB8B] font-semibold flex items-center gap-1.5 mt-0.5 px-1 animate-fade-in">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#79BB8B]" />
                    <span>Passwords match</span>
                  </p>
                )}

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
                  className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#E5AF45] to-[#D69F35] hover:from-[#FFC85C] hover:to-[#E5AF45] text-[#100E0B] font-black text-sm tracking-wide flex items-center justify-center gap-2 shadow-[0_4px_18px_rgba(229,175,69,0.3)] transition-all active:scale-[0.98] disabled:opacity-40 cursor-pointer mt-3"
                >
                  {regLoading ? (
                    <span>Creating Account...</span>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-[#100E0B]" />
                      <span>Create Account & Enter</span>
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Bottom Switch Link */}
            <div className="text-center pt-3">
              <p className="text-xs text-[#B8ADA0]">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => setViewMode('login')}
                  className="font-bold text-[#E5AF45] underline underline-offset-2 hover:text-[#FFC85C] cursor-pointer"
                >
                  Sign In
                </button>
              </p>
            </div>
          </div>
        )}

        {/* Install Help Bottom Sheet Modal */}
        {showInstallHelp && (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4 animate-fade-in"
            onClick={() => setShowInstallHelp(false)}
          >
            <div
              className="bg-[#211C17] rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-[#393027] animate-slide-up text-[#FFF5E6]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#393027]">
                <div className="flex items-center gap-2">
                  <Download className="w-5 h-5 text-[#E5AF45]" />
                  <h3 className="text-sm font-bold text-[#FFF5E6]">
                    Install Worship Team App
                  </h3>
                </div>
                <button
                  onClick={() => setShowInstallHelp(false)}
                  className="p-1 rounded-full text-[#B8ADA0] hover:text-[#FFF5E6] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="py-4 space-y-3 text-xs text-[#B8ADA0]">
                <div className="p-3 rounded-2xl bg-[#181510] border border-[#393027]">
                  <p className="font-bold text-[#FFF5E6] mb-1 flex items-center gap-1.5">
                    <span>📱 iPhone / iPad (Safari)</span>
                  </p>
                  <p className="leading-relaxed">
                    1. Tap the <strong>Share</strong> button (square with arrow up at the bottom).<br />
                    2. Scroll down and tap <strong>"Add to Home Screen"</strong>.<br />
                    3. Tap <strong>"Add"</strong> in the top right.
                  </p>
                </div>

                <div className="p-3 rounded-2xl bg-[#181510] border border-[#393027]">
                  <p className="font-bold text-[#FFF5E6] mb-1 flex items-center gap-1.5">
                    <span>🤖 Android / Chrome / PC</span>
                  </p>
                  <p className="leading-relaxed">
                    Tap the <strong>Menu (⋮)</strong> in your browser and select <strong>"Install app"</strong> or <strong>"Add to Home screen"</strong>.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowInstallHelp(false)}
                className="w-full py-2.5 rounded-2xl bg-[#E5AF45] hover:bg-[#FFC85C] text-[#100E0B] text-xs font-bold transition-colors cursor-pointer shadow-sm"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
