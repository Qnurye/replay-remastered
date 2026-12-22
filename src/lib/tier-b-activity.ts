import { canonical } from './catalog-name';

interface ActivityDetail {
  artist: string;
  album: string;
  duration: number;
}

interface DailyPlay {
  info: { id: number; name: string; artist: string };
  ms: number;
}

function combine(a: ActivityDetail, b: ActivityDetail) {
  if (a.artist && b.artist && canonical(a.artist) !== canonical(b.artist)) return;
  if (a.album && b.album && canonical(a.album) !== canonical(b.album)) return;
  if (a.duration && b.duration && Math.abs(a.duration - b.duration) > 2000) return;
  return { artist: a.artist || b.artist, album: a.album || b.album, duration: a.duration || b.duration };
}

export class ActivityDetails {
  private byDay = new Map<string, (ActivityDetail & { ms: number }) | null>();

  record(date: string, name: string, ms: number, detail: ActivityDetail) {
    if (!ms || !name || name === '未命名曲目') return;
    const key = date + '\0' + canonical(name);
    const previous = this.byDay.get(key);
    if (previous === null) return;
    const merged = previous ? combine(previous, detail) : detail;
    this.byDay.set(key, merged ? { ...merged, ms: (previous?.ms ?? 0) + ms } : null);
  }

  match(days: ReadonlyMap<string, { tracks: ReadonlyMap<number, DailyPlay> }>) {
    const matches = new Map<number, ActivityDetail | null>();
    for (const [date, day] of days) {
      const unique = new Map<string, DailyPlay | null>();
      for (const track of day.tracks.values()) {
        const key = date + '\0' + canonical(track.info.name);
        if (this.byDay.has(key)) unique.set(key, unique.has(key) ? null : track);
      }
      for (const [key, track] of unique) {
        const sample = this.byDay.get(key);
        if (!sample || !track || sample.ms !== track.ms) continue;
        const { id, artist } = track.info;
        if (artist && sample.artist && canonical(artist) !== canonical(sample.artist)) continue;
        const previous = matches.get(id);
        if (previous !== null) matches.set(id, previous ? combine(previous, sample) ?? null : sample);
      }
    }
    return matches;
  }
}
