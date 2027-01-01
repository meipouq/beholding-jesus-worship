import type { LineupSongItem, Song, TeamMember } from '../types';

function extractYouTubeVideoId(value?: string): string | undefined {
  if (!value?.trim()) return undefined;
  try {
    const raw = value.trim();
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    const [, path, segment] = url.pathname.split('/');
    let id: string | null | undefined;
    if (host === 'youtu.be') id = path;
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (path === 'watch') id = url.searchParams.get('v');
      else if (['embed', 'shorts', 'live'].includes(path)) id = segment;
    }
    if (id && /^[\w-]{11}$/.test(id)) return id;
  } catch {
    return undefined;
  }
  return undefined;
}

export interface ParsedLineupSong {
  id: string;
  title: string;
  artist: string;
  category: string;
  youtube_url: string;
  key?: string;
  notes?: string;
  matchedSong: Song | null;
  isNew: boolean;
  linkSource: 'pasted' | 'library' | 'missing';
}

export interface ParsedLineupResult {
  engine: 'gemini' | 'smart-parser';
  title: string;
  serviceDate: string | null; // YYYY-MM-DD
  serviceTime: string | null; // e.g. 9:00 AM
  leaders: TeamMember[];
  notes: string;
  songs: ParsedLineupSong[];
  summary: string;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const CATEGORY_ALIASES: Array<{ match: RegExp; canonical: string }> = [
  { match: /^(joyful|praise\s*&\s*joyful|opening\s*praise|fast\s*\/?\s*joyful)$/i, canonical: 'JOYFUL' },
  { match: /^(fast\s*praise|fast|upbeat|high\s*energy|praise)$/i, canonical: 'FAST PRAISE' },
  { match: /^(solemn|slow|worship|meditation|altar\s*call|prayer|response|communion)$/i, canonical: 'SOLEMN' },
  { match: /^(slow\s*worship|intimate\s*worship|intimate)$/i, canonical: 'SLOW WORSHIP' },
  { match: /^(uplifting|mid\s*tempo|mid-tempo|transitional|build\s*up)$/i, canonical: 'UPLIFTING' },
  { match: /^(hymns?|classic\s*hymns?)$/i, canonical: 'HYMNS' },
  { match: /^(thanksgiving|gratitude|pasasalamat)$/i, canonical: 'THANKSGIVING' },
  { match: /^(call\s*to\s*worship|opening|intro)$/i, canonical: 'CALL TO WORSHIP' },
  { match: /^(offertory|offering|giving|tithes?)$/i, canonical: 'OFFERTORY' },
  { match: /^(closing|benediction|outro|sending|final\s*song)$/i, canonical: 'CLOSING' },
  { match: /^(tagalog\s*worship|tagalog|filipino|opm)$/i, canonical: 'TAGALOG WORSHIP' },
  { match: /^(english\s*worship|english)$/i, canonical: 'ENGLISH WORSHIP' },
];

const NON_SONG_LINE = /^(?:✅|✓|☑|✔|done|ok|okay|noted|thanks|thank\s+you|forwarded|http|sent\s+from|pasted\s+from|\s*$)/i;

const TITLE_STOP_LINE = /\b(line\s*-?\s*up|set\s*-?\s*list|sunday\s+service|worship\s+service|midweek|prayer\s+meeting|youth\s+service|fellowship|rehearsal)\b/i;

export function normalizeSongText(value: string): string {
  return (value || '')
    .toLowerCase()
    .replace(/['’‘`"“”]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanYouTubeUrl(raw?: string): string {
  if (!raw?.trim()) return '';
  // Remove stray linebreaks/spaces Messenger sometimes inserts when wrapping URLs
  const compact = raw.replace(/\s+/g, '').replace(/[),.;]+$/, '');
  const id = extractYouTubeVideoId(compact);
  if (id) {
    return `https://youtu.be/${id}`;
  }
  return '';
}

export function extractYouTubeUrls(text: string): string[] {
  const results: string[] = [];
  const seen = new Set<string>();
  const urlPattern = /https?:\/\/(?:www\.|m\.|music\.)?(?:youtu\.be\/[A-Za-z0-9_-]{11}(?:[?&#][^\s<>]*)?|youtube\.com\/(?:watch\?[^\s<>]*|shorts\/[A-Za-z0-9_-]{11}[^\s<>]*|live\/[A-Za-z0-9_-]{11}[^\s<>]*|embed\/[A-Za-z0-9_-]{11}[^\s<>]*))/gi;
  let match: RegExpExecArray | null;
  while ((match = urlPattern.exec(text)) !== null) {
    const cleaned = cleanYouTubeUrl(match[0]);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      results.push(cleaned);
    }
  }
  return results;
}

function normalizeCategory(raw: string): string | null {
  const stripped = raw
    .replace(/^[\p{Extended_Pictographic}\s•●▪◦·*\-–—#]+/gu, '')
    .replace(/[:\-\s]+$/g, '')
    .replace(/\b(songs?|set|part|segment)\b$/i, '')
    .trim();

  if (!stripped || stripped.length > 32) return null;

  for (const entry of CATEGORY_ALIASES) {
    if (entry.match.test(stripped)) {
      return entry.canonical;
    }
  }

  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function extractServiceDate(text: string, referenceDate = new Date()): string | null {
  const refYear = referenceDate.getFullYear();

  // 1. ISO format YYYY-MM-DD
  const iso = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  // 2. Named month e.g. "JANUARY 3", "Jan 3, 2027", "January 3rd"
  const monthNames = Object.keys(MONTH_MAP).join('|');
  const named = text.match(new RegExp(`\\b(${monthNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(20\\d{2}))?\\b`, 'i'));
  if (named) {
    const month = MONTH_MAP[named[1].toLowerCase()];
    const day = Number(named[2]);
    if (month && day >= 1 && day <= 31) {
      let year = named[3] ? Number(named[3]) : refYear;
      if (!named[3]) {
        const candidate = new Date(year, month - 1, day);
        const refMidnight = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
        // If month/day already passed by > 60 days, assume next year (e.g. pasting "JANUARY 3" in late December)
        const diffDays = (candidate.getTime() - refMidnight.getTime()) / (1000 * 60 * 60 * 24);
        if (diffDays < -60) {
          year += 1;
        }
      }
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  // 3. Day before month e.g. "3 January 2027"
  const dayFirst = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNames})(?:,?\\s*(20\\d{2}))?\\b`, 'i'));
  if (dayFirst) {
    const day = Number(dayFirst[1]);
    const month = MONTH_MAP[dayFirst[2].toLowerCase()];
    if (month && day >= 1 && day <= 31) {
      const year = dayFirst[3] ? Number(dayFirst[3]) : refYear;
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
  }

  return null;
}

function extractServiceTime(text: string): string | null {
  const m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\b/i);
  if (!m) return null;
  const hour = Number(m[1]);
  const mins = m[2] ? Number(m[2]) : 0;
  if (hour < 1 || hour > 12 || mins < 0 || mins > 59) return null;
  return `${hour}:${pad2(mins)} ${m[3].toUpperCase()}`;
}

function toTitleCaseIfAllCaps(text: string): string {
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length < 4) return text;
  if (letters === letters.toUpperCase()) {
    return text
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }
  return text;
}

function stripLeadingDecorators(line: string): string {
  return line
    .replace(/^[\s>│|]+/g, '')
    .replace(/^[\p{Extended_Pictographic}✅✓☑✔🎵🎶🎤🎸🎹🙌🙏✨🔥⭐️⭐🌟💛🤍]+/gu, '')
    .replace(/^[\s•●▪◦·*\-–—]+/g, '')
    .replace(/^\d{1,2}[.)]\s+/, '')
    .trim();
}

function extractKeyHint(line: string): { cleaned: string; key?: string } {
  // Match "(Key of G)", "[Key: Ab]", "Key: D#", "(F#m)" or trailing "- Key G"
  const keyOf = line.match(/[\[(]\s*(?:key(?:\s+of)?\s*[:=-]?\s*)?([A-G][#b]?m?)\s*[\])]/i);
  if (keyOf) {
    return {
      cleaned: line.replace(keyOf[0], ' ').replace(/\s+/g, ' ').trim(),
      key: keyOf[1].charAt(0).toUpperCase() + keyOf[1].slice(1),
    };
  }
  const trailingKey = line.match(/\s+[-–—|]?\s*key(?:\s+of)?\s*[:=-]?\s*([A-G][#b]?)\s*$/i);
  if (trailingKey) {
    return {
      cleaned: line.slice(0, trailingKey.index).trim(),
      key: trailingKey[1].charAt(0).toUpperCase() + trailingKey[1].slice(1),
    };
  }
  return { cleaned: line };
}

function splitTitleAndArtist(rawLine: string): { title: string; artist: string; key?: string } {
  // Strip any inline URL first
  const withoutUrl = rawLine
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const { cleaned, key } = extractKeyHint(withoutUrl);
  const stripped = stripLeadingDecorators(cleaned)
    .replace(/\s*[✅✓☑✔]+\s*$/g, '')
    .trim();

  // Check common separators: " - ", " – ", " — ", " | ", " by "
  const dashMatch = stripped.match(/^(.+?)\s+[-–—|]\s+(.+)$/);
  if (dashMatch) {
    return {
      title: dashMatch[1].trim(),
      artist: dashMatch[2].trim(),
      key,
    };
  }

  // Handle tight hyphen when right side looks like artist name (e.g. "Pinagdiriwang-Musikatha")
  const tightDash = stripped.match(/^(.{3,}?)\s*[-–—]\s*(.{2,})$/);
  if (tightDash && !/^\d/.test(tightDash[2])) {
    return {
      title: tightDash[1].trim(),
      artist: tightDash[2].trim(),
      key,
    };
  }

  const byMatch = stripped.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) {
    return {
      title: byMatch[1].trim(),
      artist: byMatch[2].trim(),
      key,
    };
  }

  return {
    title: stripped,
    artist: '',
    key,
  };
}

export function findMatchingLibrarySong(
  title: string,
  artist: string,
  youtubeUrl: string,
  songs: Song[]
): Song | null {
  const pastedVideoId = extractYouTubeVideoId(youtubeUrl);
  if (pastedVideoId) {
    const byVideo = songs.find((s) => extractYouTubeVideoId(s.youtube_url) === pastedVideoId);
    if (byVideo) return byVideo;
  }

  const normTitle = normalizeSongText(title);
  if (!normTitle || normTitle.length < 2) return null;
  const normArtist = normalizeSongText(artist);

  // 1. Exact normalized title match
  const exactMatches = songs.filter((s) => normalizeSongText(s.title) === normTitle);
  if (exactMatches.length === 1) return exactMatches[0];
  if (exactMatches.length > 1 && normArtist) {
    const withArtist = exactMatches.find((s) => {
      const sa = normalizeSongText(s.artist);
      return sa && (sa.includes(normArtist) || normArtist.includes(sa));
    });
    if (withArtist) return withArtist;
    return exactMatches[0];
  }

  // 2. Containment match (e.g. "Pinagdiriwang" matches "Pinagdiriwang Ka" when artist aligns or uniquely matches)
  const partialMatches = songs.filter((s) => {
    const st = normalizeSongText(s.title);
    if (st.length < 4 || normTitle.length < 4) return false;
    return st.includes(normTitle) || normTitle.includes(st);
  });

  if (partialMatches.length === 1) {
    const candidate = partialMatches[0];
    const sa = normalizeSongText(candidate.artist);
    if (!normArtist || !sa || sa.includes(normArtist) || normArtist.includes(sa)) {
      return candidate;
    }
  } else if (partialMatches.length > 1 && normArtist) {
    const withArtist = partialMatches.find((s) => {
      const sa = normalizeSongText(s.artist);
      return sa && (sa.includes(normArtist) || normArtist.includes(sa));
    });
    if (withArtist) return withArtist;
  }

  return null;
}

function matchLeadersFromText(text: string, members: TeamMember[]): TeamMember[] {
  const leaderLines = text
    .split(/\r?\n/)
    .filter((l) => /\b(leader|lead|worship\s*leader|wl)\s*[:=-]/i.test(l));
  const pool = leaderLines.join(' ').toLowerCase();
  if (!pool) return [];

  const matched: TeamMember[] = [];
  for (const m of members) {
    const full = m.name.toLowerCase();
    const first = full.split(' ')[0];
    if (pool.includes(full) || (first.length >= 3 && new RegExp(`\\b${first}\\b`, 'i').test(pool))) {
      if (!matched.some((x) => x.id === m.id)) matched.push(m);
    }
  }
  return matched.slice(0, 3);
}

/**
 * Rejoins URLs wrapped across consecutive lines (common when copying from narrow chat windows).
 */
function preprocessLines(rawText: string): string[] {
  const rawLines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const merged: string[] = [];

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    const prev = merged.length > 0 ? merged[merged.length - 1] : '';

    // If previous line started a YouTube URL that ends abruptly at `?`, `&`, `=`, `-`, `_`, or `/` and this line looks like a URL continuation
    if (
      prev &&
      /https?:\/\/\S+$/i.test(prev) &&
      /[?&=_\-/]$/.test(prev) &&
      line &&
      !/\s/.test(line) &&
      !/^(?:https?:|•|●|\d+[.)])/i.test(line)
    ) {
      merged[merged.length - 1] = prev + line;
      continue;
    }

    // Or previous line is purely a URL fragment and this line starts with si= / feature= / etc.
    if (prev && /https?:\/\/(?:www\.|m\.)?(?:youtu\.be|youtube\.com)\/\S+$/i.test(prev) && /^(?:si|feature|list|t|ab_channel)=/i.test(line)) {
      merged[merged.length - 1] = prev + line;
      continue;
    }

    merged.push(line);
  }

  return merged;
}

export function parseLineupTextLocally(
  rawText: string,
  songs: Song[] = [],
  members: TeamMember[] = [],
  referenceDate = new Date()
): ParsedLineupResult {
  const lines = preprocessLines(rawText);
  const serviceDate = extractServiceDate(rawText, referenceDate);
  const serviceTime = extractServiceTime(rawText);
  const leaders = matchLeadersFromText(rawText, members);

  let detectedTitle = '';
  let currentCategory = '';
  const parsedSongs: ParsedLineupSong[] = [];
  let lastSongIndex = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    // Skip standalone checkmark / noise lines
    const strippedNoise = line.replace(/[\s✅✓☑✔]+/g, '');
    if (!strippedNoise) continue;

    // Check for standalone YouTube link (belongs to previous song, or standalone song entry)
    const urlsOnLine = extractYouTubeUrls(line);
    const lineWithoutUrls = line.replace(/https?:\/\/\S+/gi, '').replace(/[✅✓☑✔•●▪◦·\-\s]+/g, '').trim();

    if (urlsOnLine.length > 0 && !lineWithoutUrls) {
      if (lastSongIndex >= 0 && !parsedSongs[lastSongIndex].youtube_url) {
        parsedSongs[lastSongIndex].youtube_url = urlsOnLine[0];
        parsedSongs[lastSongIndex].linkSource = 'pasted';
        // Re-check library match using the video ID for higher accuracy
        const videoMatch = findMatchingLibrarySong(
          parsedSongs[lastSongIndex].title,
          parsedSongs[lastSongIndex].artist,
          urlsOnLine[0],
          songs
        );
        if (videoMatch && !parsedSongs[lastSongIndex].matchedSong) {
          parsedSongs[lastSongIndex].matchedSong = videoMatch;
          parsedSongs[lastSongIndex].isNew = false;
        }
      } else {
        // Bare YouTube URL without a title line above it
        const existing = findMatchingLibrarySong('', '', urlsOnLine[0], songs);
        parsedSongs.push({
          id: `imp-${Date.now()}-${parsedSongs.length}`,
          title: existing?.title || 'YouTube Song',
          artist: existing?.artist || '',
          category: currentCategory || existing?.category?.toUpperCase() || 'JOYFUL',
          youtube_url: urlsOnLine[0],
          key: existing?.original_key,
          matchedSong: existing,
          isNew: !existing,
          linkSource: 'pasted',
        });
        lastSongIndex = parsedSongs.length - 1;
      }
      continue;
    }

    // Skip metadata lines like "Worship Leader: Vhem", "Date: Jan 3", "Theme: Grace", "Time: 9:00 AM"
    if (/^(?:worship\s*leader|leaders?|wl|date|time|theme|venue|location|vocalists?|singers?|band|musicians?|notes?|reminder|rehearsal|call\s*time)\s*[:=-]/i.test(stripLeadingDecorators(line))) {
      continue;
    }

    // Skip Messenger forward labels
    if (/forwarded\s+a\s+(link|message)/i.test(line)) {
      continue;
    }

    // Check if this line is a header / title (e.g. "JANUARY 3 SUNDAY SERVICE LINEUP:" or "Worship Service - Jan 10, 2027 9:30 AM")
    const cleanHeader = stripLeadingDecorators(line).replace(/[:\s]+$/g, '').trim();
    if (!detectedTitle && urlsOnLine.length === 0 && TITLE_STOP_LINE.test(cleanHeader)) {
      detectedTitle = toTitleCaseIfAllCaps(cleanHeader);
      continue;
    }

    // Check if this line is a Category heading (e.g. "Joyful:", "Solemn:")
    if (urlsOnLine.length === 0) {
      const cat = normalizeCategory(line);
      if (cat && (!line.includes(' - ') || /:$/i.test(line))) {
        currentCategory = cat;
        continue;
      }
      // Unknown short heading ending in ":" (treat as custom category if it looks like one)
      if (/^[\p{Extended_Pictographic}\s]*[A-Za-z][A-Za-z\s/&]{2,24}:$/u.test(line) && !TITLE_STOP_LINE.test(line)) {
        currentCategory = cleanHeader.toUpperCase();
        continue;
      }
    }

    // Skip pure non-song lines
    if (NON_SONG_LINE.test(line) && urlsOnLine.length === 0) {
      continue;
    }

    // Otherwise treat line as a song entry
    const { title, artist, key } = splitTitleAndArtist(line);
    if (!title || title.length < 2) continue;

    // Avoid turning a generic single greeting word into a song
    if (/^(hi|hello|good\s+(morning|afternoon|evening)|guys|team|everyone|amen|please|pls)$/i.test(title)) {
      continue;
    }

    const pastedUrl = urlsOnLine[0] || '';
    const matchedSong = findMatchingLibrarySong(title, artist, pastedUrl, songs);
    const resolvedUrl = pastedUrl || cleanYouTubeUrl(matchedSong?.youtube_url) || (matchedSong?.youtube_url || '');
    const linkSource: ParsedLineupSong['linkSource'] = pastedUrl
      ? 'pasted'
      : resolvedUrl
      ? 'library'
      : 'missing';

    parsedSongs.push({
      id: `imp-${Date.now()}-${parsedSongs.length}`,
      title: matchedSong ? matchedSong.title : title,
      artist: artist || matchedSong?.artist || '',
      category: currentCategory || matchedSong?.category?.toUpperCase() || 'JOYFUL',
      youtube_url: resolvedUrl,
      key: key || matchedSong?.original_key,
      matchedSong,
      isNew: !matchedSong,
      linkSource,
    });
    lastSongIndex = parsedSongs.length - 1;
  }

  // Fallback category ordering heuristic only if no category header was provided
  const finalTitle =
    detectedTitle ||
    (serviceDate
      ? `${new Date(`${serviceDate}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} Sunday Service Lineup`
      : 'Sunday Worship Service');

  const matchedCount = parsedSongs.filter((s) => !s.isNew).length;
  const newCount = parsedSongs.filter((s) => s.isNew).length;
  const withLinks = parsedSongs.filter((s) => Boolean(s.youtube_url)).length;

  const summary =
    parsedSongs.length === 0
      ? 'Could not detect any songs. Paste song titles (and YouTube links if you have them).'
      : `Detected ${parsedSongs.length} song${parsedSongs.length === 1 ? '' : 's'} (${withLinks} with YouTube link${withLinks === 1 ? '' : 's'} · ${matchedCount} in library, ${newCount} new).`;

  return {
    engine: 'smart-parser',
    title: finalTitle,
    serviceDate,
    serviceTime,
    leaders,
    notes: '',
    songs: parsedSongs,
    summary,
  };
}

/**
 * Fetches YouTube title/channel via public oEmbed for bare links missing title/artist.
 */
async function enrichMissingTitlesViaOEmbed(songs: ParsedLineupSong[]): Promise<ParsedLineupSong[]> {
  if (typeof fetch !== 'function') return songs;

  return Promise.all(
    songs.map(async (song) => {
      if (!song.youtube_url || (song.title && song.title !== 'YouTube Song' && song.artist)) {
        return song;
      }
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const resp = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(song.youtube_url)}&format=json`,
          { signal: controller.signal }
        );
        clearTimeout(timer);
        if (!resp.ok) return song;
        const data = await resp.json();
        const rawTitle = typeof data?.title === 'string' ? data.title.trim() : '';
        const authorName = typeof data?.author_name === 'string' ? data.author_name.trim() : '';
        if (!rawTitle) return song;

        const parsed = splitTitleAndArtist(rawTitle);
        const nextTitle = song.title === 'YouTube Song' || !song.title ? parsed.title : song.title;
        const nextArtist = song.artist || parsed.artist || authorName;
        return {
          ...song,
          title: nextTitle,
          artist: nextArtist,
        };
      } catch {
        return song;
      }
    })
  );
}

/**
 * Hybrid parser: uses deterministic local parsing first (100% exact YouTube links & offline-ready),
 * and optionally upgrades messy freeform text using Gemini (`POST /api/bgjc-ai` with `mode: 'parse'`).
 */
export async function parseLineupTextWithAi(params: {
  rawText: string;
  songs: Song[];
  members: TeamMember[];
  referenceDate?: Date;
}): Promise<ParsedLineupResult> {
  const { rawText, songs, members, referenceDate = new Date() } = params;
  const localResult = parseLineupTextLocally(rawText, songs, members, referenceDate);
  const allowedUrls = new Set(extractYouTubeUrls(rawText));

  // If the pasted text already parsed cleanly with exact structure and links, enrich bare links & return immediately
  const hasStructuredResult =
    localResult.songs.length > 0 &&
    localResult.songs.every((s) => s.title !== 'YouTube Song');

  if (typeof fetch !== 'function') {
    return localResult;
  }

  // Try Gemini ONLY when local parser couldn't cleanly parse OR found songs without titles/structure
  if (!hasStructuredResult) {
    try {
      const resp = await fetch('/api/bgjc-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'parse',
          rawText,
          songs: songs.slice(0, 120).map((s) => ({
            id: s.id,
            title: s.title,
            artist: s.artist,
            category: s.category,
            original_key: s.original_key,
            youtube_url: s.youtube_url,
          })),
          members: members.slice(0, 50).map((m) => ({
            id: m.id,
            name: m.name,
            role_title: m.role_title,
          })),
        }),
      });

      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data?.songs) && data.songs.length > 0) {
          const verifiedSongs: ParsedLineupSong[] = data.songs
            .map((item: any, idx: number): ParsedLineupSong | null => {
              const rawTitle = typeof item?.title === 'string' ? item.title.trim() : '';
              const rawArtist = typeof item?.artist === 'string' ? item.artist.trim() : '';
              const candidateUrl = cleanYouTubeUrl(item?.youtube_url);
              // Safety guarantee: only allow YouTube URLs that actually appeared verbatim in the pasted text
              const safePastedUrl = candidateUrl && allowedUrls.has(candidateUrl) ? candidateUrl : '';
              const matchedSong =
                (item?.matchedSongId && songs.find((s) => s.id === item.matchedSongId)) ||
                findMatchingLibrarySong(rawTitle, rawArtist, safePastedUrl, songs);

              if (!rawTitle && !matchedSong && !safePastedUrl) return null;

              const finalUrl =
                safePastedUrl ||
                cleanYouTubeUrl(matchedSong?.youtube_url) ||
                (matchedSong?.youtube_url || '');

              return {
                id: `imp-ai-${Date.now()}-${idx}`,
                title: matchedSong ? matchedSong.title : rawTitle || 'YouTube Song',
                artist: rawArtist || matchedSong?.artist || '',
                category: (item?.category || matchedSong?.category || 'JOYFUL').toUpperCase(),
                youtube_url: finalUrl,
                key: item?.key || matchedSong?.original_key,
                matchedSong,
                isNew: !matchedSong,
                linkSource: safePastedUrl ? 'pasted' : finalUrl ? 'library' : 'missing',
              };
            })
            .filter((x: ParsedLineupSong | null): x is ParsedLineupSong => Boolean(x));

          if (verifiedSongs.length > 0) {
            const enriched = await enrichMissingTitlesViaOEmbed(verifiedSongs);
            const matchedCount = enriched.filter((s) => !s.isNew).length;
            const newCount = enriched.filter((s) => s.isNew).length;
            const withLinks = enriched.filter((s) => Boolean(s.youtube_url)).length;
            return {
              engine: 'gemini',
              title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : localResult.title,
              serviceDate:
                typeof data.serviceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.serviceDate)
                  ? data.serviceDate
                  : localResult.serviceDate,
              serviceTime:
                typeof data.serviceTime === 'string' && data.serviceTime.trim()
                  ? data.serviceTime.trim()
                  : localResult.serviceTime,
              leaders: localResult.leaders,
              notes: '',
              songs: enriched,
              summary: `AI extracted ${enriched.length} song${enriched.length === 1 ? '' : 's'} (${withLinks} with YouTube link${withLinks === 1 ? '' : 's'} · ${matchedCount} in library, ${newCount} new).`,
            };
          }
        }
      }
    } catch {
      // Fall through silently to local smart parser
    }
  }

  const enrichedLocal = await enrichMissingTitlesViaOEmbed(localResult.songs);
  return {
    ...localResult,
    songs: enrichedLocal,
  };
}

export function parsedLineupToItemsAndSongs(params: {
  parsedSongs: ParsedLineupSong[];
  startOrder?: number;
  leader?: TeamMember;
  actorName?: string;
}): {
  lineupItems: LineupSongItem[];
  newLibrarySongs: Song[];
  updatedLibrarySongs: Song[];
} {
  const { parsedSongs, startOrder = 1, leader, actorName = 'Worship Team' } = params;
  const nowIso = new Date().toISOString();
  const stamp = Date.now();

  const lineupItems: LineupSongItem[] = [];
  const newLibrarySongs: Song[] = [];
  const updatedLibrarySongs: Song[] = [];
  const seenUpdatedIds = new Set<string>();

  parsedSongs.forEach((entry, idx) => {
    const matched = entry.matchedSong;
    const songId = matched ? matched.id : `song-imp-${stamp}-${idx}`;
    const originalKey = matched?.original_key || entry.key || 'G';
    const selectedKey =
      (leader && matched?.vocal_keys?.[leader.id]) ||
      entry.key ||
      originalKey;
    const finalCategory = (entry.category || matched?.category || 'JOYFUL').toUpperCase();
    const finalUrl = entry.youtube_url?.trim() || matched?.youtube_url || '';

    if (matched) {
      // If library song didn't have a YouTube link yet (and pasted text provided one), backfill it automatically
      if (!matched.youtube_url && finalUrl && !seenUpdatedIds.has(matched.id)) {
        seenUpdatedIds.add(matched.id);
        updatedLibrarySongs.push({
          ...matched,
          youtube_url: finalUrl,
          updated_by: actorName,
          updated_at: nowIso,
        });
      }
    } else {
      const displayCategory = finalCategory
        .toLowerCase()
        .replace(/\b([a-z])/g, (c) => c.toUpperCase());
      newLibrarySongs.push({
        id: songId,
        title: entry.title.trim(),
        artist: entry.artist.trim() || 'Worship Team',
        category: displayCategory,
        original_key: originalKey,
        youtube_url: finalUrl || undefined,
        lyrics: '',
        vocal_keys: {},
        created_by: actorName,
        updated_by: actorName,
        created_at: nowIso,
        updated_at: nowIso,
      });
    }

    lineupItems.push({
      id: `ls-imp-${stamp}-${idx}`,
      song_id: songId,
      title: entry.title.trim(),
      artist: entry.artist.trim() || matched?.artist || 'Worship Team',
      category: finalCategory,
      original_key: originalKey,
      selected_key: selectedKey,
      assigned_vocalist_id: leader?.id,
      assigned_vocalist_name: leader?.name,
      youtube_url: finalUrl || undefined,
      notes: entry.notes || undefined,
      order: startOrder + idx,
    });
  });

  return { lineupItems, newLibrarySongs, updatedLibrarySongs };
}
