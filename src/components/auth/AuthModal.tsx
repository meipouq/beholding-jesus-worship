import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  AtSign,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Music2,
  ShieldCheck,
  User,
  UserPlus,
  X,
  type LucideIcon,
} from 'lucide-react';
import { AvatarFrame, Verified } from '../common/RoleIdentity';
import { useWorship } from '../../context/WorshipContext';
import { AuthService } from '../../services/auth';
import type { TeamMember } from '../../types';
import {
  MINISTRY_ROLE_OPTIONS,
  VOCAL_RANGES,
  deriveInstrumentForRole,
  isVocalRoleTitle,
} from '../../utils/teamRoles';
import './profile.css';

const titles = {
  profile: 'My profile',
  login: 'Switch account',
  register: 'Create account',
  change: 'Change password',
  recovery_email: 'Recovery email',
  reset: 'Reset password',
};
type Page = keyof typeof titles;
type FormPage = Exclude<Page, 'profile'>;

export function AuthModal() {
  const { isAuthModalOpen } = useWorship();
  // Unmount on close so passwords and visibility toggles never survive reopening.
  return isAuthModalOpen ? <ProfileDialog /> : null;
}

function ProfileDialog() {
  const {
    currentUser,
    isAuthenticated,
    isAdmin,
    isSuperAdmin,
    hasAnyAdmin,
    setIsAuthModalOpen,
    setActiveModule,
    logoutUser,
    claimInitialAdmin,
  } = useWorship();
  const [page, setPage] = useState<Page>(isAuthenticated ? 'profile' : 'login');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [switchUsername, setSwitchUsername] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    dialog.current?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [page]);

  const close = () => {
    if (!busy) setIsAuthModalOpen(false);
  };
  const go = (next: Page, message = '') => {
    setNotice(message);
    setPage(next);
  };
  const back = page === 'reset' || !isAuthenticated ? 'login' : 'profile';
  const claim = async () => {
    setBusy(true);
    try {
      const res = await claimInitialAdmin();
      setNotice(res.success ? 'You are now a ministry admin.' : res.error || 'Could not claim admin access.');
    } catch {
      setNotice('Could not claim admin access. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const role = isSuperAdmin ? 'Super Admin' : isAdmin ? 'Admin' : 'Member';
  return (
    <dialog
      ref={dialog}
      className="profile-dialog"
      aria-labelledby="profile-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="profile-body">
        <header>
          {page !== 'profile' && (isAuthenticated || page !== 'login') && (
            <button
              type="button"
              aria-label={'Back to ' + titles[back]}
              disabled={busy}
              onClick={() => go(back)}
            >
              <ArrowLeft />
            </button>
          )}
          <h2 id="profile-title" ref={heading} tabIndex={-1}>
            {page === 'login' && !isAuthenticated ? 'Sign in' : titles[page]}
          </h2>
          <button type="button" aria-label="Close profile" disabled={busy} onClick={close}>
            <X />
          </button>
        </header>
        {page === 'profile' ? (
          <>
            <section className="profile-card" aria-label="Current account">
              <svg className="profile-staff" viewBox="0 0 420 145" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((i) => (
                  <path key={i} d="M-20 82 Q60 18 180 72 T450 4" transform={'translate(0 ' + i * 10 + ')'} />
                ))}
                <Music2 x="329" y="33" width="33" height="33" strokeWidth="1.4" />
                <Music2 x="386" y="4" width="23" height="23" strokeWidth="1.4" />
              </svg>
              <AvatarFrame id={currentUser.id}>
                <div className="profile-photo">
                  {currentUser.name
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join('')
                    .toUpperCase()}
                  {currentUser.avatar?.includes('/') && (
                    <img src={currentUser.avatar} alt="" onError={(e) => (e.currentTarget.hidden = true)} />
                  )}
                </div>
              </AvatarFrame>
              <div>
                <span className="profile-role">{role}</span>
                <h3>
                  {currentUser.name}
                  <Verified id={currentUser.id} />
                </h3>
                {currentUser.username && <p>@{currentUser.username}</p>}
                <small>{currentUser.role_title || 'Worship Team Member'}</small>
              </div>
            </section>
            <div className="profile-caption">Account</div>
            <div className="profile-actions">
              <Action
                icon={Mail}
                title="Recovery email"
                hint={
                  AuthService.isRealRecoveryEmail(currentUser.email)
                    ? currentUser.email
                    : 'Link Gmail, Yahoo, or any email for recovery'
                }
                disabled={busy}
                onClick={() => go('recovery_email')}
              />
              <Action icon={KeyRound} title="Change password" disabled={busy} onClick={() => go('change')} />
              <Action
                icon={ArrowRightLeft}
                title="Switch account"
                disabled={busy}
                onClick={() => go('login')}
              />
              <Action icon={UserPlus} title="Create account" disabled={busy} onClick={() => go('register')} />
            </div>
            {(isAdmin || !hasAnyAdmin) && (
              <>
                <div className="profile-caption">Ministry</div>
                <div className="profile-actions">
                  {isAdmin ? (
                    <Action
                      icon={ShieldCheck}
                      title="Admin panel"
                      hint="Team access and analytics"
                      onClick={() => {
                        setActiveModule('admin');
                        close();
                      }}
                    />
                  ) : (
                    <Action
                      icon={ShieldCheck}
                      title="Claim admin"
                      hint="Set up the first ministry admin"
                      disabled={busy}
                      onClick={claim}
                    />
                  )}
                </div>
              </>
            )}
            {notice && <p role="status">{notice}</p>}
            <button
              type="button"
              className="profile-logout"
              disabled={busy}
              onClick={() => {
                close();
                logoutUser();
              }}
            >
              <LogOut /> Sign out
            </button>
            <footer>
              “God is Spirit, and those who worship Him must worship in spirit and truth.”{' '}
              <span>John 4:24</span>
            </footer>
          </>
        ) : (
          <>
            {notice && (
              <div role="status">
                <CheckCircle2 />
                {notice}
              </div>
            )}
            <AccountForm
              key={page}
              page={page}
              go={go}
              busy={busy}
              setBusy={setBusy}
              switchUsername={switchUsername}
              setSwitchUsername={setSwitchUsername}
            />
          </>
        )}
      </div>
    </dialog>
  );
}

function Action({
  icon: Icon,
  title,
  hint,
  onClick,
  disabled,
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}>
      <Icon />
      <span>
        {title}
        {hint && <small>{hint}</small>}
      </span>
      <ChevronRight />
    </button>
  );
}

function AccountForm({
  page,
  go,
  busy,
  setBusy,
  switchUsername,
  setSwitchUsername,
}: {
  page: FormPage;
  go: (next: Page, message?: string) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
  switchUsername: string;
  setSwitchUsername: (name: string) => void;
}) {
  const {
    currentUser,
    isAuthenticated,
    loginUser,
    registerUser,
    selfResetPassword,
    requestGmailResetCode,
    verifyGmailOtpOnly,
    verifyGmailResetCode,
    updateRecoveryEmail,
    changeOwnPassword,
    setIsAuthModalOpen,
  } = useWorship();
  const [username, setUsername] = useState(page === 'register' ? '' : switchUsername);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(
    page === 'recovery_email' && AuthService.isRealRecoveryEmail(currentUser.email)
      ? currentUser.email
      : ''
  );
  const [resetMethod, setResetMethod] = useState<'gmail' | 'name'>('gmail');
  const [challengeToken, setChallengeToken] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [verifiedUsername, setVerifiedUsername] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [role, setRole] = useState('Worship Team Vocalist');
  const [range, setRange] = useState<TeamMember['vocal_range']>('Alto');
  const [error, setError] = useState('');
  const [availability, setAvailability] = useState<{ available: boolean; message: string }>();
  const registering = page === 'register';
  const login = page === 'login';
  const recoveryOnly = page === 'recovery_email';
  const gmailStep1 = page === 'reset' && resetMethod === 'gmail' && !challengeToken && !resetToken;
  const gmailStep2 = page === 'reset' && resetMethod === 'gmail' && !!challengeToken && !resetToken;
  const gmailStep3 = page === 'reset' && resetMethod === 'gmail' && !!resetToken;
  const nameReset = page === 'reset' && resetMethod === 'name';
  const needsNewPassword = page === 'change' || registering || nameReset || gmailStep3;
  const mismatch = needsNewPassword && confirm.length > 0 && password !== confirm;
  useEffect(() => {
    if (!registering || username.length < 3) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await AuthService.checkUsernameAvailable(username);
        if (!cancelled)
          setAvailability({
            available: res.available,
            message: res.available ? 'Username available' : res.error || 'Username unavailable',
          });
      } catch {
        if (!cancelled)
          setAvailability({ available: false, message: 'Could not check username. Please try again.' });
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, registering]);

  const disabled =
    busy ||
    (recoveryOnly && !AuthService.isRealRecoveryEmail(email)) ||
    (gmailStep1 && !username.trim()) ||
    (gmailStep2 && otp.length !== 6) ||
    (gmailStep3 && (password.length < 6 || password !== confirm)) ||
    (nameReset && (!username.trim() || !name.trim() || password.length < 6 || password !== confirm)) ||
    (login && (!username.trim() || !password.trim())) ||
    (registering &&
      (!username.trim() ||
        !name.trim() ||
        availability?.available === false ||
        password.length < 6 ||
        password !== confirm)) ||
    (page === 'change' && (!current || password.length < 6 || password !== confirm));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    setBusy(true);
    setError('');
    try {
      if (recoveryOnly) {
        const res = await updateRecoveryEmail(email);
        if (res.success) go('profile', 'Recovery email linked (' + res.email + ').');
        else setError(res.error || 'Could not save recovery email.');
      } else if (gmailStep1) {
        const res = await requestGmailResetCode(username);
        if (res.success && res.challengeToken) {
          setChallengeToken(res.challengeToken);
          setResetToken('');
          setVerifiedUsername(res.username || '');
          setMaskedEmail(res.maskedEmail || 'your email');
          setOtp('');
          setPassword('');
          setConfirm('');
        } else {
          setError(res.error || 'Could not send verification code to your email.');
        }
      } else if (gmailStep2) {
        const res = await verifyGmailOtpOnly({
          challengeToken,
          otp,
        });
        if (res.success && res.resetToken) {
          setResetToken(res.resetToken);
          setVerifiedUsername(res.username || verifiedUsername);
          setChallengeToken('');
          setOtp('');
        } else {
          setError(res.error || 'Invalid or expired 6-digit code.');
        }
      } else if (gmailStep3) {
        const res = await verifyGmailResetCode({
          resetToken,
          newPassword: password,
        });
        if (res.success) {
          const clean = (res.username || verifiedUsername || username).trim().toLowerCase().replace(/^@/, '');
          if (!clean.includes('@')) setSwitchUsername(clean);
          go('login', 'Password verified via email and updated! Sign in with your new password.');
        } else {
          setError(res.error || 'Verification session expired. Please request a new code.');
        }
      } else if (page === 'change') {
        const res = await changeOwnPassword(current, password);
        if (res.success) go('profile', 'Your password has been updated.');
        else setError(res.error || 'Could not update your password.');
      } else if (nameReset) {
        const res = await selfResetPassword(username, name, password);
        if (res.success) {
          const clean = username.trim().toLowerCase().replace(/^@/, '');
          setSwitchUsername(clean);
          go('login', 'Password updated for @' + clean + '. Sign in with your new password.');
        } else setError(res.error || 'Could not reset the password.');
      } else {
        const res = login
          ? await loginUser(username, password)
          : await registerUser({
              username,
              fullName: name,
              email,
              password,
              roleTitle: role,
              vocalRange: range,
              instrument: deriveInstrumentForRole(role),
            });
        if (res.success) setIsAuthModalOpen(false);
        else setError(res.error || (login ? 'Could not sign in.' : 'Could not create account.'));
      }
    } catch {
      setError('Could not complete this request. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      {page === 'reset' && (
        <div className="profile-tabs" role="group" aria-label="Password recovery method">
          <button
            type="button"
            aria-pressed={resetMethod === 'gmail'}
            onClick={() => {
              setResetMethod('gmail');
              setError('');
            }}
          >
            <Mail /> Email code
          </button>
          <button
            type="button"
            aria-pressed={resetMethod === 'name'}
            onClick={() => {
              setResetMethod('name');
              setError('');
            }}
          >
            <User /> Verify full name
          </button>
        </div>
      )}
      {page === 'reset' && resetMethod === 'gmail' && (
        <div className="profile-steps" aria-label="Recovery progress">
          <span data-state={gmailStep1 ? 'active' : 'done'}>
            {gmailStep1 ? '1.' : '✓'} Send code
          </span>
          <span data-state={gmailStep2 ? 'active' : gmailStep3 ? 'done' : 'pending'}>
            {gmailStep3 ? '✓' : '2.'} Verify code
          </span>
          <span data-state={gmailStep3 ? 'active' : 'pending'}>
            3. New password
          </span>
        </div>
      )}
      <p>
        {recoveryOnly ? (
          'Link your personal email (Gmail, Yahoo, Outlook, etc.) so you can receive a 6-digit recovery code anytime you forget your password.'
        ) : login ? (
          isAuthenticated ? (
            <>
              Signed in as{' '}
              <strong>{currentUser.username ? '@' + currentUser.username : currentUser.name}</strong>. Enter
              the other account’s details below.
            </>
          ) : (
            'Enter your worship team account details.'
          )
        ) : gmailStep1 ? (
          'Enter your @username or linked email (Gmail, Yahoo, etc.) to receive a 6-digit recovery code.'
        ) : gmailStep2 ? (
          <>
            We sent a 6-digit code to <strong>{maskedEmail}</strong>. Verify it below to unlock password reset.{' '}
            <button
              type="button"
              className="profile-link"
              onClick={() => {
                setChallengeToken('');
                setOtp('');
                setError('');
              }}
            >
              Change
            </button>
          </>
        ) : gmailStep3 ? (
          <>
            Code verified{verifiedUsername ? <> for <strong>@{verifiedUsername}</strong></> : ''}! Now create your new password.
          </>
        ) : nameReset ? (
          'Enter the username and full name exactly as registered.'
        ) : registering ? (
          'Create a worship team profile. You’ll switch to the new account when it’s ready.'
        ) : (
          'Enter your current password, then choose a new one.'
        )}
      </p>
      <fieldset disabled={busy}>
        {recoveryOnly && (
          <Field
            label="Recovery email (Gmail, Yahoo, etc.)"
            value={email}
            onChange={(v) => setEmail(v.trim())}
            icon={Mail}
            autoComplete="email"
            placeholder="name@gmail.com or name@yahoo.com"
          />
        )}
        {(registering || nameReset) && (
          <Field
            label="Full name"
            value={name}
            onChange={setName}
            icon={User}
            autoComplete="name"
            placeholder="Registered full name"
          />
        )}
        {(login || registering || nameReset || gmailStep1) && (
          <div>
            <Field
              label={gmailStep1 ? 'Username or recovery email' : 'Username'}
              icon={gmailStep1 ? Mail : AtSign}
              value={username}
              autoComplete="username"
              placeholder={gmailStep1 ? 'e.g. mikoworship or you@yahoo.com' : 'Enter username'}
              onChange={(value) => {
                const next = gmailStep1
                  ? value.trim()
                  : value.toLowerCase().replace(registering ? /[^a-z0-9_.]/g : /\s+/g, '');
                if (next !== username) {
                  setAvailability(undefined);
                  setUsername(next);
                }
              }}
            />
            {registering && username.length >= 3 && (
              <small aria-live="polite" className={availability?.available === false ? 'bad' : ''}>
                {availability?.message || 'Checking username…'}
              </small>
            )}
          </div>
        )}
        {registering && (
          <Field
            label="Recovery email (optional)"
            required={false}
            value={email}
            onChange={(v) => setEmail(v.trim())}
            icon={Mail}
            autoComplete="email"
            placeholder="name@gmail.com or name@yahoo.com"
          />
        )}
        {gmailStep2 && (
          <div className="profile-otp">
            <Field
              label="6-digit code from email"
              icon={Mail}
              value={otp}
              autoComplete="one-time-code"
              placeholder="000000"
              onChange={(v) => setOtp(v.replace(/\D/g, '').slice(0, 6))}
            />
          </div>
        )}
        {registering && (
          <div className="profile-selects">
            <label>
              Ministry role
              <select
                value={role}
                onChange={(e) => {
                  const next = e.target.value;
                  setRole(next);
                  if (!isVocalRoleTitle(next)) setRange('Instrumentalist');
                  else if (range === 'Instrumentalist') setRange('Soprano');
                }}
              >
                {MINISTRY_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            {isVocalRoleTitle(role) && (
              <label>
                Vocal range
                <select value={range} onChange={(e) => setRange(e.target.value as TeamMember['vocal_range'])}>
                  {VOCAL_RANGES.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {page === 'change' && (
          <Field
            label="Current password"
            value={current}
            onChange={setCurrent}
            autoComplete="current-password"
            placeholder="Enter current password"
          />
        )}
        {(login || needsNewPassword) && (
          <Field
            label={login || registering ? 'Password' : 'New password'}
            value={password}
            onChange={setPassword}
            autoComplete={login ? 'current-password' : 'new-password'}
            placeholder={login ? 'Enter password' : 'At least 6 characters'}
            action={
              login ? (
                <button
                  type="button"
                  className="profile-link"
                  onClick={() => {
                    setSwitchUsername(username);
                    go('reset');
                  }}
                >
                  Forgot password?
                </button>
              ) : null
            }
          />
        )}
        {needsNewPassword && (
          <div>
            <Field
              label="Confirm password"
              value={confirm}
              onChange={setConfirm}
              autoComplete="new-password"
              placeholder="Repeat password"
            />
            {mismatch && <small className="bad">Passwords don’t match.</small>}
            {confirm && !mismatch && password.length >= 6 && <small>Passwords match</small>}
          </div>
        )}
        {error && <div role="alert">{error}</div>}
        <button type="submit" disabled={disabled}>
          {busy
            ? 'Please wait…'
            : recoveryOnly
              ? 'Save recovery email'
              : gmailStep1
                ? 'Send 6-digit code'
                : gmailStep2
                  ? 'Verify code'
                  : gmailStep3
                    ? 'Save new password'
                    : page === 'change'
                    ? 'Update password'
                    : login && !isAuthenticated
                      ? 'Sign in'
                      : titles[page]}
          <ArrowRight />
        </button>
        {login && (
          <button type="button" className="profile-link" onClick={() => go('register')}>
            Create a new account
          </button>
        )}
      </fieldset>
    </form>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  icon: Icon = Lock,
  action,
  required = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
  required?: boolean;
}) {
  const [show, setShow] = useState(false);
  const id = React.useId();
  const secret = autoComplete.endsWith('password');
  return (
    <div className="profile-field">
      <div>
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      <div>
        <Icon />
        <input
          id={id}
          required={required}
          autoComplete={autoComplete}
          autoCapitalize={autoComplete === 'name' ? 'words' : 'none'}
          spellCheck={false}
          type={secret && !show ? 'password' : 'text'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
        {secret && (
          <button
            type="button"
            aria-label={(show ? 'Hide ' : 'Show ') + label.toLowerCase()}
            onClick={() => setShow(!show)}
          >
            {show ? <EyeOff /> : <Eye />}
          </button>
        )}
      </div>
    </div>
  );
}
