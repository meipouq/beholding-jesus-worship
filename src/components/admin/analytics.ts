import type { ServiceLineup } from '../../types';

export function monthWindow(now: Date, size: number) {
  return Array.from({ length: size }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth() - size + 1 + i, 1);
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
  });
}

export function summarize(lineups: ServiceLineup[], months: string[]) {
  const timeline = new Map(months.map((key) => [key, 0]));
  const appearances = new Map<string, number>();
  const songs = new Map<string, { id: string; title: string; artist: string; count: number }>();
  let services = 0,
    scheduled = 0;
  for (const service of lineups) {
    const key = service.service_date?.slice(0, 7);
    if (!timeline.has(key)) continue;
    if (service.status !== 'completed') {
      if (['published', 'upcoming', 'ongoing'].includes(service.status)) scheduled++;
      continue;
    }
    services++;
    timeline.set(key, timeline.get(key)! + 1);
    const people = new Set([
      service.worship_leader_id,
      ...(service.worship_leaders ?? []).map((p) => p.id),
      ...(service.assigned_vocalists ?? []).map((p) => p.id),
      ...(service.assigned_musicians ?? []).map((p) => p.id),
    ]);
    const seen = new Set<string>();
    for (const song of service.songs ?? []) {
      if (song.assigned_vocalist_id) people.add(song.assigned_vocalist_id);
      const id = song.song_id || JSON.stringify([song.title, song.artist]);
      if (seen.has(id)) continue;
      seen.add(id);
      songs.set(id, { id, title: song.title, artist: song.artist, count: (songs.get(id)?.count ?? 0) + 1 });
    }
    for (const id of people) if (id) appearances.set(id, (appearances.get(id) ?? 0) + 1);
  }
  return {
    timeline,
    appearances,
    services,
    scheduled,
    songs: [...songs.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title)),
  };
}
