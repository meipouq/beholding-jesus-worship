import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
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
  X,
  type LucideIcon,
} from 'lucide-react';
import { AvatarFrame, Verified } from '../common/RoleIdentity';
import { useWorship } from '../../context/WorshipContext';
import { AuthService } from '../../services/auth';
import './profile.css';
import { GoogleOption } from './GoogleOption';
import { profilePhoto } from '../../utils/profilePhoto';

const titles = {
  profile: 'My profile',
  login: 'Switch account',
  change: 'Change password',
  recovery_email: 'Recovery email',
  reset: 'Reset password',
};
type Page = keyof typeof titles;
type FormPage = Exclude<Page, 'profile'>;

export function AuthModal() {
  const { isAuthModalOpen, currentUser } = useWorship();
  // Unmount on close so passwords and visibility toggles never survive reopening.
  return isAuthModalOpen ? <ProfileDialog key={currentUser.id} /> : null;
}

function ProfileDialog() {
  const {
    currentUser,
    isAuthenticated,
    enrollment,
    clearEnrollment,
    isAdmin,
    isSuperAdmin,
    recoveryVerified,
    setIsAuthModalOpen,
    setActiveModule,
    updatePhoto,
    logoutUser,
  } = useWorship();
  const [page, setPage] = useState<Page>(
    enrollment ? 'recovery_email' : isAuthenticated ? 'profile' : 'login',
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [switchUsername, setSwitchUsername] = useState('');
  const [hasPassword, setHasPassword] = useState(true);
  const photoInput = useRef<HTMLInputElement>(null);
  const [photoError, setPhotoError] = useState('');
  const upload = async (file: File) => {
    setBusy(true);
    setPhotoError('');
    setNotice('');
    try {
      const result = await updatePhoto(await profilePhoto(file));
      if (result.success) setNotice('Profile photo updated.');
      else setPhotoError(result.error || 'Photo could not be saved.');
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'Could not upload photo.');
    } finally {
      setBusy(false);
    }
  };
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
    if (!busy) {
      clearEnrollment();
      setIsAuthModalOpen(false);
    }
  };
  const go = (next: Page, message = '') => {
    if (page === 'recovery_email' && next !== page) clearEnrollment();
    setNotice(message);
    setPage(next);
  };
  const back = page === 'reset' || !isAuthenticated ? 'login' : 'profile';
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
            <input
              ref={photoInput}
              type="file"
              hidden
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void upload(file);
              }}
            />
            <button
              type="button"
              className="profile-link"
              disabled={busy}
              onClick={() => photoInput.current?.click()}
            >
              <Camera />
              {busy
                ? 'Saving…'
                : currentUser.avatar?.includes('/')
                  ? 'Change profile photo'
                  : 'Upload profile photo'}
            </button>
            {photoError && <div role="alert">{photoError}</div>}
            <div className="profile-caption">Sign-in &amp; security</div>
            <GoogleOption actor={currentUser.id} disabled={busy} onBusy={setBusy} onStatus={setHasPassword} />
            <div className="profile-actions">
              {hasPassword ? (
                <>
                  <Action
                    icon={Mail}
                    title="Recovery email"
                    hint={
                      recoveryVerified === undefined
                        ? 'Verify or change your recovery address'
                        : recoveryVerified
                          ? 'Verified · Change email'
                          : 'Verify your email to enable password resets'
                    }
                    disabled={busy}
                    onClick={() => go('recovery_email')}
                  />
                  <Action
                    icon={KeyRound}
                    title="Change password"
                    disabled={busy}
                    onClick={() => go('change')}
                  />
                </>
              ) : (
                <Action
                  icon={KeyRound}
                  title="Set up a password"
                  hint="Verify your Google email with a code"
                  disabled={busy}
                  onClick={() => {
                    setSwitchUsername(currentUser.username || '');
                    go('reset');
                  }}
                />
              )}
              <Action
                icon={ArrowRightLeft}
                title="Switch account"
                disabled={busy}
                onClick={() => go('login')}
              />
            </div>
            {isAdmin && (
              <>
                <div className="profile-caption">Ministry</div>
                <div className="profile-actions">
                  <Action
                    icon={ShieldCheck}
                    title="Admin panel"
                    hint="Team access and analytics"
                    onClick={() => {
                      setActiveModule('admin');
                      close();
                    }}
                  />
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
    refreshAdminState,
    recoveryVerified,
    requestGmailResetCode,
    verifyGmailOtpOnly,
    verifyGmailResetCode,
    enrollment,
    changeOwnPassword,
    setIsAuthModalOpen,
  } = useWorship();
  const [username, setUsername] = useState(switchUsername);
  const [email, setEmail] = useState(page === 'recovery_email' ? enrollment?.email || '' : '');
  const [challengeToken, setChallengeToken] = useState(
    page === 'recovery_email' ? enrollment?.challengeToken || '' : '',
  );
  const [resetToken, setResetToken] = useState('');
  const [verifiedUsername, setVerifiedUsername] = useState('');
  const [otp, setOtp] = useState('');
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(page === 'recovery_email' ? enrollment?.error || '' : '');
  const login = page === 'login';
  const recoveryOnly = page === 'recovery_email';
  const linkingCode = recoveryOnly && !!challengeToken;
  const gmailStep1 = page === 'reset' && !challengeToken && !resetToken;
  const gmailStep2 = page === 'reset' && !!challengeToken && !resetToken;
  const gmailStep3 = page === 'reset' && !!resetToken;
  const needsNewPassword = page === 'change' || gmailStep3;
  const mismatch = needsNewPassword && confirm.length > 0 && password !== confirm;

  const [step, setStep] = useState<{ token: string; until: number }>();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!step) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [step]);
  const seconds = step ? Math.max(0, Math.ceil((step.until - now) / 1000)) : 0;
  const submitAccount = async (resend: boolean) => {
    const entry = step && !resend ? { challengeToken: step.token, otp } : undefined;
    const result = login
      ? await loginUser(username, password, entry)
      : await changeOwnPassword(current, password, entry);
    if (result.challengeToken) {
      const time = Date.now();
      setNow(time);
      setOtp('');
      setStep({ token: result.challengeToken, until: time + (result.remainingMs ?? 90000) });
    } else if (!result.success) setError(result.error || 'Unable to complete the request.');
    else if (login) setIsAuthModalOpen(false);
    else go('profile', 'Your password has been updated.');
  };
  const disabled =
    busy ||
    (step && (otp.length !== 6 || !seconds)) ||
    (recoveryOnly &&
      (linkingCode ? otp.length !== 6 : !AuthService.isRealRecoveryEmail(email) || !current)) ||
    (gmailStep1 && !username.trim()) ||
    (gmailStep2 && otp.length !== 6) ||
    (gmailStep3 && (password.length < 6 || password !== confirm)) ||
    (login && (!username.trim() || !password.trim())) ||
    (page === 'change' && (!current || password.length < 6 || password !== confirm));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    setBusy(true);
    setError('');
    try {
      if (recoveryOnly) {
        const res = await AuthService.recoveryLink(
          currentUser.id,
          linkingCode ? { challengeToken, otp } : { email, currentPassword: current },
        );
        if (!res.success) setError(res.error || 'Unable to verify this address.');
        else if (res.challengeToken) {
          setChallengeToken(res.challengeToken);
          setCurrent('');
          setOtp('');
        } else if (res.email) {
          void refreshAdminState();
          go('profile', 'Recovery email verified. You can now use it to reset your password.');
        }
      } else if (gmailStep1) {
        const res = await requestGmailResetCode(username);
        if (res.success && res.challengeToken) {
          setChallengeToken(res.challengeToken);
          setResetToken('');
          setVerifiedUsername(res.username || '');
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
      } else {
        await submitAccount(false);
      }
    } catch {
      setError('Could not complete this request. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (step)
    return (
      <form onSubmit={submit}>
        <p>
          Check the verified email for{' '}
          <strong>@{login ? username.replace(/^@/, '') : currentUser.username}</strong>.
          {login
            ? ' You’ll stay signed in to your current account until you verify.'
            : ' Your password will change only after verification.'}
        </p>
        <fieldset disabled={busy}>
          <div className="profile-otp">
            <Field
              label="6-digit email code"
              icon={Mail}
              value={otp}
              autoComplete="one-time-code"
              placeholder="000000"
              onChange={(v) => setOtp(v.replace(/\D/g, '').slice(0, 6))}
            />
          </div>
          <small>{seconds ? 'Code expires in ' + seconds + 's' : 'Code expired. Request a new one.'}</small>
          {error && <div role="alert">{error}</div>}
          <button type="submit" disabled={disabled}>
            {busy ? 'Please wait…' : login ? 'Verify and switch' : 'Verify and change password'}
            <ArrowRight />
          </button>
          <button
            type="button"
            className="profile-link"
            disabled={seconds > 60}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await submitAccount(true);
              } finally {
                setBusy(false);
              }
            }}
          >
            {seconds > 60 ? 'Resend in ' + (seconds - 60) + 's' : 'Send a new code'}
          </button>
        </fieldset>
      </form>
    );
  return (
    <form onSubmit={submit}>
      {page === 'reset' && (
        <div className="profile-steps" aria-label="Recovery progress">
          <span data-state={gmailStep1 ? 'active' : 'done'}>{gmailStep1 ? '1.' : '✓'} Send code</span>
          <span data-state={gmailStep2 ? 'active' : gmailStep3 ? 'done' : 'pending'}>
            {gmailStep3 ? '✓' : '2.'} Verify code
          </span>
          <span data-state={gmailStep3 ? 'active' : 'pending'}>3. New password</span>
        </div>
      )}
      <p>
        {recoveryOnly ? (
          linkingCode ? (
            <>
              Enter the 6-digit code sent to <strong style={{ overflowWrap: 'anywhere' }}>{email}</strong>. It
              expires in 10 minutes.{' '}
              <button
                type="button"
                className="profile-link"
                disabled={busy}
                onClick={() => {
                  setChallengeToken('');
                  setOtp('');
                  setError('');
                }}
              >
                Change email or request a new code
              </button>
            </>
          ) : recoveryVerified ? (
            'Confirm your password to receive a code. Your verified address stays active until you verify the new one.'
          ) : (
            'Enter your email and current password. Verify the six-digit code to enable password resets, even if you added this address before.'
          )
        ) : login ? (
          isAuthenticated ? (
            <>
              Signed in as{' '}
              <strong>{currentUser.username ? '@' + currentUser.username : currentUser.name}</strong>. Enter
              the other account’s details. We’ll send a 90-second code to its verified email.
            </>
          ) : (
            'Enter your worship team account details.'
          )
        ) : gmailStep1 ? (
          'Enter your @username or linked email (Gmail, Yahoo, etc.) to receive a 6-digit recovery code.'
        ) : gmailStep2 ? (
          <>
            If your account has a recovery email, check it for a 6-digit code. It expires in 10 minutes.{' '}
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
            Code verified
            {verifiedUsername ? (
              <>
                {' '}
                for <strong>@{verifiedUsername}</strong>
              </>
            ) : (
              ''
            )}
            ! Now create your new password.
          </>
        ) : (
          'Enter your current and new passwords. We’ll send a 90-second code to your verified email.'
        )}
      </p>
      <fieldset disabled={busy || (page === 'change' && recoveryVerified === false)}>
        {recoveryOnly && !linkingCode && (
          <Field
            label="Personal email address"
            value={email}
            onChange={(v) => setEmail(v.trim())}
            icon={Mail}
            autoComplete="email"
            placeholder="name@gmail.com or name@yahoo.com"
          />
        )}
        {(login || gmailStep1) && (
          <div>
            <Field
              label={gmailStep1 ? 'Username or recovery email' : 'Username'}
              icon={gmailStep1 ? Mail : AtSign}
              value={username}
              autoComplete="username"
              placeholder={gmailStep1 ? 'e.g. mikoworship or you@yahoo.com' : 'Enter username'}
              onChange={(value) => {
                const next = gmailStep1 ? value.trim() : value.toLowerCase().replace(/\s+/g, '');
                if (next !== username) {
                  setUsername(next);
                }
              }}
            />
          </div>
        )}
        {(gmailStep2 || linkingCode) && (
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
        {(page === 'change' || (recoveryOnly && !linkingCode)) && (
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
            label={login ? 'Password' : 'New password'}
            value={password}
            onChange={setPassword}
            autoComplete={login ? 'current-password' : 'new-password'}
            placeholder={login ? 'Enter password' : 'At least 6 characters'}
            action={
              login && !isAuthenticated ? (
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
              ? linkingCode
                ? 'Verify email'
                : 'Send verification code'
              : gmailStep1
                ? 'Send 6-digit code'
                : gmailStep2
                  ? 'Verify code'
                  : gmailStep3
                    ? 'Save new password'
                    : page === 'change'
                      ? 'Send verification code'
                      : login && isAuthenticated
                        ? 'Send verification code'
                        : 'Sign in'}
          <ArrowRight />
        </button>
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
          inputMode={
            autoComplete === 'one-time-code' ? 'numeric' : autoComplete === 'email' ? 'email' : undefined
          }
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
