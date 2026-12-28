import { useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, X } from 'lucide-react';
import { account, labels } from '../../services/auth';
import { useWorship } from '../../context/WorshipContext';

export const field =
  'w-full rounded-xl border border-[#514333] bg-[#120f0b] px-4 py-3 text-sm text-[#fff5e6] placeholder:text-[#998c7c] outline-none focus:border-[#f3bd55] focus:ring-2 focus:ring-[#f3bd55]/15';
export const gold =
  'flex items-center justify-center gap-2 bg-[#efbc61] text-[#211708] rounded-xl px-4 min-h-11 text-sm font-bold hover:bg-[#ffd384] disabled:opacity-50';
export const quiet =
  'flex items-center justify-center gap-2 rounded-xl px-4 min-h-11 text-sm font-semibold border border-[#514333] hover:bg-[#362c21] text-[#eadcc7] disabled:opacity-50';

export function PasswordForm({
  initial = '',
  change = false,
  close,
}: {
  initial?: string;
  change?: boolean;
  close: () => void;
}) {
  const { logoutUser } = useWorship();
  const [username, setName] = useState(initial);
  const [step, setStep] = useState(change ? 'change' : 'request');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = step === 'request';
  const done = step === 'done';
  return (
    <form
      className="space-y-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (done) {
          close();
          return;
        }
        const values = Object.fromEntries(new FormData(e.currentTarget));
        setError('');
        if (!request && values.password !== values.repeat) {
          setError('The passwords do not match.');
          return;
        }
        setBusy(true);
        try {
          await account(
            change ? 'password' : request ? 'request' : 'redeem',
            { username, code: values.code, password: values.password, confirm: values.confirm },
            change,
          );
          if (change) {
            logoutUser();
            return;
          }
          setStep(request ? 'sent' : 'done');
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <button type="button" onClick={close} className="flex items-center gap-2 text-[#efbc61] py-1">
        <ArrowLeft size={16} />
        Back to {change ? 'account' : 'sign in'}
      </button>
      <KeyRound className="text-[#efbc61]" size={28} />
      <h2 className="font-serif text-2xl">
        {change
          ? 'Change password'
          : done
            ? 'Password saved'
            : request
              ? 'Reset your password'
              : 'Enter your private code'}
      </h2>
      <p className="leading-relaxed text-[#cbbda9]">
        {change
          ? 'You’ll sign in again on each device.'
          : done
            ? 'Sign in with your new password.'
            : request
              ? 'Ask a ministry leader to verify your identity and give you a one-time code.'
              : step === 'sent'
                ? 'If this account is eligible, your request is with a leader. Codes expire 10 minutes after approval.'
                : 'Use the code your leader gave you within 10 minutes.'}
      </p>
      {!change && !done && (
        <label className="block">
          Username
          <input
            required
            autoComplete="username"
            className={field + ' mt-2'}
            value={username}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your username"
          />
        </label>
      )}
      {!request && !done && (
        <>
          {change ? (
            <label className="block">
              Current password
              <input
                className={field + ' mt-2'}
                type="password"
                autoComplete="current-password"
                name="confirm"
                required
              />
            </label>
          ) : (
            <label className="block">
              Private code
              <input
                className={field + ' mt-2 font-mono'}
                name="code"
                autoComplete="one-time-code"
                required
                maxLength={32}
                spellCheck={false}
              />
            </label>
          )}
          <label className="block">
            New password
            <input
              className={field + ' mt-2'}
              type="password"
              autoComplete="new-password"
              name="password"
              placeholder="At least 12 characters"
              minLength={12}
              required
            />
          </label>
          <label className="block">
            Confirm new password
            <input
              className={field + ' mt-2'}
              type="password"
              autoComplete="new-password"
              name="repeat"
              required
            />
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      <button disabled={busy} className={gold + ' w-full'}>
        {busy ? 'Please wait…' : done ? 'Sign in' : request ? 'Request a reset' : 'Save new password'}
      </button>
      {request && (
        <button
          type="button"
          className={quiet + ' w-full'}
          disabled={busy}
          onClick={() => {
            setError('');
            setStep('code');
          }}
        >
          I already have a code
        </button>
      )}
    </form>
  );
}

export function AuthModal() {
  const { isAuthModalOpen, setIsAuthModalOpen, accessInfo, currentUser, logoutUser, isOnline } =
    useWorship();
  const [change, setChange] = useState(false);
  const close = () => {
    setChange(false);
    setIsAuthModalOpen(false);
  };
  if (!isAuthModalOpen) return null;
  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[150] grid place-items-center p-4"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
      }}
    >
      <section
        role="dialog"
        aria-label="My account"
        aria-modal="true"
        className="w-full max-w-sm max-h-[90dvh] overflow-auto rounded-3xl border border-[#514333] p-6 bg-[#201b15] shadow-2xl"
      >
        {change ? (
          <PasswordForm change close={() => setChange(false)} />
        ) : (
          <>
            <div className="flex items-center justify-between">
              <ShieldCheck className="text-[#efbc61]" />
              <button aria-label="Close account" onClick={close}>
                <X />
              </button>
            </div>
            <h2 className="text-2xl font-serif mt-4">{currentUser.name}</h2>
            <p className="text-[#efbc61] text-sm mt-1">
              @{currentUser.username} {accessInfo && ' · ' + labels[accessInfo.access]}
            </p>
            <p className="text-sm text-[#cbbda9] mt-1 mb-6">{currentUser.role_title}</p>
            <button className={quiet + ' w-full'} disabled={!isOnline} onClick={() => setChange(true)}>
              Change password
            </button>
            <button className={gold + ' mt-3 w-full'} onClick={logoutUser}>
              Sign out
            </button>
          </>
        )}
      </section>
    </div>
  );
}
