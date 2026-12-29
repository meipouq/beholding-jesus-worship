import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play,
  Pause,
  Minus,
  Plus,
  AudioLines,
  FilePenLine,
  Music2,
  Video,
  ArrowDown,
  Guitar,
  Piano,
} from 'lucide-react';
import type { Song } from '../types';
import { useWorship } from '../context/WorshipContext';
import { SongEditModal } from '../components/songs/SongEditModal';
import { youtubeVideoId } from '../utils/lineupCard';
import { partsOf, notes, transpose, pitch, chordTones, fingering } from './music';
import './studio.css';

function Diagram({ name, instrument }: { name: string; instrument: string }) {
  const tones = chordTones(name);
  const keys = instrument === 'Keys';
  const frets = keys ? [] : fingering(name, instrument === 'Ukulele');
  const start = Math.max(1, ...frets.map((f) => f - 3));
  const span = 86 / (frets.length - 1);
  const white = [0, 2, 4, 5, 7, 9, 11];
  return (
    <figure>
      <figcaption>{name}</figcaption>
      {keys && tones.length ? (
        <svg viewBox="0 0 118 90" role="img" aria-label={tones.map((t) => notes[t]).join(' ')}>
          {white.map((n, i) => (
            <rect
              key={n}
              x={i * 16 + 3}
              y="13"
              width="15"
              height="65"
              rx="2"
              fill={tones.includes(n) ? '#ffc15b' : '#f4ebdc'}
            />
          ))}
          {[1, 3, 6, 8, 10].map((n, i) => (
            <rect
              key={n}
              x={[14, 30, 62, 78, 94][i]}
              y="13"
              width="10"
              height="39"
              rx="2"
              stroke="#17120e"
              fill={tones.includes(n) ? '#ffb137' : '#19140f'}
            />
          ))}
        </svg>
      ) : frets.length ? (
        <svg
          viewBox="0 0 118 90"
          role="img"
          aria-label={'Frets ' + frets.map((f) => (f < 0 ? 'muted' : f)).join(' ')}
        >
          {start > 1 && (
            <text x="1" y="28">
              {start}
            </text>
          )}
          {[0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              d={'M19 ' + (18 + i * 16) + 'h86'}
              stroke="#9d8768"
              strokeWidth={i === 0 && start === 1 ? 3 : 1}
            />
          ))}
          {frets.map((f, i) => (
            <g key={i} transform={'translate(' + (19 + i * span) + ',0)'}>
              <path d="M0 18v64" stroke="#bba88a" />
              {f < 1 ? (
                <text textAnchor="middle" y="12">
                  {f < 0 ? '×' : '○'}
                </text>
              ) : (
                <circle cy={26 + (f - start) * 16} r="5.8" fill="#ffcb73" />
              )}
            </g>
          ))}
        </svg>
      ) : (
        <small>Shape unavailable</small>
      )}
    </figure>
  );
}

function Metronome({ song }: { song: Song }) {
  const [tempo, setTempo] = useState(Math.min(240, Math.max(30, song.tempo_bpm || 80)));
  const [playing, start] = useState(false);
  const [beat, setBeat] = useState(-1);
  const [error, setError] = useState('');
  const ctx = useRef<AudioContext | null>(null);
  const beats = Number(song.time_signature?.split('/')[0]) || 4;
  const count = beats > 12 ? 4 : beats;
  useEffect(
    () => () => {
      void ctx.current?.close();
    },
    []
  );
  useEffect(() => {
    const audio = ctx.current;
    if (!playing || !audio) return;
    let next = audio.currentTime + 0.03,
      index = 0;
    const timers = new Set<number>();
    const volume = audio.createGain();
    volume.connect(audio.destination);
    const tick = () => {
      if (next < audio.currentTime) next = audio.currentTime + 0.01;
      while (next < audio.currentTime + 0.1) {
        const osc = audio.createOscillator(),
          gain = audio.createGain();
        const step = index++ % count;
        osc.frequency.value = step === 0 ? 1250 : 840;
        gain.gain.setValueAtTime(0.12, next);
        gain.gain.exponentialRampToValueAtTime(0.0001, next + 0.045);
        osc.connect(gain).connect(volume);
        osc.start(next);
        osc.stop(next + 0.05);
        const id = window.setTimeout(
          () => {
            setBeat(step);
            timers.delete(id);
          },
          (next - audio.currentTime) * 1000
        );
        timers.add(id);
        next += 60 / tempo;
      }
    };
    tick();
    const timer = setInterval(tick, 25);
    return () => {
      clearInterval(timer);
      timers.forEach((t) => clearTimeout(t));
      volume.disconnect();
    };
  }, [playing, tempo, count]);
  async function toggle() {
    if (playing) {
      start(false);
      return;
    }
    try {
      ctx.current ??= new AudioContext();
      await ctx.current.resume();
      start(true);
      setError('');
    } catch {
      setError('Audio unavailable. Check browser sound settings.');
    }
  }
  return (
    <section className="ws-box ws-stack">
      <div className="ws-row ws-between">
        <h3>Metronome</h3>
        <div className="ws-beats">
          {Array.from({ length: count }, (_, i) => (
            <i key={i} className={playing && beat === i ? 'on' : ''} />
          ))}
        </div>
      </div>
      <div className="ws-row ws-between">
        <button className="ws-main" onClick={toggle}>
          {playing ? <Pause /> : <Play />}
          {playing ? 'Stop' : 'Start'}
        </button>
        <button aria-label="Slower" disabled={tempo <= 30} onClick={() => setTempo(tempo - 1)}>
          <Minus />
        </button>
        <strong>{tempo} BPM</strong>
        <button aria-label="Faster" disabled={tempo >= 240} onClick={() => setTempo(tempo + 1)}>
          <Plus />
        </button>
      </div>
      <input
        type="range"
        aria-label="Tempo"
        min={30}
        max={240}
        value={tempo}
        onChange={(e) => setTempo(+e.target.value)}
      />
      {error && <p>{error}</p>}
    </section>
  );
}

function Sheet({ song, edit }: { song: Song; edit: () => void }) {
  const { playVideo } = useWorship();
  const [instrument, choose] = useState('Guitar');
  const [shift, change] = useState(0);
  const [scroll, run] = useState(false);
  const [speed, setSpeed] = useState(25);
  const viewport = useRef<HTMLDivElement>(null);
  const [scrollable, enableScroll] = useState(false);
  const original = pitch(song.original_key);
  const key = shift === 0 ? song.original_key : notes[(original + shift + 12) % 12];
  const parts = useMemo(
    () => partsOf(song).map((p) => ({ ...p, chart: transpose(p.chords, shift, key?.includes('b')) })),
    [song, shift, key]
  );
  const names = Array.from(new Set(parts.flatMap((p) => p.chart.chords)));
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const observer = new ResizeObserver(() => enableScroll(el.scrollHeight > el.clientHeight + 1));
    observer.observe(el);
    return () => observer.disconnect();
  }, [parts]);
  useEffect(() => {
    const el = viewport.current;
    if (!scroll || !el) return;
    let last = performance.now(),
      y = el.scrollTop,
      frame = 0;
    const step = (time: number) => {
      if (Math.abs(el.scrollTop - y) > 2) y = el.scrollTop;
      y += (speed * (time - last)) / 1000;
      last = time;
      el.scrollTop = y;
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) run(false);
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [scroll, speed]);
  return (
    <div className="ws-columns">
      <div className="ws-stack">
        <section className="ws-box ws-stack">
          <div className="ws-row ws-between">
            <span className="ws-tag">Practice key</span>
            <button disabled={!shift} onClick={() => change(0)}>
              Reset
            </button>
          </div>
          <div className="ws-row ws-between">
            <button
              aria-label="Transpose down"
              onClick={() => change((shift + 11) % 12)}
              disabled={original < 0}
            >
              <Minus />
            </button>
            <strong className="ws-key">{key}</strong>
            <button
              aria-label="Transpose up"
              onClick={() => change((shift + 1) % 12)}
              disabled={original < 0}
            >
              <Plus />
            </button>
          </div>
          <small>Original {song.original_key} · Changes stay in practice</small>
        </section>
        <Metronome song={song} />
      </div>
      <div className="ws-stack">
        <section className="ws-box ws-stack">
          <div className="ws-row ws-between ws-wrap">
            <h3>Song sheet</h3>
            <div className="ws-row">
              {youtubeVideoId(song.youtube_url) && (
                <button onClick={() => playVideo(song.title, song.youtube_url!)}>
                  <Video />
                  Reference
                </button>
              )}
              <button onClick={edit}>
                <FilePenLine />
                Edit song
              </button>
            </div>
          </div>
          {parts.length ? (
            <>
              {scrollable && (
                <div className="ws-row">
                  <button
                    onClick={() => {
                      const el = viewport.current!;
                      if (el.scrollHeight <= el.clientHeight) {
                        return;
                      }
                      if (!scroll && el.scrollTop + el.clientHeight >= el.scrollHeight - 1) el.scrollTop = 0;
                      run(!scroll);
                    }}
                  >
                    {scroll ? <Pause /> : <ArrowDown />}
                    {scroll ? 'Pause' : 'Auto-scroll'}
                  </button>
                  <input
                    type="range"
                    aria-label="Scroll speed"
                    min={5}
                    max={80}
                    value={speed}
                    onChange={(e) => setSpeed(+e.target.value)}
                  />
                </div>
              )}
              <div className="ws-sheet" ref={viewport}>
                {parts.map((p, i) => (
                  <div key={i}>
                    <h4>{p.label}</h4>
                    {p.chart.text && <pre>{p.chart.text}</pre>}
                    <p>{p.lyrics}</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p>Open Edit song → Lyrics &amp; chords → Sections to build this sheet.</p>
          )}
        </section>
        {names.length > 0 && (
          <section className="ws-box ws-stack">
            <h3>Chord shapes</h3>
            <div className="ws-row ws-wrap">
              {['Guitar', 'Ukulele', 'Keys'].map((v) => (
                <button key={v} aria-pressed={instrument === v} onClick={() => choose(v)}>
                  {v === 'Keys' ? <Piano /> : <Guitar />}
                  {v}
                </button>
              ))}
            </div>
            <div className="ws-shapes">
              {names.map((n) => (
                <Diagram key={n} name={n} instrument={instrument} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export function Practice() {
  const { songs, saveSong, practiceSongId, setPracticeSongId } = useWorship();
  const [editing, edit] = useState(false);
  const song = songs.find((s) => s.id === practiceSongId) || songs[0];
  return (
    <div className="ws ws-page">
      <header>
        <span className="ws-tag">
          <AudioLines /> Rehearsal
        </span>
        <h1>Practice Studio</h1>
        {song ? (
          <select
            aria-label="Practice song"
            value={song.id}
            onChange={(e) => setPracticeSongId(e.target.value)}
          >
            {songs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} · {s.artist}
              </option>
            ))}
          </select>
        ) : (
          <button className="ws-main" onClick={() => edit(true)}>
            <Music2 />
            Add your first song
          </button>
        )}
      </header>
      {song && (
        <Sheet song={song} key={song.id + song.original_key + song.tempo_bpm} edit={() => edit(true)} />
      )}
      {editing && (
        <SongEditModal
          song={song || null}
          onSave={(s) => {
            saveSong(s);
            setPracticeSongId(s.id);
          }}
          onClose={() => edit(false)}
        />
      )}
    </div>
  );
}
