import { appleSearchUrl } from './api/apple-search';
import { canonical, hasSongTitle, isCatalogId, nameKey } from './catalog-name';
import { plainSleeve } from './color';
import { csvRows } from './csv-rows';
import { derivePalette, generateArtwork, hashString } from './demo/artwork-generator';
import { historyCollections, historyStorefront, localAlbumId } from './history-collections';
import { foldEarlierSongs, withEarlierCredits } from './history-merge';
import { Tally } from './monthly-leaders';
import { OVERVIEW_TRACKS, REPORT_YEAR } from './season';
import { ListeningClock, type ActivityDetails } from './tier-b-activity';
import type { TrackLibrary } from './tier-b-library';
import type {
  ListeningInsights,
  MonthlyHighlight,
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

interface DatasetTrack extends TrackInfo {
  identifier: string;
  album: string;
  albumId?: string;
  genre: string;
  composer: string;
  releaseYear: number;
  ms: number;
  plays: number;
  timedPlays: number;
  durationSampleMs: number;
  durationSamples: number;
  months: number[];
}

interface TrackPlay extends TrackInfo {
  identifier?: string;
  album: string;
  plays: number;
  duration?: number;
  mediaMs: number;
  month?: number;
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
  timedPlays: number;
  ms: number;
  tracks: Map<number, TrackStats>;
}

interface DayPeriod extends Period {
  month: Period;
}

const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const SKIP_REASON_RE = /^(?:skip(?:ped)?|next|prev(?:ious)?|forward)(?:[ _-]|$)|^(?:track_skipped_(?:forwards|backwards)|true|yes|1)$/i;
const NO_SKIP_REASON_RE = /^(?:natural[ _-]end(?:_of_track)?|not[ _-]skipped|false|no|0)$/i;
const DESC_DASH_RE = /\s+[-–—]\s+/;

const ZONED_TIMESTAMP_RE = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const OFFSET_SECONDS_RE = /^[+-]?\d{1,5}$/;
const MAX_OFFSET_SECONDS = 14 * 3600;
const TIMED_SHARE_FOR_TOTAL = 0.95;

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
  const eventStart = find('Event Start Timestamp', 'Start Time');
  const date = find('Date Played', 'Play Date UTC', 'Play Date', 'Event Start Timestamp',
    'Event Timestamp', 'Last Event Start Timestamp', 'Start Time', 'Last Played Date', 'Date', 'Timestamp');
  if (date < 0) throw new Error('找不到播放日期列，请选择播放历史文件。');
  const event = find('Event Type');
  const firstEvent = find('First Event Timestamp');
  const eventEnd = find('Event End Timestamp');
  const containerType = find('Container Type');
  const containerAlbum = find('Container Album Name');
  const containerId = find('Container ID');
  const recordKind: TierBEnrichment['recordKind'] = event >= 0 ? 'activity'
    : date === find('Last Event Start Timestamp') ? 'recent'
    : date === find('Last Played Date') && find('Track Name') >= 0 && find('Is User Initiated') >= 0 ? 'tracks'
    : 'plays';
  const duration = find('Play Duration Milliseconds', 'Play Duration in Milliseconds',
    'Play Duration MS', 'Duration In Millis', 'Duration MS', 'Milliseconds Played', 'MS Played',
    'Play Duration', 'Total Play Duration In Millis');
  const mediaDuration = includeDataset ? find('Media Duration In Milliseconds', 'Media Duration In Millis',
    'Track Duration Milliseconds', 'Duration') : -1;
  const seconds = find('Play Duration Seconds', 'Seconds Played', 'Duration Seconds');
  const minutesCol = find('Play Duration Minutes', 'Minutes Played', 'Minutes');
  const hours = find('Hours');
  const hoursPlayed = find('Hours Played');
  const offset = find('UTC Offset In Seconds');
  const mediaType = offset >= 0 ? find('Media Type') : -1;
  const eventId = offset >= 0 ? find('Event ID') : -1;
  const title = recordKind === 'tracks' ? -1 : find('Song Name', 'Track Name', 'Song Title', 'Title', 'Content Name');
  const description = recordKind === 'tracks' ? find('Track Name') : find('Track Description', 'Track');
  const trackId = find('Apple Music Track Identifier', 'Track Identifier');
  const reference = find('Track Reference');
  const country = includeDataset ? find('Country', 'ISO Country') : -1;
  const artist = find('Artist Name', 'Artist', 'Album Artist');
  const album = recordKind === 'plays'
    ? find('Album Name', 'Album', 'Collection Name', 'Container Name')
    : find('Album Name', 'Album', 'Collection Name');
  const genre = includeDataset ? find('Genre', 'Genre Name', 'Primary Genre') : -1;
  const composer = includeDataset ? find('Composer', 'Composer Name') : -1;
  const releaseDate = includeDataset ? find('Release Date', 'Release Year', 'Year') : -1;
  const reason = find('End Reason Type', 'End Reason', 'Reason End', 'Skipped');
  const skips = find('Skip Count', 'Skips', 'Total Skips');
  const plays = find('Play Count', 'Plays', 'Number Of Plays', 'Count', 'Total Plays');
  const hasDuration = duration >= 0 || seconds >= 0 || minutesCol >= 0 || hoursPlayed >= 0;
  if ((event >= 0 && !hasDuration) ||
      (find('Date Played', 'Play Date UTC', 'Play Date') < 0 && title < 0 && description < 0)) {
    throw new Error('找不到播放记录，请选择播放历史文件。');
  }
  const needed = new Uint8Array(Math.max(headers.length, 32));
  for (const col of [
    date, event, firstEvent, eventStart, eventEnd, trackId, reference, country, duration, mediaDuration, seconds, minutesCol, hours, hoursPlayed,
    offset, mediaType, eventId, containerType, containerAlbum, containerId,
    title, description, artist, album, genre, composer, releaseDate, reason, skips, plays,
  ]) {
    if (col >= 0 && col < needed.length) needed[col] = 1;
  }
  return {
    date,
    event,
    firstEvent,
    eventStart,
    eventEnd,
    containerType,
    containerAlbum,
    containerId,
    trackId,
    reference,
    country,
    recordKind,
    duration,
    mediaDuration,
    seconds,
    minutes: minutesCol,
    hasDuration,
    hoursPlayed,
    hours,
    offset,
    mediaType,
    eventId,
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

function parseNumeric(raw = ''): number | undefined {
  const len = raw.length;
  if (!len) return;
  let value = 0;
  for (let i = 0; i < len; i++) {
    const c = raw.charCodeAt(i);
    if (c >= 48 && c <= 57) {
      value = value * 10 + (c - 48);
    } else {
      if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(raw)) return;
      const parsed = Number(raw.replaceAll(',', ''));
      return Number.isFinite(parsed) ? parsed : undefined;
    }
  }
  return Number.isSafeInteger(value) ? value : undefined;
}

function durationMs(row: string[], header: ReturnType<typeof columns>) {
  if (header.duration >= 0) {
    const ms = parseNumeric(row[header.duration]);
    if (ms !== undefined) return ms;
  }
  if (header.seconds >= 0) {
    const seconds = parseNumeric(row[header.seconds]);
    if (seconds !== undefined) return seconds * 1000;
  }
  if (header.minutes >= 0) {
    const minutes = parseNumeric(row[header.minutes]);
    if (minutes !== undefined) return minutes * 60000;
  }
  const hoursField = header.hoursPlayed >= 0 ? row[header.hoursPlayed] : row[header.hours];
  if (header.hoursPlayed >= 0 || (!header.hasDuration && hoursField?.includes('.'))) {
    const hours = parseNumeric(hoursField);
    if (hours !== undefined) return hours * 3600000;
  }
}

function parseOffsetSeconds(raw = '') {
  if (!OFFSET_SECONDS_RE.test(raw)) return;
  const seconds = Number(raw);
  return Math.abs(seconds) <= MAX_OFFSET_SECONDS ? seconds : undefined;
}

function reportedMinutes(ms: number, timedPlays: number, plays: number) {
  return timedPlays > 0 && timedPlays >= plays * TIMED_SHARE_FOR_TOTAL ? minutes(ms) : null;
}

function addTrackToPeriod(period: Period, info: TrackInfo, duration: number | undefined, plays: number) {
  const ms = duration ?? 0;
  if (duration !== undefined) period.timedPlays += plays;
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

function favorite(period: Period, preferNamed = false) {
  let best: TrackStats | undefined;
  for (const track of period.tracks.values()) {
    if (preferNamed && best && hasSongTitle(best.info) !== hasSongTitle(track.info)) {
      if (hasSongTitle(track.info)) best = track;
      continue;
    }
    if (!best || track.plays > best.plays || (track.plays === best.plays && track.ms > best.ms)) {
      best = track;
    }
  }
  return best!.info;
}

function mostPlayed(a: DatasetTrack, b: DatasetTrack) {
  return b.plays - a.plays || b.ms - a.ms || a.name.localeCompare(b.name);
}

function hasFullTime({ plays, timedPlays, ms }: Period) {
  return plays === timedPlays && ms > 0;
}

function parseYear(value: string): number {
  const match = YEAR_RE.exec(value);
  return match ? Number(match[1]) : 0;
}

function buildArtwork(title: string, artist: string, language?: string, compact = false): ResolvedArtwork {
  const seed = hashString(`${artist}\0${title}`);
  const bgHex = PALETTE_SEEDS[seed % PALETTE_SEEDS.length];
  const palette = derivePalette(bgHex);
  return {
    ...palette,
    hasSourceBg: false,
    url: compact ? plainSleeve(bgHex) : generateArtwork(seed, title, artist, palette, language),
  };
}

type Header = ReturnType<typeof columns>;
type RecentSnapshot = { header: Header; tracks: Map<string, { day: string; row: string[] } | null> };

function trackId(row: string[], header: Header) {
  const id = row[header.trackId];
  return id && id !== 'N/A' ? id : row[header.reference];
}

export function createRecentReader(year: number) {
  let snapshot: RecentSnapshot | undefined;
  const rows = csvRows({
    getNeeded: () => snapshot?.header.needed,
    record(row) {
      if (!snapshot) {
        if (!row.some(Boolean)) return;
        const header = columns(row, true);
        if (header.recordKind !== 'recent' || header.firstEvent < 0 || header.plays < 0) throw new Error('missing-csv');
        snapshot = { header, tracks: new Map() };
        return;
      }
      const { header, tracks } = snapshot;
      const id = trackId(row, header);
      if (!isCatalogId(id)) return;
      const start = row[header.firstEvent];
      const end = row[header.date];
      if (!start || !end || !durationMs(row, header)) return;
      const day = parsePlayDate(end);
      if (!day?.startsWith(`${year}-`) || day !== parsePlayDate(start)) return;
      if (!(Date.parse(start) <= Date.parse(end))) return;
      const title = row[header.title] || row[header.description];
      const plays = parseNumeric(row[header.plays]);
      if (!title || title === 'N/A' || !plays || !Number.isSafeInteger(plays)) return;
      const previous = tracks.get(id);
      if (previous === undefined) tracks.set(id, { day, row: row.slice() });
      else if (previous && (previous.row.length !== row.length || previous.row.some((value, index) => value !== row[index]))) {
        tracks.set(id, null);
      }
    },
  });
  return {
    write: rows.write,
    finish() {
      rows.finish();
      return snapshot;
    },
  };
}

function history(sourceFileName: string, includeDataset: boolean, year: number, language?: string, activity?: ActivityDetails) {
  let header: Header | undefined;
  let dailyEnd = '';
  let recentExtension: TierBEnrichment['recentExtension'];
  const days = new Map<string, DayPeriod>();
  const months = new Map<string, Period>();
  const allTracks = includeDataset ? new Map<number, DatasetTrack>() : undefined;
  const earlierTracks = includeDataset ? new Map<string, DatasetTrack>() : undefined;
  const prefix = `${year}-`;
  let hasOtherYear = false;
  const dateCache = new Map<string, string | undefined>();
  const descCache = new Map<string, Pick<TrackInfo, 'name' | 'artist'>>();
  const trackByKey = new Map<string, TrackInfo>();
  const seenTrackEvents = new Set<string>();
  const clock = activity?.clock ?? new ListeningClock(year);
  let country = '';
  let nextTrackId = 1;
  let totalMs = 0;
  let totalPlays = 0;
  let skipCount = 0;
  let reportedSkips = 0;
  let independentSkips = false;
  let missingSkipCount = false;
  let timedPlays = 0;
  let playsWithSkipData = 0;
  let rowCount = 0;

  let lastDateRaw = '';
  let lastDateVal: string | undefined;
  let lastDayKey = '';
  let lastDayPeriod: DayPeriod | undefined;

  function internTrack(artist: string, name: string, key: string): TrackInfo {
    let info = trackByKey.get(key);
    if (!info) {
      info = { id: nextTrackId++, name, artist };
      trackByKey.set(key, info);
    } else {
      info.name ||= name;
      info.artist ||= artist;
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
        month = { ms: 0, plays: 0, timedPlays: 0, tracks: new Map<number, TrackStats>() };
        months.set(monthKey, month);
      }
      day = { ms: 0, plays: 0, timedPlays: 0, tracks: new Map<number, TrackStats>(), month };
      days.set(date, day);
    }
    lastDayKey = date;
    lastDayPeriod = day;
    return day;
  }

  function parseDescription(rawDesc: string) {
    const cached = descCache.get(rawDesc);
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
    const info = { artist, name };
    if (descCache.size < 8192) descCache.set(rawDesc, info);
    return info;
  }

  function readTrack(row: string[], header: Header) {
    const description = row[header.description];
    const meta = description && description !== 'N/A' ? parseDescription(description) : undefined;
    const title = row[header.title];
    const credit = row[header.artist];
    const name = title && title !== 'N/A' ? title : meta?.name || '';
    const artist = credit && credit !== 'N/A' ? credit : meta?.artist || '';
    const album = row[header.album] ?? '';
    const identifier = trackId(row, header);
    const key = identifier && identifier !== 'N/A' ? `track:${identifier}`
      : header.recordKind === 'activity' && album ? `${artist}\0${name}\0${album}` : `${artist}\0${name}`;
    return { name, artist, album, identifier, key };
  }

  function playCount(row: string[], header: Header, duration?: number) {
    if (header.event >= 0 && !duration) return;
    const plays = header.plays >= 0 ? parseNumeric(row[header.plays]) : 1;
    return Number.isSafeInteger(plays) ? plays : undefined;
  }

  function mediaDuration(row: string[], header: Header) {
    return header.mediaDuration >= 0 ? parseNumeric(row[header.mediaDuration]) ?? 0 : 0;
  }

  function addPlay<Key>(tracks: Map<Key, DatasetTrack>, key: Key, row: string[], header: Header, play: TrackPlay) {
    const { id, name, artist, album, identifier, plays, duration, mediaMs, month } = play;
    const genre = header.genre >= 0 ? row[header.genre] ?? '' : '';
    const composer = header.composer >= 0 ? row[header.composer] ?? '' : '';
    const releaseYear = header.releaseDate >= 0 ? parseYear(row[header.releaseDate] ?? '') : 0;
    let track = tracks.get(key);
    if (!track) {
      track = {
        id, name, artist, identifier: identifier ?? '', album, genre, composer, releaseYear,
        ms: 0, plays: 0, timedPlays: 0, durationSampleMs: 0, durationSamples: 0,
        months: month === undefined ? [] : Array<number>(12).fill(0),
      };
      tracks.set(key, track);
    }
    track.name ||= name;
    track.artist ||= artist;
    track.album ||= album;
    track.genre ||= genre;
    track.composer ||= composer;
    track.releaseYear ||= releaseYear;
    track.ms += duration ?? 0;
    track.plays += plays;
    if (duration !== undefined) track.timedPlays += plays;
    if (month !== undefined) track.months[month] += duration ?? 0;
    if (mediaMs > 0) {
      track.durationSampleMs += mediaMs;
      track.durationSamples += 1;
    }
  }

  function addEarlierPlay(row: string[], header: Header, duration?: number) {
    const plays = playCount(row, header, duration);
    if (!earlierTracks || !plays) return;
    const { key, ...track } = readTrack(row, header);
    addPlay(earlierTracks, key, row, header, { ...track, id: 0, plays, duration, mediaMs: mediaDuration(row, header) });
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
      header = columns(row, includeDataset || !!activity);
      return;
    }

    consume(row, header);
  }

  function consume(row: string[], header: Header) {
    if (header.event >= 0 && row[header.event]?.toUpperCase() !== 'PLAY_END') return;
    const rawTimestamp = row[header.date];
    if (!rawTimestamp) return;
    const timestamp = /^\d{13}$/.test(rawTimestamp) ? new Date(Number(rawTimestamp)).toISOString() : rawTimestamp;
    const date = resolveDate(timestamp);
    if (!date) return;
    const duration = durationMs(row, header);
    if ((includeDataset || activity) && header.offset >= 0 && duration && header.recordKind === 'activity' && header.eventStart >= 0) {
      countLocalTime(row, header, duration);
    }
    if (!date.startsWith(prefix)) {
      hasOtherYear = true;
      if (date < prefix) addEarlierPlay(row, header, duration);
      return;
    }

    if (header.recordKind === 'plays' && date > dailyEnd) dailyEnd = date;
    const plays = playCount(row, header, duration);
    if (plays === undefined) return;
    if (header.recordKind === 'tracks') {
      const description = row[header.description];
      if (!description || description === 'N/A') return;
      const key = `${timestamp}\0${description}`;
      if (seenTrackEvents.has(key)) return;
      seenTrackEvents.add(key);
    }
    const skips = parseNumeric(row[header.skips]);
    if (header.skips >= 0) {
      if (skips !== undefined && Number.isSafeInteger(skips)) {
        reportedSkips += skips;
        if (skips > plays) independentSkips = true;
      } else {
        missingSkipCount = true;
      }
    }
    const { name, artist, album, identifier, key } = readTrack(row, header);
    if (header.recordKind === 'plays' || header.recordKind === 'recent') activity?.completed?.exclude(date, name);
    if (!plays) return;
    const ms = duration ?? 0;
    if (duration !== undefined) timedPlays += plays;

    const info = internTrack(artist, name, key);
    const day = resolveDay(date);
    addTrackToPeriod(day, info, duration, plays);
    addTrackToPeriod(day.month, info, duration, plays);

    const mediaMs = mediaDuration(row, header);
    if (activity && header.recordKind === 'tracks') activity.completed?.identify(timestamp, name, artist);
    if (activity && header.recordKind === 'activity') {
      const albumId = album && row[header.containerType] === 'ALBUM' && isCatalogId(row[header.containerId])
        && canonical(row[header.containerAlbum]) === canonical(album) ? row[header.containerId] : undefined;
      const detail = { artist, album, albumId, duration: mediaMs };
      activity.record(date, name, ms, detail);
      if (row[header.reason] === 'NATURAL_END_OF_TRACK') {
        activity.completed?.confirm(date, row[header.eventEnd], name, detail);
      }
    }

    if (allTracks) {
      country ||= row[header.country];
      const month = Number(date.slice(5, 7)) - 1;
      addPlay(allTracks, info.id, row, header, { ...info, name, artist, identifier, album, plays, duration, mediaMs, month });
    }

    if (skips !== undefined && Number.isSafeInteger(skips) && skips <= plays) {
      skipCount += skips;
      playsWithSkipData += plays;
    } else if (skips === undefined && header.reason >= 0) {
      const reason = row[header.reason] ?? '';
      const skipped = SKIP_REASON_RE.test(reason);
      if (skipped || NO_SKIP_REASON_RE.test(reason)) {
        playsWithSkipData += plays;
        if (skipped) skipCount += plays;
      }
    }

    totalMs += ms;
    totalPlays += plays;
    rowCount++;
  }

  function countLocalTime(row: string[], header: Header, duration: number) {
    if (header.mediaType >= 0 && row[header.mediaType]?.toUpperCase() !== 'AUDIO') return;
    const offset = parseOffsetSeconds(row[header.offset]);
    const timestamp = row[header.eventStart];
    const start = /^\d{13}$/.test(timestamp) ? Number(timestamp)
      : ZONED_TIMESTAMP_RE.test(timestamp) ? Date.parse(timestamp) : NaN;
    if (offset === undefined || !Number.isFinite(start)) return;
    const id = trackId(row, header);
    const description = row[header.description];
    const meta = description && description !== 'N/A' ? parseDescription(description) : undefined;
    const eventId = row[header.eventId];
    clock.add(start, offset, duration, eventId && eventId !== 'N/A' ? eventId : '', {
      name: row[header.title] || meta?.name || '',
      artist: row[header.artist] || meta?.artist || '',
      album: row[header.album] ?? '',
      id: isCatalogId(id) ? id : '',
    });
  }

  function appendRecent(snapshot?: RecentSnapshot) {
    if (!snapshot || header?.recordKind !== 'plays' || !rowCount || recentExtension) return;
    const before = totalPlays;
    for (const track of snapshot.tracks.values()) {
      if (track && track.day > dailyEnd) consume(track.row, snapshot.header);
    }
    if (totalPlays > before) recentExtension = { dailyEnd, plays: totalPlays - before };
  }

  function result(): TierBEnrichment {
    if (!rowCount && hasOtherYear) throw new Error('no-plays-in-year');
    if (!rowCount || !header) throw new Error('文件中没有可识别的播放记录。');
    let previous = 0;
    let streak = 0;
    let longestStreakDays = 0;
    const dates = [...days.keys()].sort();
    const completeTime = totalPlays === timedPlays;
    let busiest = dates[0];
    let bestDay = days.get(busiest)!;
    for (let i = 0; i < dates.length; i++) {
      const date = dates[i];
      const dayNum = Date.parse(date) / 86400000;
      streak = dayNum === previous + 1 ? streak + 1 : 1;
      if (streak > longestStreakDays) longestStreakDays = streak;
      previous = dayNum;
      const current = days.get(date)!;
      const timeDifference = completeTime ? current.ms - bestDay.ms : 0;
      if (timeDifference > 0 || (timeDifference === 0 && current.plays > bestDay.plays)) {
        busiest = date;
        bestDay = current;
      }
    }
    return {
      recordKind: header.recordKind,
      ...(recentExtension && { recentExtension }),
      firstPlayDate: dates[0],
      lastPlayDate: dates[dates.length - 1],
      activeDays: dates.length,
      totalMinutes: reportedMinutes(totalMs, timedPlays, totalPlays),
      totalPlays,
      timedPlays,
      skipRate: playsWithSkipData === totalPlays && !independentSkips ? skipCount / totalPlays : null,
      skipCount: header.skips >= 0 && !missingSkipCount ? reportedSkips : undefined,
      playsWithSkipData,
      longestStreakDays,
      rowCount,
      sourceFileName,
      busiestDay: { date: busiest, minutes: completeTime ? minutes(bestDay.ms) : null, plays: bestDay.plays, topTrack: favorite(bestDay).name },
      monthlyTop: [...months.keys()].sort().map(month => {
        const period = months.get(month)!;
        const top = favorite(period, true);
        return { month, minutes: period.timedPlays === period.plays ? minutes(period.ms) : null, topTrack: top.name, topArtist: top.artist };
      }),
    };
  }
  function calendar() {
    return Array.from({ length: 12 }, (_, index) => months.get(prefix + String(index + 1).padStart(2, '0')));
  }

  function listeningInsights({ totalMinutes }: TierBEnrichment): ListeningInsights | undefined {
    if (!totalMinutes) return;
    const monthlyMs = calendar().map(period => period?.ms ?? 0);
    const clockSongs = clock.songs();
    return { totalMinutes, monthlyMs, hourlyMs: clock.hours(), ...(clockSongs.length && { clockSongs }) };
  }

  function withEarlierSongs(
    annual: RankedSong[], songByTrack: Map<number, RankedSong>, toSong: (track: DatasetTrack, index: number) => RankedSong,
  ) {
    if (!earlierTracks?.size) return foldEarlierSongs(annual);
    const recurring = new Map<RankedSong, RankedSong>();
    const catalogued: RankedSong[] = [];
    const named: RankedSong[] = [];
    let index = annual.length;
    for (const [key, track] of [...earlierTracks].sort(([, a], [, b]) => mostPlayed(a, b))) {
      const current = songByTrack.get(trackByKey.get(key)?.id ?? 0);
      if (current && hasSongTitle(current)) {
        recurring.set(current, withEarlierCredits(current, {
          composerName: track.composer, genreNames: track.genre ? [track.genre] : [],
        }));
      } else if (hasSongTitle(track)) {
        const song = { ...toSong(track, index++), history: undefined };
        (isCatalogId(song.id) ? catalogued : named).push(song);
      }
    }
    const { songs, earlierSongs = [] } = foldEarlierSongs(catalogued, named);
    return foldEarlierSongs(
      annual.map(song => recurring.get(song) ?? song),
      [...songs, ...earlierSongs].sort((a, b) => a.rank - b.rank),
    );
  }

  function buildDataset(tierB: TierBEnrichment, library?: TrackLibrary): ReplayDataset {
    const ranked = [...(allTracks?.values() ?? [])].sort(mostPlayed);

    const matches = activity?.match(days);
    for (const track of activity?.completed?.additional() ?? []) {
      ranked.push({
        id: nextTrackId++, name: track.name, artist: track.artist, album: track.album, albumId: track.albumId, identifier: '',
        genre: '', composer: '', releaseYear: 0, durationSampleMs: track.duration, durationSamples: 1,
        plays: 0, ms: 0, timedPlays: 0, months: [],
      });
    }
    const untimed = calendar().map(period => period && !hasFullTime(period) ? period.tracks : undefined);
    const weights = ({ id, months: times }: { id: number; months: number[] }) =>
      untimed.some(tracks => tracks?.has(id)) && { monthWeights: times.map((ms, month) => untimed[month]?.get(id)?.plays ?? ms) };
    const sleeves = new Map<string, ResolvedArtwork>();
    function toSong(track: DatasetTrack, index: number): RankedSong {
      const metadata = library?.get(track.identifier);
      const observed = matches?.get(track.id);
      const genre = track.genre || metadata?.genre;
      const composer = track.composer || metadata?.composer;
      const releaseYear = track.releaseYear || metadata?.releaseYear || 0;
      const releaseDate = !track.releaseYear && metadata?.releaseDate
        ? metadata.releaseDate : releaseYear ? `${releaseYear}-01-01` : '';
      const artistName = track.artist || observed?.artist || '';
      const albumName = track.album.trim() || metadata?.album || observed?.album || '';
      const title = albumName || track.name;
      const key = `${artistName}\0${title}`;
      const artwork = sleeves.get(key) ?? buildArtwork(title, artistName, language, index >= OVERVIEW_TRACKS);
      sleeves.set(key, artwork);
      const knownDuration = track.durationSamples
        ? Math.round(track.durationSampleMs / track.durationSamples) : metadata?.duration || observed?.duration;
      const duration = knownDuration || (track.timedPlays > 0 && track.ms > 0
        ? Math.max(45000, Math.min(900000, Math.round(track.ms / track.timedPlays))) : 0);
      const genres = genre ? [genre] : [];
      return {
        rank: index + 1,
        history: track.plays ? { plays: track.plays, ms: track.ms, months: track.months, ...weights(track) } : undefined,
        id: isCatalogId(track.identifier) ? track.identifier : `local-song-${index + 1}-${hashString(`${artistName}\0${track.name}`)}`,
        name: track.name,
        artistName,
        albumName,
        albumId: track.albumId ?? (observed && canonical(observed.album) === canonical(albumName) ? observed.albumId : undefined)
          ?? (albumName && artistName ? localAlbumId(artistName, albumName) : undefined),
        composerName: composer || undefined,
        workName: metadata?.workName,
        movementName: metadata?.movementName,
        movementNumber: metadata?.movementNumber,
        movementCount: metadata?.movementCount,
        releaseDate,
        releaseYear,
        genreNames: genres,
        durationInMillis: duration,
        estimatedDuration: !knownDuration && duration > 0,
        appleMusicUrl: track.name && artistName ? appleSearchUrl(`${track.name} ${artistName}`) : '',
        artwork,
        audioSeed: hashString(`${artistName}\0${track.name}`),
      };
    }

    const annual = ranked.map(toSong);
    const songByTrack = new Map(ranked.map((track, i) => [track.id, annual[i]]));
    const { songs, earlierSongs } = withEarlierSongs(annual, songByTrack, toSong);
    const monthly: MonthlyHighlight[] = tierB.monthlyTop
      .map(entry => {
        const month = Number(entry.month.slice(5, 7)) || 1;
        const period = months.get(entry.month)!;
        const matched = songByTrack.get(favorite(period, true).id)!;
        const tally = new Tally<RankedSong>();
        const timed = hasFullTime(period);
        for (const { info, ms, plays } of period.tracks.values()) {
          const song = songByTrack.get(info.id);
          if (song) tally.add(nameKey(song.artistName), song, timed ? ms : plays);
        }
        const artistSong = tally.winner();
        return {
          month,
          topSong: {
            id: matched.id,
            name: entry.topTrack,
            artistName: matched.artistName,
            albumName: matched.albumName,
            durationInMillis: matched.estimatedDuration ? undefined : matched.durationInMillis,
            artwork: matched.artwork,
            appleMusicUrl: matched.appleMusicUrl,
          },
          topArtist: artistSong ? { name: artistSong.artistName, songId: artistSong.id } : undefined,
        };
      });

    const insights = listeningInsights(tierB);
    return {
      year,
      expectedYear: year,
      period: 'year',
      storefront: historyStorefront(country),
      source: 'local',
      songs,
      ...(earlierSongs?.length && { earlierSongs }),
      ...(insights && { insights }),
      ...historyCollections(songs),
      extended: { monthly, songSignals: {}, ratingsAvailable: false, libraryAvailable: false, recentRotation: [] },
    };
  }

  function fullResult(library?: TrackLibrary): PlayHistoryImportResult {
    const tierB = result();
    return { tierB, dataset: buildDataset(tierB, library) };
  }

  return {
    record,
    appendRecent,
    result,
    fullResult,
    getNeeded: () => header?.needed,
  };
}

export function createCsvReader(
  fileName: string, options?: { includeDataset?: boolean; year?: number; language?: string }, activity?: ActivityDetails,
) {
  const stats = history(fileName, Boolean(options?.includeDataset), options?.year ?? REPORT_YEAR, options?.language, activity);
  const rows = csvRows(stats);

  function finish(snapshot?: RecentSnapshot) {
    rows.finish();
    stats.appendRecent(snapshot);
    return stats.result();
  }
  function finishFull(library?: TrackLibrary, snapshot?: RecentSnapshot) {
    rows.finish();
    stats.appendRecent(snapshot);
    return stats.fullResult(library);
  }
  return { write: rows.write, finish, finishFull };
}

export function parseTierBCsvText(csvText: string, fileName: string, year = REPORT_YEAR): TierBEnrichment {
  const reader = createCsvReader(fileName, { year });
  reader.write(csvText);
  return reader.finish();
}

export function parsePlayHistoryCsvText(csvText: string, fileName: string, year = REPORT_YEAR): PlayHistoryImportResult {
  const reader = createCsvReader(fileName, { includeDataset: true, year });
  reader.write(csvText);
  return reader.finishFull();
}
