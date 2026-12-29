import type { Song, ServiceLineup } from '../types';

export type Part = { label: string; lyrics: string; chords: string };
export const labels = [
  'Intro',
  'Verse 1',
  'Verse 2',
  'Pre-Chorus',
  'Chorus',
  'Bridge',
  'Instrumental',
  'Outro',
];
export const notes = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const flats = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const sharps = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function pitch(note: string) {
  const root =
    (note || '')
      .replace('♭', 'b')
      .replace('♯', '#')
      .match(/^[A-G][#b]?/)?.[0] || '';
  return Math.max(flats.indexOf(root), sharps.indexOf(root));
}
const qualities: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  min: [0, 3, 7],
  maj: [0, 4, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  sus: [0, 5, 7],
  sus4: [0, 5, 7],
  sus2: [0, 2, 7],
  add9: [0, 2, 4, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  '6': [0, 4, 7, 9],
};
const chordPattern =
  /^([A-G][#b♭♯]?)(maj7|maj|min|m7|m|sus[24]?|add9|dim|aug|7|6|9|m9|maj9|11|13|5)?(?:\/([A-G][#b♭♯]?))?$/;
export function transpose(chart: string, steps: number, preferFlats = false) {
  const scale = preferFlats ? flats : sharps;
  const move = (s: string) => scale[(pitch(s) + steps + 120) % 12];
  const chords = new Set<string>();
  const text = chart.replace(/[^\s|,()[\]]+/g, (token) => {
    const match = token.match(chordPattern);
    if (!match) return token;
    const [, root, quality, bass] = match;
    const shifted = steps % 12 === 0 ? token : move(root) + (quality || '') + (bass ? '/' + move(bass) : '');
    chords.add(shifted);
    return shifted;
  });
  return { text, chords: Array.from(chords) };
}

export function chordTones(chord: string) {
  const match = chord.match(chordPattern);
  if (!match || match[3] || !qualities[match[2] || '']) return [];
  return qualities[match[2] || ''].map((n) => (pitch(match[1]) + n) % 12);
}

// Search compact voicings in standard tuning, from the lowest string to the highest.
export function fingering(chord: string, ukulele: boolean) {
  const tones = chordTones(chord);
  if (!tones.length) return [];
  const tuning = ukulele ? [7, 0, 4, 9] : [4, 9, 2, 7, 11, 4];
  let best: number[] = [];
  let score = Infinity;
  function visit(frets: number[], played: number[], base: number) {
    if (frets.length === tuning.length) {
      if (!tones.every((n) => played.includes(n))) return;
      const held = frets.filter((n) => n > 0);
      const highest = Math.max(0, ...held);
      const lowest = Math.min(...held);
      if (highest - lowest > 3) return;
      const fingers =
        held.length > 4 && !frets.includes(0) ? 1 + held.filter((n) => n !== lowest).length : held.length;
      if (fingers > 4) return;
      const cost = highest * 3 + held.length + frets.filter((f) => f < 0).length * 2;
      if (cost < score) {
        score = cost;
        best = frets;
      }
      return;
    }
    if (!ukulele && !played.length && frets.length < 3) visit([...frets, -1], played, base);
    for (let f = base; f <= base + 3; f++) {
      const note = (tuning[frets.length] + f) % 12;
      if (!tones.includes(note) || (!ukulele && !played.length && note !== tones[0])) continue;
      visit([...frets, f], [...played, note], base);
    }
  }
  for (let base = 0; base <= 9; base++) visit([], [], base);
  return best;
}

function split(raw: string) {
  const lines = raw.replace(/\r/g, '').split('\n');
  const heading = (line: string) => {
    const tag = line.trim().match(/^\[([^[\]]{1,60})\]$/)?.[1];
    if (tag && !chordPattern.test(tag)) return tag;
    return line
      .trim()
      .match(
        /^((?:verse|chorus|pre[- ]?chorus|bridge|intro|outro|instrumental|refrain|tag)(?:\s+\d+)?)\s*:?$/i
      )?.[1];
  };
  if (!raw.trim()) return [];
  const explicit = lines.some((line) => line.trim().startsWith('[') && heading(line));
  if (!lines.some(heading))
    return lines
      .join('\n')
      .split(/\n\s*\n/)
      .filter((body) => body.trim())
      .map((body, i) => ({ label: 'Section ' + (i + 1), body }));
  const parts: { label: string; body: string }[] = [];
  let current: string[] = [];
  let label = '';
  function save() {
    if (label || current.join('').trim())
      parts.push({ label: label || 'Section 1', body: current.join('\n').replace(/^\n+|\n+$/g, '') });
  }
  for (const line of lines) {
    const next = explicit && !line.trim().startsWith('[') ? undefined : heading(line);
    if (next) {
      save();
      label = next;
      current = [];
    } else current.push(line);
  }
  save();
  return parts;
}

export function partsOf(song: Pick<Song, 'lyrics' | 'chords'>): Part[] {
  const words = split(song.lyrics || '');
  const charts = split(song.chords || '');
  const parts = words.map(({ label, body }) => ({ label, lyrics: body, chords: '' }));
  const used = new Set<number>();
  charts.forEach(({ label, body }, i) => {
    let index = words.findIndex((p, n) => !used.has(n) && p.label.toLowerCase() === label.toLowerCase());
    if (
      index < 0 &&
      words[i] &&
      !used.has(i) &&
      (label.startsWith('Section ') || words[i].label.startsWith('Section '))
    )
      index = i;
    if (index < 0) parts.push({ label, lyrics: '', chords: body });
    else {
      used.add(index);
      parts[index].chords = body;
      if (parts[index].label.startsWith('Section ')) parts[index].label = label;
    }
  });
  return parts;
}

export function serialize(parts: Part[]) {
  const field = (key: 'lyrics' | 'chords') =>
    parts.map((p) => '[' + (p.label.trim() || 'Section') + ']\n' + p[key]).join('\n\n');
  return { lyrics: field('lyrics'), chords: parts.some((p) => p.chords.trim()) ? field('chords') : '' };
}

export function buildSlides(lineup: ServiceLineup, songs: Song[]) {
  return (lineup.songs || []).flatMap((item, songIndex) => {
    const song = songs.find((s) => s.id === item.song_id);
    const original = song?.original_key || item.original_key;
    const key = item.selected_key || original || '—';
    const shift = pitch(key) >= 0 && pitch(original) >= 0 ? pitch(key) - pitch(original) : 0;
    const parts = song ? partsOf(song) : [];
    if (!parts.length) parts.push({ label: 'Song', lyrics: '', chords: '' });
    return parts.flatMap((part) => {
      const lines = part.lyrics
        .replace(/\[([^\]]+)\]/g, (token, name) => (chordPattern.test(name) ? '' : token))
        .trim()
        .split('\n');
      const pages = Math.ceil(lines.length / 4);
      return Array.from({ length: pages }, (_, page) => ({
        title: item.title,
        key,
        songIndex,
        label: part.label + (pages > 1 ? ' · ' + (page + 1) + '/' + pages : ''),
        lyrics: lines.slice(page * 4, page * 4 + 4).join('\n'),
        chords: transpose(part.chords, shift, key?.includes('b')).text,
      }));
    });
  });
}
export type Slide = ReturnType<typeof buildSlides>[number];
