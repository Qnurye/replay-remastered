import { derivePalette, generateArtwork, hashString } from './demo/artwork-generator';
import type {
  MonthlyHighlight,
  RankedAlbum,
  RankedArtist,
  RankedSong,
  ReplayDataset,
  ResolvedArtwork,
  TierBEnrichment,
} from './types';

export interface PlayHistoryImportResult {
  tierB: TierBEnrichment;
  dataset: ReplayDataset;
}

interface TrackInfo {
  id: number;
  name: string;
  artist: string;
}

interface TrackStats {
  info: TrackInfo;
  ms: number;
  plays: number;
}

interface DatasetTrack {
  name: string;
  artist: string;
  album: string;
  genre: string;
  composer: string;
  releaseYear: number;
  ms: number;
  plays: number;
  durationSampleMs: number;
  durationSamples: number;
}

const PALETTE_SEEDS = [
  '#1f2a3a', '#3a2229', '#1e332c', '#2e2538', '#3c2a1d', '#1b2c3b',
  '#422922', '#263427', '#2b2434', '#393022', '#1d2733', '#3d2430',
  '#233136', '#33291f', '#242338', '#2e3828', '#e6dfd3', '#d8cfc0',
  '#c9d2d8', '#ddd0c8', '#cfd7cc', '#d7cfe0', '#181c24', '#2d1e20',
];

const YEAR_RE = /\b(19\d{2}|20\d{2})\b/;

interface Period {
  plays: number;
  ms: number;
  tracks: Map<number, TrackStats>;
}

interface DayPeriod extends Period {
  month: Period;
}

const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const SKIP_REASON_RE = /skip|next|prev|forward|^true$|^yes$|^1$/i;
const CLOCK_HOUR_RE = /[T\s](\d{1,2}):\d{2}/;
const DESC_DASH_RE = /\s+[-–—]\s+/;

const minutes = (ms: number) => Math.round(ms / 60000);
const headerKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

function columns(headers: string[], includeDataset: boolean) {
  const keys = headers.map(headerKey);
  function find(...names: string[]) {
    for (let i = 0; i < names.length; i++) {
      const idx = keys.indexOf(headerKey(names[i]));
      if (idx >= 0) return idx;
    }
    return -1;
  }
  const date = find('Date Played', 'Play Date UTC', 'Play Date', 'Event Start Timestamp',
    'Event Timestamp', 'Start Time', 'Last Played Date', 'Date', 'Timestamp');
  if (date < 0) throw new Error('找不到播放日期列，请选择播放历史文件。');
  const duration = find('Play Duration Milliseconds', 'Play Duration in Milliseconds',
    'Play Duration MS', 'Duration In Millis', 'Duration MS', 'Milliseconds Played', 'MS Played', 'Play Duration');
  const mediaDuration = includeDataset ? find('Media Duration In Milliseconds', 'Track Duration Milliseconds', 'Duration') : -1;
  const seconds = find('Play Duration Seconds', 'Seconds Played', 'Duration Seconds');
  const minutesCol = find('Play Duration Minutes', 'Minutes Played', 'Minutes');
  const hours = find('Hours', 'Hours Played');
  const hour = find('Hour', 'Hour Of Day', 'Play Hour');
  const title = find('Song Name', 'Track Name', 'Song Title', 'Title', 'Content Name');
  const description = find('Track Description', 'Track');
  const artist = find('Artist Name', 'Artist', 'Album Artist');
  const album = includeDataset ? find('Album Name', 'Container Name', 'Album', 'Collection Name') : -1;
  const genre = includeDataset ? find('Genre', 'Genre Name', 'Primary Genre') : -1;
  const composer = includeDataset ? find('Composer', 'Composer Name') : -1;
  const releaseDate = includeDataset ? find('Release Date', 'Release Year', 'Year') : -1;
  const reason = find('End Reason Type', 'End Reason', 'Reason End', 'Skipped');
  const skips = find('Skip Count', 'Skips');
  const plays = find('Play Count', 'Plays', 'Number Of Plays', 'Count');
  const needed = new Uint8Array(Math.max(headers.length, 32));
  for (const col of [
    date, duration, mediaDuration, seconds, minutesCol, hours, hour,
    title, description, artist, album, genre, composer, releaseDate, reason, skips, plays,
  ]) {
    if (col >= 0 && col < needed.length) needed[col] = 1;
  }
  return {
    date,
    duration,
    mediaDuration,
    seconds,
    minutes: minutesCol,
    hasDuration: duration >= 0 || seconds >= 0 || minutesCol >= 0,
    hours,
    hour,
    title,
    description,
    artist,
    album,
    genre,
    composer,
    releaseDate,
    reason,
    skips,
    plays,
    needed,
  };
}

function isDigit(code: number) {
  return code >= 48 && code <= 57;
}

function maxDayInMonth(year: number, month: number) {
  if (month === 2 && (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0))) return 29;
  return DAYS_IN_MONTH[month] ?? 0;
}

function formatDate(year: number, month: number, day: number): string | undefined {
  if (month < 1 || month > 12 || day < 1 || day > maxDayInMonth(year, month)) return undefined;
  const y = year < 1000 ? String(year).padStart(4, '0') : String(year);
  const m = month < 10 ? `0${month}` : String(month);
  const d = day < 10 ? `0${day}` : String(day);
  return `${y}-${m}-${d}`;
}

function parsePlayDate(value: string): string | undefined {
  const len = value.length;
  if (len < 8) return undefined;
  const c0 = value.charCodeAt(0);
  const c1 = value.charCodeAt(1);
  const c2 = value.charCodeAt(2);
  const c3 = value.charCodeAt(3);
  if (isDigit(c0) && isDigit(c1) && isDigit(c2) && isDigit(c3)) {
    const year = (c0 - 48) * 1000 + (c1 - 48) * 100 + (c2 - 48) * 10 + (c3 - 48);
    let pos = 4;
    const sep1 = value.charCodeAt(pos);
    if (sep1 === 45 || sep1 === 47) pos++;
    if (pos + 2 > len) return undefined;
    const m0 = value.charCodeAt(pos);
    const m1 = value.charCodeAt(pos + 1);
    if (!isDigit(m0) || !isDigit(m1)) return undefined;
    const month = (m0 - 48) * 10 + (m1 - 48);
    pos += 2;
    if (pos < len) {
      const sep2 = value.charCodeAt(pos);
      if (sep2 === 45 || sep2 === 47) pos++;
    }
    if (pos + 2 > len) return undefined;
    const d0 = value.charCodeAt(pos);
    const d1 = value.charCodeAt(pos + 1);
    if (!isDigit(d0) || !isDigit(d1)) return undefined;
    const day = (d0 - 48) * 10 + (d1 - 48);
    return formatDate(year, month, day);
  }
  const slash1 = value.indexOf('/');
  if (slash1 === 1 || slash1 === 2) {
    const slash2 = value.indexOf('/', slash1 + 1);
    if (slash2 > slash1 + 1 && slash2 - slash1 <= 3 && slash2 + 5 <= len) {
      const month = Number(value.slice(0, slash1));
      const day = Number(value.slice(slash1 + 1, slash2));
      const y0 = value.charCodeAt(slash2 + 1);
      const y1 = value.charCodeAt(slash2 + 2);
      const y2 = value.charCodeAt(slash2 + 3);
      const y3 = value.charCodeAt(slash2 + 4);
      if (isDigit(y0) && isDigit(y1) && isDigit(y2) && isDigit(y3) && Number.isInteger(month) && Number.isInteger(day)) {
        const year = (y0 - 48) * 1000 + (y1 - 48) * 100 + (y2 - 48) * 10 + (y3 - 48);
        return formatDate(year, month, day);
      }
    }
  }
  return undefined;
}

function parseNumeric(raw: string): number {
  const len = raw.length;
  if (len === 0) return 0;
  let value = 0;
  for (let i = 0; i < len; i++) {
    const c = raw.charCodeAt(i);
    if (c >= 48 && c <= 57) {
      value = value * 10 + (c - 48);
    } else {
      const clean = raw.indexOf(',') >= 0 ? raw.replaceAll(',', '') : raw;
      const parsed = Number(clean);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
  }
  return value;
}

function parseHourFromField(raw: string): number {
  const len = raw.length;
  let i = 0;
  while (i < len && raw.charCodeAt(i) <= 32) i++;
  if (i >= len) return -1;
  const c0 = raw.charCodeAt(i);
  if (!isDigit(c0)) return parseInt(raw, 10);
  let val = c0 - 48;
  if (i + 1 < len) {
    const c1 = raw.charCodeAt(i + 1);
    if (isDigit(c1)) {
      val = val * 10 + (c1 - 48);
      if (i + 2 < len && isDigit(raw.charCodeAt(i + 2))) return parseInt(raw, 10);
    }
  }
  return val;
}

function addTrackToPeriod(period: Period, info: TrackInfo, ms: number, plays: number) {
  period.ms += ms;
  period.plays += plays;
  const previous = period.tracks.get(info.id);
  if (previous) {
    previous.ms += ms;
    previous.plays += plays;
  } else {
    period.tracks.set(info.id, { info, ms, plays });
  }
}

function favorite(period: Period) {
  let best: TrackStats | undefined;
  for (const track of period.tracks.values()) {
    if (!best || track.plays > best.plays || (track.plays === best.plays && track.ms > best.ms)) {
      best = track;
    }
  }
  return best!.info;
}

function trimSlice(chunk: string, start: number, end: number): string {
  while (start < end) {
    const code = chunk.charCodeAt(start);
    if (code <= 32 || code === 0xfeff) start++;
    else break;
  }
  while (end > start) {
    const code = chunk.charCodeAt(end - 1);
    if (code <= 32 || code === 0xfeff) end--;
    else break;
  }
  return start === end ? '' : chunk.slice(start, end);
}

function parseYear(value: string): number {
  const match = YEAR_RE.exec(value);
  return match ? Number(match[1]) : 0;
}

function buildArtwork(title: string, artist: string): ResolvedArtwork {
  const seed = hashString(`${artist}\0${title}`);
  const bgHex = PALETTE_SEEDS[seed % PALETTE_SEEDS.length];
  const palette = derivePalette(bgHex);
  return {
    ...palette,
    url: generateArtwork(seed, title, artist, palette),
  };
}

function appleSearchUrl(query: string) {
  return `https://music.apple.com/search?term=${encodeURIComponent(query)}`;
}

function history(sourceFileName: string, includeDataset: boolean) {
  let header: ReturnType<typeof columns> | undefined;
  const days = new Map<string, DayPeriod>();
  const months = new Map<string, Period>();
  const allTracks = includeDataset ? new Map<number, DatasetTrack>() : undefined;
  const yearCounts = includeDataset ? new Map<number, number>() : undefined;
  const dateCache = new Map<string, string | undefined>();
  const descCache = new Map<string, TrackInfo>();
  const trackByKey = new Map<string, TrackInfo>();
  const hourlyDistribution = Array<number>(24).fill(0);
  let nextTrackId = 1;
  let totalMs = 0;
  let totalPlays = 0;
  let skipCount = 0;
  let rowCount = 0;

  let lastDateRaw = '';
  let lastDateVal: string | undefined;
  let lastDayKey = '';
  let lastDayPeriod: DayPeriod | undefined;

  function internTrack(artist: string, name: string): TrackInfo {
    const key = `${artist}\0${name}`;
    let info = trackByKey.get(key);
    if (!info) {
      info = { id: nextTrackId++, name, artist };
      trackByKey.set(key, info);
    }
    return info;
  }

  function resolveDate(timestamp: string): string | undefined {
    const len = timestamp.length;
    if (len === 8 || len === 10) {
      if (timestamp === lastDateRaw) return lastDateVal;
      let cached = dateCache.get(timestamp);
      if (cached === undefined && !dateCache.has(timestamp)) {
        cached = parsePlayDate(timestamp);
        if (dateCache.size < 4096) dateCache.set(timestamp, cached);
      }
      lastDateRaw = timestamp;
      lastDateVal = cached;
      return cached;
    }
    return parsePlayDate(timestamp);
  }

  function resolveDay(date: string): DayPeriod {
    if (date === lastDayKey && lastDayPeriod) return lastDayPeriod;
    let day = days.get(date);
    if (!day) {
      const monthKey = date.slice(0, 7);
      let month = months.get(monthKey);
      if (!month) {
        month = { ms: 0, plays: 0, tracks: new Map<number, TrackStats>() };
        months.set(monthKey, month);
      }
      day = { ms: 0, plays: 0, tracks: new Map<number, TrackStats>(), month };
      days.set(date, day);
    }
    lastDayKey = date;
    lastDayPeriod = day;
    return day;
  }

  function parseDescription(rawDesc: string): TrackInfo {
    let cached = descCache.get(rawDesc);
    if (cached) return cached;
    let artist = '';
    let name = rawDesc;
    const fastIdx = rawDesc.indexOf(' - ');
    if (fastIdx >= 0 && rawDesc.indexOf('–') < 0 && rawDesc.indexOf('—') < 0 && rawDesc.indexOf('  ') < 0) {
      artist = rawDesc.slice(0, fastIdx);
      name = rawDesc.slice(fastIdx + 3);
    } else if (rawDesc) {
      const parts = rawDesc.split(DESC_DASH_RE);
      if (parts.length > 1) {
        artist = parts.shift()!;
        name = parts.join(' - ');
      }
    }
    if (!name) name = '未命名曲目';
    cached = internTrack(artist, name);
    if (descCache.size < 8192) descCache.set(rawDesc, cached);
    return cached;
  }

  function record(row: string[]) {
    if (!header) {
      let nonEmpty = false;
      for (let i = 0; i < row.length; i++) {
        if (row[i]) {
          nonEmpty = true;
          break;
        }
      }
      if (!nonEmpty) return;
      header = columns(row, includeDataset);
      return;
    }

    const timestamp = row[header.date] ?? '';
    if (!timestamp) return;
    const date = resolveDate(timestamp);
    if (!date) return;

    const plays = header.plays >= 0 ? Math.floor(parseNumeric(row[header.plays] ?? '')) || 1 : 1;
    let ms = 0;
    if (header.hasDuration) {
      if (header.duration >= 0) ms = parseNumeric(row[header.duration] ?? '');
      if (!ms && header.seconds >= 0) ms = parseNumeric(row[header.seconds] ?? '') * 1000;
      if (!ms && header.minutes >= 0) ms = parseNumeric(row[header.minutes] ?? '') * 60000;
    } else if (header.hours >= 0) {
      ms = parseNumeric(row[header.hours] ?? '') * 3600000;
    }

    const hourField =
      (header.hour >= 0 ? row[header.hour] ?? '' : '') ||
      (header.hasDuration && header.hours >= 0 ? row[header.hours] ?? '' : '');
    let hour = -1;
    if (hourField) {
      hour = parseHourFromField(hourField);
    } else if (timestamp.length > 10) {
      const clock = CLOCK_HOUR_RE.exec(timestamp);
      if (clock) hour = Number(clock[1]);
    }
    if (hour >= 0 && hour < 24) hourlyDistribution[hour] += plays;

    const titleField = header.title >= 0 ? row[header.title] ?? '' : '';
    const artistField = header.artist >= 0 ? row[header.artist] ?? '' : '';
    let info: TrackInfo;
    if (titleField && artistField) {
      info = internTrack(artistField, titleField);
    } else if (!titleField && !artistField && header.description >= 0) {
      info = parseDescription(row[header.description] ?? '');
    } else {
      const rawDesc = header.description >= 0 ? row[header.description] ?? '' : '';
      const meta = rawDesc ? parseDescription(rawDesc) : internTrack('', '未命名曲目');
      info = !titleField && !artistField ? meta : internTrack(artistField || meta.artist, titleField || meta.name);
    }

    const day = resolveDay(date);
    addTrackToPeriod(day, info, ms, plays);
    addTrackToPeriod(day.month, info, ms, plays);

    if (allTracks && yearCounts) {
      const album = header.album >= 0 ? row[header.album] ?? '' : '';
      const genre = header.genre >= 0 ? row[header.genre] ?? '' : '';
      const composer = header.composer >= 0 ? row[header.composer] ?? '' : '';
      const releaseYear = header.releaseDate >= 0 ? parseYear(row[header.releaseDate] ?? '') : 0;
      const mediaMs =
        (header.mediaDuration >= 0 ? parseNumeric(row[header.mediaDuration] ?? '') : 0) ||
        (plays === 1 && ms > 10000 ? ms : 0);
      const existing = allTracks.get(info.id);
      if (existing) {
        existing.ms += ms;
        existing.plays += plays;
        if (!existing.album && album) existing.album = album;
        if (!existing.genre && genre) existing.genre = genre;
        if (!existing.composer && composer) existing.composer = composer;
        if (!existing.releaseYear && releaseYear) existing.releaseYear = releaseYear;
        if (mediaMs > 0) {
          existing.durationSampleMs += mediaMs;
          existing.durationSamples += 1;
        }
      } else {
        allTracks.set(info.id, {
          name: info.name,
          artist: info.artist,
          album,
          genre,
          composer,
          releaseYear,
          ms,
          plays,
          durationSampleMs: mediaMs,
          durationSamples: mediaMs > 0 ? 1 : 0,
        });
      }
      const calendarYear = Number(date.slice(0, 4));
      yearCounts.set(calendarYear, (yearCounts.get(calendarYear) ?? 0) + plays);
    }

    if (header.skips >= 0) {
      const skips = parseNumeric(row[header.skips] ?? '');
      if (skips > 0) skipCount += plays < skips ? plays : skips;
    } else if (header.reason >= 0) {
      const reason = row[header.reason] ?? '';
      if (reason && reason !== 'NATURAL_END' && SKIP_REASON_RE.test(reason)) {
        skipCount += plays;
      }
    }

    totalMs += ms;
    totalPlays += plays;
    rowCount++;
  }

  function result(): TierBEnrichment {
    if (!rowCount) throw new Error('文件中没有可识别的播放记录。');
    let previous = 0;
    let streak = 0;
    let longestStreakDays = 0;
    const dates = [...days.keys()].sort();
    let busiest = dates[0];
    let bestDay = days.get(busiest)!;
    for (let i = 0; i < dates.length; i++) {
      const date = dates[i];
      const dayNum = Date.parse(date) / 86400000;
      streak = dayNum === previous + 1 ? streak + 1 : 1;
      if (streak > longestStreakDays) longestStreakDays = streak;
      previous = dayNum;
      const current = days.get(date)!;
      if (current.ms > bestDay.ms || (current.ms === bestDay.ms && current.plays > bestDay.plays)) {
        busiest = date;
        bestDay = current;
      }
    }
    return {
      totalMinutes: minutes(totalMs),
      totalPlays,
      skipRate: skipCount / totalPlays,
      longestStreakDays,
      hourlyDistribution,
      rowCount,
      sourceFileName,
      busiestDay: { date: busiest, minutes: minutes(bestDay.ms), plays: bestDay.plays, topTrack: favorite(bestDay).name },
      monthlyTop: [...months.keys()].sort().map(month => {
        const period = months.get(month)!;
        const top = favorite(period);
        return { month, minutes: minutes(period.ms), topTrack: top.name, topArtist: top.artist };
      }),
    };
  }
  function buildDataset(tierB: TierBEnrichment): ReplayDataset {
    const primaryYear =
      [...(yearCounts?.entries() ?? [])].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? new Date().getFullYear();
    const ranked = [...(allTracks?.values() ?? [])]
      .sort((a, b) => b.plays - a.plays || b.ms - a.ms || a.name.localeCompare(b.name))
      .slice(0, 100);

    const albumStats = new Map<
      string,
      { name: string; artist: string; plays: number; ms: number; year: number; genres: Set<string>; artwork: ResolvedArtwork }
    >();
    const artistStats = new Map<
      string,
      { name: string; plays: number; ms: number; genres: Set<string>; artwork: ResolvedArtwork }
    >();

    const songs: RankedSong[] = ranked.map((track, index) => {
      const artistName = track.artist || 'Unknown Artist';
      const albumName = track.album || track.name;
      const albumKey = `${artistName.toLowerCase()}\0${albumName.toLowerCase()}`;
      const artwork = buildArtwork(albumName, artistName);
      const avgDuration =
        track.durationSamples > 0
          ? Math.round(track.durationSampleMs / track.durationSamples)
          : track.plays > 0 && track.ms > 0
            ? Math.max(45000, Math.min(900000, Math.round(track.ms / track.plays)))
            : 210000;
      const genres = track.genre ? [track.genre] : [];
      const albumEntry = albumStats.get(albumKey);
      if (albumEntry) {
        albumEntry.plays += track.plays;
        albumEntry.ms += track.ms;
        if (!albumEntry.year && track.releaseYear) albumEntry.year = track.releaseYear;
        if (track.genre) albumEntry.genres.add(track.genre);
      } else {
        albumStats.set(albumKey, {
          name: albumName,
          artist: artistName,
          plays: track.plays,
          ms: track.ms,
          year: track.releaseYear,
          genres: new Set(genres),
          artwork,
        });
      }

      const artistKey = artistName.toLowerCase();
      const artistEntry = artistStats.get(artistKey);
      if (artistEntry) {
        artistEntry.plays += track.plays;
        artistEntry.ms += track.ms;
        if (track.genre) artistEntry.genres.add(track.genre);
      } else {
        artistStats.set(artistKey, {
          name: artistName,
          plays: track.plays,
          ms: track.ms,
          genres: new Set(genres),
          artwork,
        });
      }

      return {
        rank: index + 1,
        id: `local-song-${index + 1}-${hashString(`${artistName}\0${track.name}`)}`,
        name: track.name,
        artistName,
        albumName,
        albumId: `local-album-${hashString(albumKey)}`,
        composerName: track.composer || undefined,
        releaseDate: track.releaseYear ? `${track.releaseYear}-01-01` : '',
        releaseYear: track.releaseYear,
        genreNames: genres,
        durationInMillis: avgDuration,
        appleMusicUrl: appleSearchUrl(`${track.name} ${artistName}`),
        artwork,
        audioSeed: hashString(`${artistName}\0${track.name}`),
      };
    });

    const albums: RankedAlbum[] = [...albumStats.entries()]
      .sort((a, b) => b[1].plays - a[1].plays || b[1].ms - a[1].ms)
      .slice(0, 10)
      .map(([key, item], index) => ({
        rank: index + 1,
        id: `local-album-${hashString(key)}`,
        name: item.name,
        artistName: item.artist,
        releaseDate: item.year ? `${item.year}-01-01` : '',
        releaseYear: item.year,
        genreNames: [...item.genres],
        appleMusicUrl: appleSearchUrl(`${item.name} ${item.artist}`),
        artwork: item.artwork,
      }));

    const artists: RankedArtist[] = [...artistStats.values()]
      .sort((a, b) => b.plays - a.plays || b.ms - a.ms)
      .slice(0, 10)
      .map((item, index) => ({
        rank: index + 1,
        id: `local-artist-${index + 1}-${hashString(item.name)}`,
        name: item.name,
        genreNames: [...item.genres],
        appleMusicUrl: appleSearchUrl(item.name),
        artwork: item.artwork,
      }));

    const monthly: MonthlyHighlight[] = tierB.monthlyTop
      .filter(entry => entry.month.startsWith(`${primaryYear}-`))
      .map(entry => {
        const month = Number(entry.month.slice(5, 7)) || 1;
        const artistName = entry.topArtist || 'Unknown Artist';
        const matched = songs.find(song => song.name === entry.topTrack && song.artistName === artistName);
        return {
          month,
          topSong: {
            id: matched?.id ?? `local-month-${entry.month}`,
            name: entry.topTrack,
            artistName,
            albumName: matched?.albumName ?? entry.topTrack,
            artwork: matched?.artwork ?? buildArtwork(entry.topTrack, artistName),
            appleMusicUrl: matched?.appleMusicUrl ?? appleSearchUrl(`${entry.topTrack} ${artistName}`),
          },
          topArtist: { id: `local-month-artist-${entry.month}`, name: artistName },
        };
      });

    return {
      year: primaryYear,
      expectedYear: primaryYear,
      period: 'year',
      storefront: 'local',
      source: 'local',
      songs,
      albums,
      artists,
      extended:
        monthly.length >= 2
          ? {
              monthly,
              songSignals: {},
              ratingsAvailable: false,
              libraryAvailable: false,
              recentRotation: [],
            }
          : undefined,
    };
  }

  function fullResult(): PlayHistoryImportResult {
    const tierB = result();
    return { tierB, dataset: buildDataset(tierB) };
  }

  return {
    record,
    result,
    fullResult,
    getNeeded: () => header?.needed,
  };
}

export function createCsvReader(fileName: string, options?: { includeDataset?: boolean }) {
  const stats = history(fileName, Boolean(options?.includeDataset));
  const row: string[] = [];
  let field = '';
  let quoted = false;
  let closing = false;
  let delimCode = 0;
  let delimChar = '';

  function write(chunk: string) {
    const len = chunk.length;
    let i = 0;
    let needed = stats.getNeeded();
    while (i < len) {
      if (!quoted && !field && delimCode !== 0 && row.length === 0) {
        const nl = chunk.indexOf('\n', i);
        if (nl >= 0) {
          const lineEnd = nl > i && chunk.charCodeAt(nl - 1) === 13 ? nl - 1 : nl;
          if (lineEnd === i) {
            i = nl + 1;
            continue;
          }
          let pos = i;
          let col = 0;
          let fallback = false;
          let nextQ = chunk.indexOf('"', i);
          if (nextQ >= lineEnd) nextQ = -1;
          while (pos <= lineEnd) {
            if (pos === nextQ) {
              const qEnd = chunk.indexOf('"', pos + 1);
              if (qEnd < 0 || qEnd >= lineEnd) {
                fallback = true;
                break;
              }
              const afterQ = qEnd + 1;
              if (afterQ < lineEnd && chunk.charCodeAt(afterQ) !== delimCode) {
                fallback = true;
                break;
              }
              const keep = !needed || (col < needed.length && needed[col] === 1);
              row[col] = keep ? trimSlice(chunk, pos + 1, qEnd) : '';
              col++;
              if (afterQ >= lineEnd) {
                pos = lineEnd + 1;
                break;
              }
              pos = afterQ + 1;
              nextQ = chunk.indexOf('"', pos);
              if (nextQ >= lineEnd) nextQ = -1;
            } else {
              let sep = chunk.indexOf(delimChar, pos);
              if (sep < 0 || sep > lineEnd) sep = lineEnd;
              if (nextQ >= 0 && nextQ < sep) {
                fallback = true;
                break;
              }
              const keep = !needed || (col < needed.length && needed[col] === 1);
              row[col] = keep ? trimSlice(chunk, pos, sep) : '';
              col++;
              pos = sep + 1;
            }
          }
          if (!fallback) {
            row.length = col;
            stats.record(row);
            row.length = 0;
            if (!needed) needed = stats.getNeeded();
            i = nl + 1;
            continue;
          }
          row.length = 0;
        }
      }

      if (quoted) {
        if (closing) {
          const code = chunk.charCodeAt(i);
          if (code === 34) {
            field += '"';
            closing = false;
            i++;
            continue;
          }
          quoted = false;
          closing = false;
          continue;
        }
        const nextQuote = chunk.indexOf('"', i);
        if (nextQuote < 0) {
          field += chunk.slice(i);
          return;
        }
        if (nextQuote > i) field += chunk.slice(i, nextQuote);
        closing = true;
        i = nextQuote + 1;
        continue;
      }

      const code = chunk.charCodeAt(i);
      if (code === 34) {
        quoted = true;
        i++;
        continue;
      }
      if (delimCode === 0 && (code === 44 || code === 59 || code === 9)) {
        delimCode = code;
        delimChar = String.fromCharCode(code);
      }
      if (code === delimCode || code === 10 || code === 13) {
        row.push(field ? field.trim() : '');
        field = '';
        if (code === 10 || code === 13) {
          stats.record(row);
          row.length = 0;
          if (!needed) needed = stats.getNeeded();
        }
        i++;
        continue;
      }

      const col = row.length;
      const keep = !needed || (col < needed.length && needed[col] === 1);
      const start = i;
      if (delimCode !== 0) {
        while (i < len) {
          const c = chunk.charCodeAt(i);
          if (c === delimCode || c === 10 || c === 13 || c === 34) break;
          i++;
        }
      } else {
        while (i < len) {
          const c = chunk.charCodeAt(i);
          if (c === 44 || c === 59 || c === 9 || c === 10 || c === 13 || c === 34) break;
          i++;
        }
      }

      if (i < len) {
        const next = chunk.charCodeAt(i);
        if (!field && next !== 34) {
          if (delimCode === 0 && (next === 44 || next === 59 || next === 9)) {
            delimCode = next;
            delimChar = String.fromCharCode(next);
          }
          row.push(keep ? trimSlice(chunk, start, i) : '');
          if (next === 10 || next === 13) {
            stats.record(row);
            row.length = 0;
            if (!needed) needed = stats.getNeeded();
          }
          i++;
          continue;
        }
      }
      if (keep) field += chunk.slice(start, i);
    }
  }

  function finish() {
    write('\n');
    if (quoted) throw new Error('CSV 文件中的引号没有闭合。');
    return stats.result();
  }
  function finishFull() {
    write('\n');
    if (quoted) throw new Error('CSV 文件中的引号没有闭合。');
    return stats.fullResult();
  }
  return { write, finish, finishFull };
}

export function parseTierBCsvText(csvText: string, fileName: string): TierBEnrichment {
  const reader = createCsvReader(fileName);
  reader.write(csvText);
  return reader.finish();
}

export function parsePlayHistoryCsvText(csvText: string, fileName: string): PlayHistoryImportResult {
  const reader = createCsvReader(fileName, { includeDataset: true });
  reader.write(csvText);
  return reader.finishFull();
}
