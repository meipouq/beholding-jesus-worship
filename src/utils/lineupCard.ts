import type { LineupSongItem } from '../types';

export function youtubeVideoId(value?: string) {
  if (!value?.trim()) return;
  try {
    const raw = value.trim();
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    const [, path, segment] = url.pathname.split('/');
    let id;
    if (host === 'youtu.be') id = path;
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (path === 'watch') id = url.searchParams.get('v');
      else if (['embed', 'shorts', 'live'].includes(path)) id = segment;
    }
    if (id && /^[\w-]{11}$/.test(id)) return id;
  } catch {
    return;
  }
}

export function youtubeThumbnailUrl(value?: string) {
  const id = youtubeVideoId(value);
  return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : undefined;
}

// Only combine consecutive categories. A return to Joyful after Solemn stays in place.
export function songSections(items: LineupSongItem[] = []) {
  const sections: { category: string; songs: LineupSongItem[]; offset: number }[] = [];
  (items || []).forEach((item, offset) => {
    const category = item.category?.trim().toUpperCase() || 'SONGS';
    if (sections[sections.length - 1]?.category !== category) {
      sections.push({ category, songs: [], offset });
    }
    sections[sections.length - 1].songs.push(item);
  });
  return sections;
}
