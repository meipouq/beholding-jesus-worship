import { useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react';
import { labels, partsOf, serialize, type Part } from './music';
import './studio.css';

export function SectionEditor({
  lyrics,
  chords,
  onChange,
}: {
  lyrics: string;
  chords: string;
  onChange: (fields: { lyrics: string; chords: string }) => void;
}) {
  const [parts, setParts] = useState(() => partsOf({ lyrics, chords }));
  const [current, select] = useState(0);
  const part = parts[current];
  function commit(next: Part[], index = current) {
    setParts(next);
    select(index);
    onChange(serialize(next));
  }
  function update(patch: Partial<Part>) {
    commit(parts.map((p, i) => (i === current ? { ...p, ...patch } : p)));
  }
  function move(delta: number) {
    const next = [...parts];
    next.splice(current, 1);
    next.splice(current + delta, 0, part);
    commit(next, current + delta);
  }
  return (
    <div className="ws ws-editor">
      <p>Build the song in performance order. Each section becomes a live control.</p>
      {parts.length > 0 && (
        <div className="ws-row ws-wrap">
          {parts.map((p, i) => (
            <button type="button" key={i} aria-pressed={current === i} onClick={() => select(i)}>
              {i + 1} · {p.label || 'Section'}
            </button>
          ))}
        </div>
      )}
      {part && (
        <>
          <div className="ws-row ws-wrap">
            <input
              aria-label="Section name"
              maxLength={60}
              value={part.label}
              placeholder="Section name"
              onChange={(e) => update({ label: e.target.value.replace(/[\[\]]/g, '') })}
            />
            <button type="button" aria-label="Move section up" disabled={!current} onClick={() => move(-1)}>
              <ArrowUp />
            </button>
            <button
              type="button"
              aria-label="Move section down"
              disabled={current === parts.length - 1}
              onClick={() => move(1)}
            >
              <ArrowDown />
            </button>
            <button
              type="button"
              aria-label="Repeat section"
              onClick={() => commit([...parts, { ...part }], parts.length)}
            >
              <Copy />
            </button>
            <button
              type="button"
              aria-label="Remove section"
              onClick={() => {
                if ((part.lyrics || part.chords) && !confirm('Remove this section?')) return;
                commit(
                  parts.filter((_, i) => i !== current),
                  Math.max(current - 1, 0)
                );
              }}
            >
              <Trash2 />
            </button>
          </div>
          <label>
            Lyrics for projection
            <textarea rows={4} value={part.lyrics} onChange={(e) => update({ lyrics: e.target.value })} />
          </label>
          <label>
            Chords for the band
            <textarea
              className="song-chords"
              rows={3}
              value={part.chords}
              spellCheck={false}
              onChange={(e) => update({ chords: e.target.value })}
            />
          </label>
        </>
      )}
      <div className="ws-row">
        <Plus />
        <select
          aria-label="Add section"
          value=""
          onChange={(e) =>
            commit([...parts, { label: e.target.value, lyrics: '', chords: '' }], parts.length)
          }
        >
          <option value="" disabled>
            Add section…
          </option>
          {[...labels, 'Custom'].map((label) => (
            <option key={label}>{label}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
