import { useState, useRef, useEffect, useMemo, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Radio,
  MonitorPlay,
  Clipboard,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Eye,
  Maximize,
  Lock,
  Unlock,
  Users,
  Smartphone,
  Wifi,
  WifiOff,
  ScreenShare,
  ArrowRight,
  X,
} from 'lucide-react';
import { useWorship } from '../context/WorshipContext';
import { getSortedUpcomingLineups } from '../utils/serviceSchedule';
import { buildSlides, type Slide } from './music';
import { connect, makeHost, digest, cues, type Host, type Scene, type Frame } from './session';
import './studio.css';

const initial: Scene = { index: 0, cue: '', blank: false, theme: 0, revision: 0 };
const themes = ['Midnight', 'Amber', 'Ocean', 'Black'];
const normalize = (s: string) => s.replace(/[\s-]/g, '').toUpperCase();
const invite = new URLSearchParams(location.search).get('room') || '';
type Room = {
  host: Host | null;
  code: string;
  local: boolean;
  lineup: string;
  slides: Slide[];
  version: string;
};

function Projection({
  words,
  theme,
  exit,
  advance,
}: {
  words: string;
  theme: number;
  exit: () => void;
  advance?: (step: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [tools, show] = useState(false);
  const [background, setBackground] = useState('');
  useEffect(
    () => () => {
      if (background) URL.revokeObjectURL(background);
    },
    [background]
  );
  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => {
      let size = Math.min(innerWidth * 0.065, innerHeight * 0.15);
      el.style.fontSize = size + 'px';
      while (el.scrollHeight > el.clientHeight && size > 10) {
        size -= 2;
        el.style.fontSize = size + 'px';
      }
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [words]);
  useEffect(() => {
    if (!tools) return;
    const timer = setTimeout(() => show(false), 3500);
    return () => clearTimeout(timer);
  }, [tools]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') exit();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [exit]);
  return createPortal(
    <div
      className={'ws-screen ws-theme-' + theme}
      onClick={() => show(!tools)}
      style={
        background ? { backgroundImage: 'linear-gradient(#0009,#0009),url(' + background + ')' } : undefined
      }
    >
      <div ref={ref}>
        <span>{words}</span>
      </div>
      {tools && (
        <div className="ws ws-screen-tools" onClick={(e) => e.stopPropagation()}>
          {advance && (
            <>
              <button onClick={() => advance(-1)}>
                <ChevronLeft />
                Back
              </button>
              <button onClick={() => advance(1)}>
                Next
                <ChevronRight />
              </button>
            </>
          )}
          <label className="ws-file">
            Background
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setBackground(URL.createObjectURL(f));
              }}
            />
          </label>
          {background && <button onClick={() => setBackground('')}>Reset</button>}
          {document.fullscreenEnabled && (
            <button
              onClick={() => {
                void document.documentElement.requestFullscreen().catch(() => {});
                show(false);
              }}
            >
              <Maximize />
              Full screen
            </button>
          )}
          <button onClick={() => show(false)}>Hide controls</button>
          <button onClick={exit}>
            <X />
            Exit
          </button>
        </div>
      )}
    </div>,
    document.body
  );
}

function Invite({ code }: { code: string }) {
  const url = location.origin + '/?room=' + code;
  const [copied, set] = useState(false);
  return (
    <details className="ws-box ws-invite">
      <summary>Invite team · QR code</summary>
      <div className="ws-row ws-wrap">
        <QRCodeSVG value={url} size={136} marginSize={3} />
        <div className="ws-stack">
          <strong>{code.match(/.{4}/g)?.join(' ')}</strong>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                set(true);
              } catch {
                prompt('Copy session link', url);
              }
            }}
          >
            <Clipboard />
            {copied ? 'Link copied' : 'Copy invite link'}
          </button>
        </div>
      </div>
      <small>Scan or open the link on a signed-in device. Choose Follow or Project lyrics.</small>
    </details>
  );
}

function Session({ room, project, leave }: { room: Room; project: boolean; leave: () => void }) {
  const { songs, lineups, activeModule } = useWorship();
  const [state, set] = useState(initial);
  const [frame, receive] = useState<Frame>();
  const [online, network] = useState<boolean | null>(null);
  const [count, peers] = useState(0);
  const [locked, lock] = useState(false);
  const [screen, display] = useState(project);
  const [stale, wait] = useState(false);
  const [version, ready] = useState('');
  const connection = useRef<ReturnType<typeof connect> | null>(null);
  const controls = !!room.host || room.local;
  const visible = activeModule === 'live' || activeModule === 'presentation';
  useEffect(() => {
    if (!visible || !navigator.wakeLock) return;
    let released = false;
    let lock: WakeLockSentinel | undefined;
    async function keepAwake() {
      if (document.hidden || released) return;
      try {
        const request = await navigator.wakeLock.request('screen');
        if (released) void request.release();
        else lock = request;
      } catch {
        /* Screen lock is optional on battery-saving devices. */
      }
    }
    void keepAwake();
    document.addEventListener('visibilitychange', keepAwake);
    return () => {
      released = true;
      void lock?.release();
      document.removeEventListener('visibilitychange', keepAwake);
    };
  }, [visible]);
  const lineup = lineups.find((l) => l.id === (frame?.lineup || room.lineup));
  const slides = useMemo(
    () => (controls ? room.slides : lineup ? buildSlides(lineup, songs) : []),
    [controls, room, lineup, songs]
  );
  useEffect(() => {
    if (controls || !slides.length) return;
    let ignore = false;
    digest(JSON.stringify(slides)).then((value) => {
      if (!ignore) ready(value);
    });
    return () => {
      ignore = true;
    };
  }, [slides, controls]);
  useEffect(() => {
    if (room.local) return;
    let last = Date.now();
    // Let a discarded mount clean up before registering the shared Realtime topic.
    const setup = window.setTimeout(() => {
      const conn = connect(room.code, room.host, {
        status: network,
        count: peers,
        receive: (f) => {
          last = Date.now();
          wait(false);
          receive(f);
        },
      });
      connection.current = conn;
      if (room.host) conn.update({ ...initial, lineup: room.lineup, version: room.version });
    }, 0);
    const grace = setTimeout(() => network((current) => current ?? false), 5000);
    const timer = setInterval(() => {
      if (!controls) wait(Date.now() - last > 14000);
    }, 2000);
    return () => {
      clearTimeout(grace);
      clearTimeout(setup);
      clearInterval(timer);
      connection.current?.close();
      connection.current = null;
    };
  }, [room, controls]);
  useEffect(() => {
    if (room.host) connection.current?.update({ ...state, lineup: room.lineup, version: room.version });
  }, [room, state]);
  const live = controls ? state : frame;
  const current = live?.index ?? 0;
  const mismatch = !controls && !!frame && version !== frame.version;
  const slide = slides[current];
  const ended = frame?.ended;
  const available = !!live && !!slide && !mismatch && !ended;
  const [projected, setProjected] = useState(false);
  useEffect(() => {
    if (screen && available) setProjected(true);
  }, [screen, available]);
  const move = (index: number) =>
    set((old) => ({
      ...old,
      index: Math.max(0, Math.min(slides.length - 1, index)),
      cue: '',
      revision: old.revision + 1,
    }));
  const closeScreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    setProjected(false);
    display(false);
  };
  useEffect(() => {
    if (!controls || locked || !['live', 'presentation'].includes(activeModule)) return;
    const handle = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.matches('input,textarea,select') || e.repeat) return;
      if (['ArrowRight', 'PageDown', 'ArrowLeft', 'PageUp'].includes(e.key)) {
        e.preventDefault();
        move(current + (['ArrowRight', 'PageDown'].includes(e.key) ? 1 : -1));
      }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [controls, locked, current, slides.length, activeModule]);
  const leaveNow = async () => {
    if (room.host && !confirm('End this live session for everyone?')) return;
    try {
      await connection.current?.end();
    } finally {
      leave();
    }
  };
  const words = available && !live?.blank ? slide.lyrics : '';
  return (
    <div className="ws ws-page">
      <div className="ws-row ws-between ws-wrap">
        <span className="ws-tag">
          {online ? <Wifi /> : <WifiOff />}
          {room.local
            ? 'Standalone'
            : online === null
              ? 'Connecting…'
              : online
                ? 'Connected'
                : 'Local tabs only'}
          {room.host && ' · ' + count + ' joined'}
        </span>
        <button onClick={leaveNow}>{room.host ? 'End session' : 'Leave'}</button>
      </div>
      <div className={controls ? 'ws-columns ws-remote' : 'ws-stack'}>
        <div className="ws-stack">
          {room.host && <Invite code={room.code} />}
          {stale && !ended && <p role="status">Waiting for controller. Keeping the last slide.</p>}
          {!available ? (
            <section className="ws-box">
              <h3>{ended ? 'Session ended' : mismatch ? 'Sync needed' : 'Waiting for controller'}</h3>
              <p>
                {ended
                  ? 'Leave to join another service.'
                  : mismatch
                    ? 'The song library or lineup on this device differs. Reconnect and refresh before projecting.'
                    : 'Check your code and connection. Keep the remote open.'}
              </p>
            </section>
          ) : (
            <section className="ws-box ws-stack">
              <div className="ws-row ws-between">
                <span className="ws-tag">
                  {current + 1} / {slides.length} · {slide.label}
                </span>
                <strong>Key {slide.key}</strong>
              </div>
              <h2>{slide.title}</h2>
              {live.cue && (
                <div role="status" key={live.revision} className="ws-cue">
                  {live.cue}
                </div>
              )}
              {slide.chords && <pre>{slide.chords}</pre>}
              <div className={'ws-preview ws-theme-' + live.theme}>
                {live.blank ? 'Screen blanked' : words || 'No lyrics · projector stays blank'}
              </div>
              <small>
                {slides[current + 1]
                  ? 'Next · ' + slides[current + 1].title + ' / ' + slides[current + 1].label
                  : 'Last section'}
              </small>
              <button onClick={() => display(true)}>
                <ScreenShare />
                Project lyrics
              </button>
            </section>
          )}
        </div>
        {controls && (
          <div className="ws-stack">
            <section className="ws-box ws-stack">
              <div className="ws-row ws-between">
                <h3>Remote</h3>
                <button aria-pressed={locked} onClick={() => lock(!locked)}>
                  {locked ? <Unlock /> : <Lock />}
                  {locked ? 'Unlock' : 'Lock'}
                </button>
              </div>
              <fieldset disabled={locked} className="ws-stack">
                <div className="ws-pair">
                  <button disabled={!current} onClick={() => move(current - 1)}>
                    <ChevronLeft />
                    Back
                  </button>
                  <button
                    className="ws-main"
                    disabled={current >= slides.length - 1}
                    onClick={() => move(current + 1)}
                  >
                    Next
                    <ChevronRight />
                  </button>
                </div>
                <select
                  aria-label="Current song"
                  value={slide.songIndex}
                  onChange={(e) => move(slides.findIndex((s) => s.songIndex === +e.target.value))}
                >
                  {slides.map(
                    (s, i) =>
                      slides[i - 1]?.songIndex !== s.songIndex && (
                        <option value={s.songIndex} key={i}>
                          {s.songIndex + 1}. {s.title}
                        </option>
                      )
                  )}
                </select>
                <div className="ws-pair">
                  {slides.map(
                    (s, i) =>
                      s.songIndex === slide.songIndex && (
                        <button key={i} aria-pressed={i === current} onClick={() => move(i)}>
                          {s.label}
                        </button>
                      )
                  )}
                </div>
                {!room.local && (
                  <>
                    <h4>Band cues · hidden on projector</h4>
                    <div className="ws-pair">
                      {cues.map((c) => (
                        <button
                          key={c}
                          onClick={() => set({ ...state, cue: c, revision: state.revision + 1 })}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                    {state.cue && <button onClick={() => set({ ...state, cue: '' })}>Clear cue</button>}
                  </>
                )}
                <h4>Projector</h4>
                <div className="ws-row ws-wrap">
                  {themes.map((v, i) => (
                    <button
                      key={v}
                      aria-pressed={i === state.theme}
                      onClick={() => set({ ...state, theme: i })}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <button aria-pressed={state.blank} onClick={() => set({ ...state, blank: !state.blank })}>
                  {state.blank ? <Eye /> : <EyeOff />}
                  {state.blank ? 'Show lyrics' : 'Blank screen'}
                </button>
              </fieldset>
            </section>
          </div>
        )}
      </div>
      {visible && screen && (available || projected) && (
        <Projection
          words={words}
          theme={live?.theme ?? 3}
          exit={closeScreen}
          advance={controls && !locked ? (step) => move(current + step) : undefined}
        />
      )}
    </div>
  );
}

export function Stage({ visible }: { visible: boolean }) {
  const { lineups, songs, currentUser, isAdmin, activeModule, activeLineupId, setActiveModule } =
    useWorship();
  const [room, start] = useState<Room | null>(null);
  const [project, show] = useState(false);
  const [id, select] = useState('');
  useEffect(() => {
    if (!visible) select('');
  }, [activeLineupId, visible]);
  const [code, enter] = useState(invite);
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const standalone = activeModule === 'presentation';
  const available = getSortedUpcomingLineups(lineups).filter((l) => l.songs?.length);
  const lineup = available.find((l) => l.id === (id || activeLineupId)) || available[0];
  const allowed =
    isAdmin ||
    lineup?.worship_leader_id === currentUser.id ||
    lineup?.worship_leaders?.some((p) => p.id === currentUser.id);
  async function launch() {
    if (!lineup || busy || (!standalone && !allowed)) return;
    setBusy(true);
    try {
      const slides = buildSlides(lineup, songs);
      const host = standalone ? null : await makeHost();
      show(false);
      start({
        host,
        code: host?.code || '',
        local: standalone,
        lineup: lineup.id,
        slides,
        version: host ? await digest(JSON.stringify(slides)) : '',
      });
    } catch {
      fail('Use a secure HTTPS connection to start a session.');
    } finally {
      setBusy(false);
    }
  }
  function join(projection: boolean) {
    if (!crypto.subtle || !crypto.randomUUID) return fail('Join from a secure HTTPS connection.');
    if (!/^[0-9A-F]{16}$/.test(normalize(code)))
      return fail('Enter the 16-character code shown on the remote.');
    show(projection);
    start({ host: null, code: normalize(code), local: false, lineup: '', slides: [], version: '' });
  }
  function leave() {
    start(null);
    enter('');
    fail('');
    const url = new URL(location.href);
    url.searchParams.delete('room');
    history.replaceState(history.state, '', url);
  }
  if (room)
    return (
      <div hidden={!visible}>
        <Session room={room} project={project} leave={leave} />
      </div>
    );
  if (!visible) return null;
  const joinBox = (
    <section className="ws-box ws-stack">
      <span className="ws-tag">
        <Users /> Join a session
      </span>
      <h2>Follow the leader</h2>
      <p>Scan the remote’s QR code or enter its session code here.</p>
      <input
        aria-label="Session code"
        placeholder="Enter session code"
        autoCapitalize="characters"
        value={code}
        onChange={(e) => {
          enter(e.target.value);
          fail('');
        }}
      />
      <div className="ws-pair">
        <button onClick={() => join(false)}>
          <Users />
          Follow
        </button>
        <button className="ws-main" onClick={() => join(true)}>
          <MonitorPlay />
          Project lyrics
        </button>
      </div>
      <small>Only the remote can change sections. The projector shows lyrics only.</small>
    </section>
  );
  return (
    <div className="ws ws-page">
      <header>
        <span className="ws-tag">{standalone ? <MonitorPlay /> : <Radio />} Worship team</span>
        <h1>{standalone ? 'Presentation' : 'Live Worship'}</h1>
        <p>
          {standalone
            ? 'Display lyrics on a TV or projector. Tap the screen for controls.'
            : 'Use your phone as the remote. Keep this tab open throughout the service.'}
        </p>
      </header>
      {error && <p role="alert">{error}</p>}
      <div className="ws-columns">
        {invite && joinBox}
        <section className="ws-box ws-stack">
          <span className="ws-tag">
            <Smartphone />
            {standalone ? 'Standalone' : 'Controller'}
          </span>
          <h2>{standalone ? 'Present a lineup' : 'Lead a session'}</h2>
          {lineup ? (
            <>
              <select aria-label="Service lineup" value={lineup.id} onChange={(e) => select(e.target.value)}>
                {available.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title} · {l.service_date} · {l.service_time}
                  </option>
                ))}
              </select>
              <p>
                {lineup.songs.length} songs · {lineup.worship_leader_name}
              </p>
              {lineup.songs.some((item) => !songs.find((s) => s.id === item.song_id)?.lyrics?.trim()) && (
                <small>Some songs have no lyrics. Add them in Songs before projecting.</small>
              )}
              <button className="ws-main" disabled={busy || (!standalone && !allowed)} onClick={launch}>
                {standalone ? 'Open presentation' : 'Start live session'}
                <ArrowRight />
              </button>
              {!standalone && !allowed && (
                <small>Ask the assigned leader or an admin to start this session.</small>
              )}
              <small>
                {standalone
                  ? 'Use arrows or a presentation clicker to change slides.'
                  : 'Online sync requires internet. Join on the other devices after starting.'}
              </small>
            </>
          ) : (
            <>
              <p>Publish an upcoming lineup with at least one song to begin.</p>
              <button onClick={() => setActiveModule('lineups')}>
                Open Lineups
                <ArrowRight />
              </button>
            </>
          )}
        </section>
        {!invite && joinBox}
      </div>
    </div>
  );
}
