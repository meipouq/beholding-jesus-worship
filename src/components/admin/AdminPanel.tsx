import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Crown,
  History,
  KeyRound,
  Search,
  Settings2,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useWorship } from '../../context/WorshipContext';
import { Access, account, labels, SessionExpired } from '../../services/auth';
import { field, gold, quiet } from '../auth/AccountForms';

type Member = {
  id: string;
  username: string;
  name: string;
  ministry: string;
  access: Access;
  suspended: boolean;
  active: boolean;
  requested?: string;
};
type PanelData = {
  members: Member[];
  history: { actor: string; at: string; target: string; action: string }[];
  registration: boolean;
};
const commands = {
  promote: [
    'Promote to Admin',
    'They can manage members, publish content and approve member resets. They’ll need to sign in again.',
  ],
  demote: [
    'Remove Admin access',
    'They will keep their member profile and assignments. They’ll need to sign in again.',
  ],
  suspend: [
    'Suspend account',
    'This blocks online access until the account is restored. Offline copies may remain on their devices.',
  ],
  restore: ['Restore account', 'They can sign in again with their existing role.'],
  delete: [
    'Delete permanently',
    'This removes the suspended member’s login and directory profile. This cannot be undone.',
  ],
  approve: [
    'Issue private code',
    'Verify their identity in person or through a trusted contact first. You’ll see the code once.',
  ],
  reject: ['Decline request', 'This closes the request. Their password will stay the same.'],
  open: [
    'Open registration',
    'Anyone with the app link can create a member account and view team information.',
  ],
  close: ['Close registration', 'Existing accounts can still sign in and request a reset.'],
};
type Command = keyof typeof commands;
const past: Record<string, string> = {
  password: 'Changed password',
  promote: 'Promoted to Admin',
  demote: 'Removed Admin access',
  suspend: 'Suspended account',
  restore: 'Restored account',
  delete: 'Deleted account',
  approve: 'Issued recovery code',
  reject: 'Declined reset',
  request: 'Reset requested',
  redeem: 'Code used',
  register: 'Registered',
  open: 'Opened registration',
  close: 'Closed registration',
};
const card = 'rounded-2xl border border-[#403529] bg-[#1b1712]';
const muted = 'text-sm text-[#bfb29f]';
const date = (s: string) =>
  new Date(s).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
function Badge({ person }: { person: Member }) {
  return (
    <span
      className={
        'text-[11px] font-semibold rounded-full px-2.5 py-1 shrink-0 ' +
        (person.suspended
          ? 'text-rose-200 bg-rose-400/10'
          : person.access === 'member'
            ? 'bg-[#332c23] text-[#d8c9b4]'
            : 'bg-[#42321b] text-[#ffcf76]')
      }
    >
      {person.suspended ? 'Suspended' : labels[person.access]}
    </span>
  );
}
export function AdminPanel() {
  const { accessInfo, refreshAccess, logoutUser, setActiveModule } = useWorship();
  const owner = accessInfo?.access === 'owner';
  const [tab, setTab] = useState(accessInfo?.pending ? 'Requests' : 'Members');
  const [data, setData] = useState<PanelData>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [selected, select] = useState<Member>();
  const [command, choose] = useState<Command>();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const show = !!selected || !!command;
  useEffect(() => {
    if (show) dialog.current?.showModal();
    else dialog.current?.close();
  }, [show]);
  useEffect(() => {
    let current = true;
    account<PanelData>('list')
      .then((v) => {
        if (current) setData(v);
      })
      .catch((e) => {
        if (current) {
          if (e instanceof SessionExpired) logoutUser();
          else setError(e.message);
        }
      });
    return () => {
      current = false;
    };
  }, [accessInfo]);
  const close = () => {
    select(undefined);
    choose(undefined);
    setError('');
    setCode('');
  };
  const members = data?.members || [];
  const pending = members.filter((m) => m.requested);
  const visible =
    tab === 'Requests'
      ? pending
      : members.filter(
          (m) =>
            (filter === 'All' || (filter === 'Admins' ? m.access !== 'member' : m.suspended)) &&
            [m.name, '@' + m.username, m.ministry]
              .join(' ')
              .toLowerCase()
              .includes(query.trim().toLowerCase()),
        );
  const tabs = [
    { name: 'Members', icon: Users },
    { name: 'Requests', icon: KeyRound },
    ...(owner
      ? [
          { name: 'Activity', icon: History },
          { name: 'Settings', icon: Settings2 },
        ]
      : []),
  ];
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || !command) return;
    setBusy(true);
    setError('');
    const form = new FormData(e.currentTarget);
    try {
      const result = await account<{ code?: string }>(command, {
        confirm: form.get('confirm'),
        id: selected?.id,
        username: selected?.username,
        requestId: selected?.requested,
      });
      if (result.code) setCode(result.code);
      else {
        setFeedback(past[command] + (selected ? ' · @' + selected.username : ''));
        close();
      }
      refreshAccess();
    } catch (e) {
      if (e instanceof SessionExpired) logoutUser();
      else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const action = (op: Command) => (
    <button
      key={op}
      onClick={() => choose(op)}
      className={
        (op === 'approve' || op === 'promote' ? gold : quiet) +
        ' w-full ' +
        (op === 'delete' || op === 'suspend' ? '!text-rose-300' : '')
      }
    >
      {commands[op][0]}
    </button>
  );
  return (
    <section className="mx-auto max-w-4xl space-y-5 py-2">
      <button
        onClick={() => setActiveModule('dashboard')}
        className="inline-flex gap-2 items-center text-sm text-[#c9bca8] hover:text-white"
      >
        <ArrowLeft size={16} />
        Dashboard
      </button>
      <header className="relative overflow-hidden rounded-3xl border border-[#5a4528] bg-gradient-to-br from-[#392b19] to-[#1c1712] p-5 sm:p-7">
        <ShieldCheck
          aria-hidden
          className="absolute -right-6 -bottom-7 text-[#ffce72]/10 -rotate-12"
          size={190}
          strokeWidth={1.3}
        />
        <div className="relative flex items-center gap-2 text-xs font-bold tracking-widest uppercase text-[#ffd384]">
          {owner ? <Crown size={16} /> : <ShieldCheck size={16} />}
          {owner ? 'Super Admin' : 'Admin'} · @{accessInfo?.username}
        </div>
        <h1 className="relative font-serif text-3xl sm:text-4xl mt-3">Admin Panel</h1>
        <div className="relative flex gap-6 mt-6 sm:gap-12">
          {[
            ['Members', members.length],
            ['Admins', members.filter((m) => m.access !== 'member' && !m.suspended).length],
            ['Requests', pending.length],
          ].map(([label, num]) => (
            <button
              key={label}
              className="text-left"
              onClick={() => {
                setTab(label === 'Requests' ? 'Requests' : 'Members');
                setFilter(label === 'Admins' ? 'Admins' : 'All');
                setQuery('');
              }}
            >
              <strong className="block text-2xl tabular-nums">{data ? num : '–'}</strong>
              <span className="text-xs text-[#dac6a7]">{label}</span>
            </button>
          ))}
        </div>
      </header>
      <nav aria-label="Administration" className="flex border-b border-[#403529]">
        {tabs.map(({ name, icon: Icon }) => (
          <button
            key={name}
            aria-pressed={tab === name}
            className={
              'flex-1 flex flex-col sm:flex-row items-center justify-center py-3 gap-1.5 text-xs sm:text-sm font-semibold border-b-2 ' +
              (tab === name
                ? 'border-[#efbc61] text-[#ffcf76]'
                : 'border-transparent text-[#bfb29f] hover:text-white')
            }
            onClick={() => {
              setTab(name);
              setFeedback('');
              setFilter('All');
            }}
          >
            <Icon size={17} />
            {name}
          </button>
        ))}
      </nav>
      {feedback && (
        <p role="status" className="flex items-center gap-2 text-sm text-emerald-300">
          <Check size={16} />
          {feedback}
        </p>
      )}
      {error && !show && (
        <p role="alert" className="text-rose-300">
          {error}{' '}
          <button
            onClick={() => {
              setError('');
              refreshAccess();
            }}
          >
            Retry
          </button>
        </p>
      )}
      {!data && !error && <p role="status">Loading team…</p>}
      {tab === 'Members' && (
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="relative flex-1">
            <Search size={17} className="absolute left-4 top-3.5 text-[#c3b296]" />
            <input
              className={field + ' pl-11'}
              aria-label="Find a member"
              type="search"
              placeholder="Search name, username or ministry"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="flex gap-2">
            {['All', 'Admins', 'Suspended'].map((item) => (
              <button
                key={item}
                onClick={() => setFilter(item)}
                aria-pressed={filter === item}
                className={
                  'px-3 rounded-xl min-h-10 text-xs font-bold ' +
                  (item === filter ? 'bg-[#43331e] text-[#ffd384]' : 'text-[#c8b8a3]')
                }
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      )}
      {tab === 'Requests' && (
        <p className={muted}>
          Confirm each person’s identity before issuing a code. Share it privately.
        </p>
      )}
      {data && (tab === 'Members' || tab === 'Requests') && (
        <div className={card + ' divide-y divide-[#372e24] overflow-hidden'}>
          {!visible.length && (
            <p className="text-center py-10 text-[#c9baa4]">
              {tab === 'Requests'
                ? 'All caught up. No pending requests.'
                : 'No members match this search.'}
            </p>
          )}
          {visible.map((m) => (
            <button
              key={m.id}
              onClick={() => {
                setError('');
                select(m);
              }}
              className="flex w-full items-center gap-3 p-3 sm:p-4 text-left hover:bg-[#292219]"
            >
              <span className="hidden sm:grid place-items-center rounded-full bg-[#372b1b] text-[#f7cb7f] w-10 h-10 font-bold">
                {m.name.slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block text-sm truncate">{m.name}</strong>
                <span className="block truncate text-xs mt-1 text-[#c2b39f]">
                  @{m.username} · {m.requested ? 'Requested ' + date(m.requested) : m.ministry}
                </span>
              </span>
              {m.requested && (
                <KeyRound aria-label="Pending request" size={15} className="text-[#ffcf76]" />
              )}
              <Badge person={m} />
              <ChevronRight size={16} className="text-[#ac9a82]" />
            </button>
          ))}
        </div>
      )}
      {owner && tab === 'Activity' && data && (
        <div className={card + ' divide-y divide-[#372e24]'}>
          {!data.history.length && <p className="p-5">No activity yet.</p>}
          {data.history.map((h, i) => (
            <div key={i} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
              <div>
                {past[h.action] || h.action}
                <p className="text-xs text-[#c2b39f] mt-1">
                  {h.actor} · {h.target}
                </p>
              </div>
              <time className={muted}>{date(h.at)}</time>
            </div>
          ))}
        </div>
      )}
      {owner && tab === 'Settings' && data && (
        <div className={card + ' space-y-4 p-5'}>
          <h2 className="font-semibold">Registration is {data.registration ? 'open' : 'closed'}</h2>
          <p className={muted}>
            Control whether new members can sign up from the login page. Only you can change this
            setting.
          </p>
          {action(data.registration ? 'close' : 'open')}
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label="Account management"
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
        className="m-auto max-w-md w-[calc(100%-2rem)] max-h-[90dvh] rounded-3xl border border-[#56432b] bg-[#201b15] text-[#fff5e6] p-6 shadow-2xl backdrop:bg-black/75 backdrop:backdrop-blur-sm"
      >
        {show && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-serif text-2xl break-words">{selected?.name || 'Registration'}</h2>
                {selected && (
                  <p className="text-sm mt-1 text-[#efbc61]">
                    @{selected.username} · {labels[selected.access]}
                  </p>
                )}
              </div>
              <button disabled={busy} onClick={close} aria-label="Close" className="p-2">
                <X size={20} />
              </button>
            </div>
            {code ? (
              <>
                <p className={muted}>
                  Give this private code to @{selected?.username} only. It expires in 10 minutes and
                  cannot be shown again.
                </p>
                <output className="block text-3xl text-center font-mono tracking-[.2em] bg-black/30 p-4 rounded-xl text-[#ffd384]">
                  {code}
                </output>
                <button className={gold + ' w-full'} onClick={close}>
                  Done
                </button>
              </>
            ) : command ? (
              <form onSubmit={submit} className="space-y-4">
                <h3 className="font-bold">{commands[command][0]}</h3>
                <p className={muted}>{commands[command][1]}</p>
                {command === 'approve' && (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" required />I verified this member’s identity.
                  </label>
                )}
                {command === 'delete' && (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" required />I understand this is permanent.
                  </label>
                )}
                <label className="block text-sm">
                  Your current password
                  <input
                    className={field + ' mt-2'}
                    type="password"
                    name="confirm"
                    autoComplete="current-password"
                    required
                  />
                </label>
                {error && (
                  <p role="alert" className="text-rose-300 text-sm">
                    {error}
                  </p>
                )}
                <button disabled={busy} className={gold + ' w-full'}>
                  {busy ? 'Working…' : commands[command][0]}
                </button>
              </form>
            ) : (
              selected && (
                <>
                  <p className={muted}>
                    {selected.ministry} ·{' '}
                    {selected.suspended
                      ? 'Suspended'
                      : selected.active
                        ? 'Active'
                        : 'Needs first sign-in'}
                  </p>
                  {selected.access === 'owner' || (!owner && selected.access === 'admin') ? (
                    <p className={muted}>This administrator’s account is protected.</p>
                  ) : (
                    <>
                      {selected.requested && (
                        <div className="space-y-2 border-y border-[#493923] py-4">
                          <h3 className="font-bold text-sm">
                            Password request · {date(selected.requested)}
                          </h3>
                          {action('approve')}
                          {action('reject')}
                        </div>
                      )}
                      {owner &&
                        selected.active &&
                        !selected.suspended &&
                        action(selected.access === 'admin' ? 'demote' : 'promote')}
                      {action(selected.suspended ? 'restore' : 'suspend')}
                      {owner && selected.suspended && selected.access === 'member' && action('delete')}
                    </>
                  )}
                </>
              )
            )}
          </div>
        )}
      </dialog>
    </section>
  );
}
