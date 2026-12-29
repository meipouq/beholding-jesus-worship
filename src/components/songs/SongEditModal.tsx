import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  FileMusic,
  Mic2,
  Music2,
  SlidersHorizontal,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { Song } from '../../types';
import { useWorship } from '../../context/WorshipContext';
import './song-editor.css';
import { SectionEditor } from '../../studio/SectionEditor';

const KEYS = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];
const QUICK_KEYS = ['C', 'D', 'E', 'F', 'G', 'A', 'Bb'];
const TIMES = ['4/4', '3/4', '6/8', '2/4'];

interface SongEditModalProps {
  song: Song | null;
  onClose: () => void;
  onSave: (song: Song) => void;
}

function Section({
  icon: Icon,
  title,
  summary,
  children,
}: React.PropsWithChildren<{ icon: LucideIcon; title: string; summary: string }>) {
  return (
    <details className="song-extra">
      <summary>
        <Icon />
        <span>
          {title}
          <small>{summary}</small>
        </span>
        <ChevronDown />
      </summary>
      <div>{children}</div>
    </details>
  );
}

function options(choices: string[], selected: string) {
  // Keep legacy keys and categories visible when editing older library entries.
  return Array.from(new Set([...choices, selected].filter(Boolean))).map((value) => (
    <option key={value} value={value}>
      {value}
    </option>
  ));
}

export function SongEditModal({ song, onClose, onSave }: SongEditModalProps) {
  const { categories, members, currentUser, checkDuplicateSong } = useWorship();
  const dialog = useRef<HTMLDialogElement>(null);
  const [initial] = useState(() => ({
    title: song?.title ?? '',
    artist: song?.artist ?? '',
    composer: song?.composer ?? '',
    genre: song?.genre ?? '',
    category: song?.category || categories[0]?.name || 'Joyful',
    original_key: song?.original_key || 'G',
    tempo: song?.tempo_bpm?.toString() ?? '',
    time_signature: song?.time_signature || '4/4',
    youtube_url: song?.youtube_url ?? '',
    lyrics: song?.lyrics ?? '',
    chords: song?.chords ?? '',
    song_notes: song?.song_notes ?? '',
    vocal_keys: song?.vocal_keys ?? {},
  }));
  const [draft, setDraft] = useState(initial);
  const [tab, setTab] = useState<'Lyrics' | 'Chords' | 'Both' | 'Sections'>(
    song?.chords && !song.lyrics ? 'Chords' : 'Lyrics'
  );
  const [discard, setDiscard] = useState(false);
  const [query, setQuery] = useState('');
  const { title, artist, category, original_key: key, vocal_keys: keys } = draft;
  const duplicate = title.trim() && artist.trim() ? checkDuplicateSong(title, artist, song?.id) : null;
  const singers = members.filter((m) => m.vocal_range !== 'Instrumentalist');
  const matched = singers.filter((m) => m.name.toLowerCase().includes(query.trim().toLowerCase()));
  const custom = singers.filter((m) => keys[m.id]).length;
  const contents = [
    draft.lyrics.trim() && 'Lyrics',
    draft.chords.trim() && 'Chords',
    draft.song_notes.trim() && 'Notes',
  ].filter(Boolean);
  const bind = (field: Exclude<keyof typeof draft, 'vocal_keys'>) => ({
    value: draft[field],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const value = event.target.value;
      setDraft((prev) => ({ ...prev, [field]: value }));
    },
  });
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector('h2')?.focus({ preventScroll: true });
    return () => el.close();
  }, []);
  const cancel = () => {
    if (discard) setDiscard(false);
    else if (JSON.stringify(draft) !== JSON.stringify(initial)) setDiscard(true);
    else onClose();
  };
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (discard || !title.trim() || !artist.trim()) return;
    const now = new Date().toISOString();
    onSave({
      id: song?.id ?? 'song-' + Date.now(),
      title: title.trim(),
      artist: artist.trim(),
      category,
      original_key: key,
      composer: draft.composer.trim() || undefined,
      genre: draft.genre.trim() || undefined,
      tempo_bpm: draft.tempo ? Number(draft.tempo) : undefined,
      time_signature: draft.time_signature,
      youtube_url: draft.youtube_url.trim() || undefined,
      spotify_url: song?.spotify_url,
      lyrics: draft.lyrics,
      chords: draft.chords,
      song_notes: draft.song_notes.trim() || undefined,
      vocal_keys: keys,
      created_by: song?.created_by ?? currentUser.name,
      created_at: song?.created_at ?? now,
      updated_by: currentUser.name,
      updated_at: now,
    });
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="song-editor"
      aria-labelledby="song-heading"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) cancel();
      }}
    >
      <form
        onSubmit={submit}
        onInvalidCapture={(e) => {
          const section = (e.target as HTMLElement).closest('details');
          if (section) section.open = true;
        }}
      >
        <header>
          <span>
            <Music2 />
          </span>
          <div>
            <small>Song library</small>
            <h2 id="song-heading" tabIndex={-1}>{song ? 'Edit song' : 'Add song'}</h2>
          </div>
          <button type="button" aria-label="Close song editor" onClick={cancel}>
            <X />
          </button>
        </header>
        <div className="song-fields" inert={discard}>
          <div className="song-legend">
            Song details <small>Required</small>
          </div>
          <div className="song-pair">
            <label>
              Song title
              <input {...bind('title')} required pattern=".*\S.*" placeholder="Enter song title" />
            </label>
            <label>
              Artist or ministry
              <input {...bind('artist')} required pattern=".*\S.*" placeholder="Who performs it?" />
            </label>
          </div>
          {duplicate && (
            <p className="song-warning" role="status">
              <AlertTriangle />
              <span>
                <strong>Possible duplicate</strong>“{duplicate.title}” by {duplicate.artist} is already in{' '}
                {duplicate.category} in the key of {duplicate.original_key}.
              </span>
            </p>
          )}
          <div className="song-pair song-music">
            <label>
              Category
              <select {...bind('category')} required>
                {options(
                  categories.map((c) => c.name),
                  initial.category
                )}
              </select>
            </label>
            <label>
              Original key
              <select {...bind('original_key')} required>
                {options(KEYS, initial.original_key)}
              </select>
            </label>
          </div>
          <div className="song-quick" role="group" aria-label="Common keys">
            {QUICK_KEYS.map((k) => (
              <button
                type="button"
                key={k}
                aria-pressed={key === k}
                onClick={() => setDraft({ ...draft, original_key: k })}
              >
                {k}
              </button>
            ))}
          </div>
          <div className="song-legend">
            More details <small>Optional</small>
          </div>
          <Section
            icon={SlidersHorizontal}
            title="Music & credits"
            summary={[
              draft.tempo ? draft.tempo + ' BPM' : 'Tempo',
              draft.time_signature,
              draft.composer || 'Composer',
              draft.genre || 'Genre',
              draft.youtube_url ? 'Video added' : 'YouTube',
            ].join(' · ')}
          >
            <div className="song-pair song-music">
              <label>
                Tempo (BPM)
                <input {...bind('tempo')} type="number" min="1" inputMode="numeric" placeholder="e.g. 120" />
              </label>
              <label>
                Time signature
                <select {...bind('time_signature')}>{options(TIMES, initial.time_signature)}</select>
              </label>
            </div>
            <div className="song-pair">
              <label>
                Composer
                <input {...bind('composer')} placeholder="Who wrote the song?" />
              </label>
              <label>
                Genre
                <input {...bind('genre')} placeholder="e.g. Contemporary worship" />
              </label>
            </div>
            <label>
              YouTube link
              <input type="url" {...bind('youtube_url')} placeholder="https://www.youtube.com/…" />
            </label>
          </Section>
          <Section
            icon={FileMusic}
            title="Lyrics & chords"
            summary={
              contents.length ? contents.join(' · ') + ' added' : 'Add song text, chords or arrangement notes'
            }
          >
            <div className="song-tabs" role="group" aria-label="Show song text">
              {(['Lyrics', 'Chords', 'Both', 'Sections'] as const).map((t) => (
                <button type="button" key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                  {t}
                </button>
              ))}
            </div>
            {tab === 'Sections' ? <SectionEditor lyrics={draft.lyrics} chords={draft.chords}
              onChange={fields=>setDraft(prev=>({...prev,...fields}))}/> : <div className="song-pair">
              {tab !== 'Chords' && (
                <label>
                  Lyrics
                  <textarea
                    {...bind('lyrics')}
                    rows={7}
                    placeholder="Paste lyrics here. Leave a blank line between sections."
                  />
                </label>
              )}
              {tab !== 'Lyrics' && (
                <label>
                  Chords
                  <textarea
                    className="song-chords"
                    {...bind('chords')}
                    spellCheck={false}
                    rows={7}
                    placeholder="Paste your chord sheet here. Spacing is preserved."
                  />
                </label>
              )}
            </div>}
            <label>
              Arrangement notes
              <textarea
                rows={2}
                {...bind('song_notes')}
                placeholder="Add cues, repeats or transitions for the team."
              />
            </label>
          </Section>
          <Section
            icon={Mic2}
            title="Singer keys"
            summary={
              custom
                ? custom + ' custom · Default key ' + key
                : 'Everyone uses ' + key + ' unless you choose another key.'
            }
          >
            {singers.length > 5 && (
              <input
                type="search"
                aria-label="Find a singer"
                placeholder="Find a singer"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            )}
            {!matched.length && (
              <p>{singers.length ? 'No matching singers.' : 'No singers in the team directory yet.'}</p>
            )}
            {matched.map((m) => (
              <label className="song-singer" key={m.id}>
                <span>
                  {m.name}
                  <small>{m.vocal_range}</small>
                </span>
                <select
                  aria-label={'Key for ' + m.name}
                  value={keys[m.id] || ''}
                  onChange={(e) => {
                    const next = { ...keys };
                    if (e.target.value) next[m.id] = e.target.value;
                    else delete next[m.id];
                    setDraft({ ...draft, vocal_keys: next });
                  }}
                >
                  <option value="">Default ({key})</option>
                  {options(KEYS, initial.vocal_keys[m.id])}
                </select>
              </label>
            ))}
          </Section>
        </div>
        {discard ? (
          <footer key="discard" className="song-discard">
            <strong role="alert">Discard unsaved changes?</strong>
            <button type="button" autoFocus onClick={cancel}>
              Keep editing
            </button>
            <button type="button" onClick={onClose}>
              Discard
            </button>
          </footer>
        ) : (
          <footer key="save">
            <button type="button" onClick={cancel}>
              Cancel
            </button>
            <button type="submit">
              <Check />
              {song ? 'Save changes' : 'Add song'}
            </button>
          </footer>
        )}
      </form>
    </dialog>
  );
}
