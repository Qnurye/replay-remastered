import { canonical, nameKey } from './catalog-name';
import type { ClockSong } from './types';

interface ActivityDetail {
  artist: string;
  album: string;
  albumId?: string;
  duration: number;
}

interface DailyPlay {
  info: { id: number; name: string; artist: string };
  ms: number;
}

interface CompletedTrack extends ActivityDetail {
  name: string;
  date: string;
}

export class CompletedTracks {
  private artists = new Map<string, string | null>();
  private completions = new Map<string, CompletedTrack | null>();
  private countedDays = new Set<string>();
  private countedTitles = new Set<string>();

  identify(timestamp: string, name: string, artist: string) {
    const end = Date.parse(timestamp);
    if (!Number.isSafeInteger(end) || !nameKey(artist) || !nameKey(name)) return;
    const key = end + '\0' + canonical(name);
    const previous = this.artists.get(key);
    if (previous === undefined) this.artists.set(key, artist);
    else if (previous && canonical(previous) !== canonical(artist)) this.artists.set(key, null);
  }

  confirm(date: string, timestamp: string, name: string, detail: ActivityDetail) {
    if (!timestamp || !detail.duration || !nameKey(detail.album)) return;
    const end = Date.parse(timestamp);
    const key = end + '\0' + canonical(name);
    const artist = this.artists.get(key);
    if (!artist || new Date(end).toISOString().slice(0, 10) !== date) return;
    if (detail.artist && canonical(detail.artist) !== canonical(artist)) return;
    const previous = this.completions.get(key);
    if (previous === null) return;
    const track = previous ? combine(previous, detail) : detail;
    this.completions.set(key, track ? { ...track, artist, date, name } : null);
  }

  exclude(date: string, name: string) {
    this.countedDays.add(date);
    this.countedTitles.add(canonical(name));
  }

  additional() {
    const unique = new Map<string, CompletedTrack | null>();
    for (const track of this.completions.values()) {
      if (!track || this.countedDays.has(track.date) || this.countedTitles.has(canonical(track.name))) continue;
      const key = [track.artist, track.name, track.album].map(canonical).join('\0');
      const previous = unique.get(key);
      if (previous === undefined) unique.set(key, track);
      else if (previous) {
        const detail = combine(previous, track);
        unique.set(key, detail ? { ...previous, ...detail } : null);
      }
    }
    return [...unique.values()].filter(track => track !== null);
  }
}

function combine(a: ActivityDetail, b: ActivityDetail) {
  if (a.artist && b.artist && canonical(a.artist) !== canonical(b.artist)) return;
  if (a.album && b.album && canonical(a.album) !== canonical(b.album)) return;
  if (a.albumId && b.albumId && a.albumId !== b.albumId) return;
  if (a.duration && b.duration && Math.abs(a.duration - b.duration) > 2000) return;
  return { artist: a.artist || b.artist, album: a.album || b.album, albumId: a.albumId || b.albumId, duration: a.duration || b.duration };
}

const HOUR_MS = 3_600_000;
const LONGEST_PLAY_MS = 24 * HOUR_MS;

interface ClockTrack {
  id: string;
  name: string;
  artist: string;
  album: string;
}

export class ListeningClock {
  private hourly = Array<number>(24).fill(0);
  private tracks = new Map<string, ClockSong>();
  private events = new Set<string>();
  private counted = false;
  private readonly from: number;
  private readonly to: number;

  constructor(year: number) {
    this.from = Date.UTC(year, 0, 1);
    this.to = Date.UTC(year + 1, 0, 1);
  }

  private track({ name, artist, album, id }: ClockTrack) {
    const title = nameKey(name);
    const performer = nameKey(artist);
    const release = nameKey(album);
    if (!title || name === '未命名曲目' || !(performer || release || id)) return;
    const key = [id, title, performer, release].join('\0');
    let song = this.tracks.get(key);
    if (!song) {
      song = { ...(id && { id }), name, artistName: performer ? artist : '', albumName: release ? album : '', hourlyMs: Array(24).fill(0) };
      this.tracks.set(key, song);
    }
    return song;
  }

  add(start: number, offsetSeconds: number, ms: number, eventId: string, track: ClockTrack) {
    const localStart = start + offsetSeconds * 1000;
    const end = Math.min(this.to, localStart + Math.min(ms, LONGEST_PLAY_MS));
    let local = Math.max(this.from, localStart);
    if (!(local < end)) return;
    if (eventId) {
      if (this.events.has(eventId)) return;
      this.events.add(eventId.split('').join(''));
    }
    this.counted = true;
    const song = this.track(track);
    while (local < end) {
      const hour = Math.floor(local / HOUR_MS);
      const next = Math.min(end, (hour + 1) * HOUR_MS);
      this.hourly[hour % 24] += next - local;
      if (song) song.hourlyMs[hour % 24] += next - local;
      local = next;
    }
  }

  hours() {
    return this.counted ? [...this.hourly] : null;
  }

  songs() {
    return [...this.tracks.values()];
  }
}

export class ActivityDetails {
  private byDay = new Map<string, (ActivityDetail & { ms: number }) | null>();
  readonly clock: ListeningClock;

  constructor(year: number, readonly completed?: CompletedTracks) {
    this.clock = new ListeningClock(year);
  }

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
