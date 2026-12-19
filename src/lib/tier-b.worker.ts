import JSZip from 'jszip';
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

interface Track {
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

interface Period {
  plays: number;
  ms: number;
  tracks: Map<string, Track>;
}

export interface PlayHistoryImportResult {
  tierB: TierBEnrichment;
  dataset: ReplayDataset;
}

const PALETTE_SEEDS = [
  '#1f2a3a', '#3a2229', '#1e332c', '#2e2538', '#3c2a1d', '#1b2c3b',
  '#422922', '#263427', '#2b2434', '#393022', '#1d2733', '#3d2430',
  '#233136', '#33291f', '#242338', '#2e3828', '#e6dfd3', '#d8cfc0',
  '#c9d2d8', '#ddd0c8', '#cfd7cc', '#d7cfe0', '#181c24', '#2d1e20',
];

const minutes = (ms: number) => Math.round(ms / 60000);
const headerKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

function columns(headers: string[]) {
  const keys = headers.map(headerKey);
  function find(...names: string[]) {
    return names.map(headerKey).map(name => keys.indexOf(name)).find(index => index >= 0) ?? -1;
  }
  const date = find('Date Played', 'Play Date UTC', 'Play Date', 'Event Start Timestamp',
    'Event Timestamp', 'Start Time', 'Last Played Date', 'Date', 'Timestamp');
  if (date < 0) throw new Error('找不到播放日期列，请选择播放历史文件。');
  return {
    date,
    duration: find('Play Duration Milliseconds', 'Play Duration in Milliseconds',
      'Play Duration MS', 'Duration In Millis', 'Duration MS', 'Milliseconds Played', 'MS Played', 'Play Duration'),
    mediaDuration: find('Media Duration In Milliseconds', 'Track Duration Milliseconds', 'Duration'),
    seconds: find('Play Duration Seconds', 'Seconds Played', 'Duration Seconds'),
    minutes: find('Play Duration Minutes', 'Minutes Played', 'Minutes'),
    hours: find('Hours', 'Hours Played'),
    hour: find('Hour', 'Hour Of Day', 'Play Hour'),
    title: find('Song Name', 'Track Name', 'Song Title', 'Title', 'Content Name'),
    description: find('Track Description', 'Track'),
    artist: find('Artist Name', 'Artist', 'Album Artist'),
    album: find('Album Name', 'Container Name', 'Album', 'Collection Name'),
    genre: find('Genre', 'Genre Name', 'Primary Genre'),
    composer: find('Composer', 'Composer Name'),
    releaseDate: find('Release Date', 'Release Year', 'Year'),
    reason: find('End Reason Type', 'End Reason', 'Reason End', 'Skipped'),
    skips: find('Skip Count', 'Skips'),
    plays: find('Play Count', 'Plays', 'Number Of Plays', 'Count'),
  };
}

function playDate(value: string) {
  const iso = /^(\d{4})[-/]?(\d{2})[-/]?(\d{2})/.exec(value);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(value);
  if (!iso && !us) return;
  const [year, month, day] = iso ? iso.slice(1).map(Number) : [Number(us![3]), Number(us![1]), Number(us![2])];
  const stamp = new Date(Date.UTC(year, month - 1, day));
  if (stamp.getUTCMonth() !== month - 1 || stamp.getUTCDate() !== day) return;
  return stamp.toISOString().slice(0, 10);
}

function parseYear(value: string): number {
  const match = /\b(19\d{2}|20\d{2})\b/.exec(value);
  return match ? Number(match[1]) : 0;
}

function addPlay(periods: Map<string, Period>, key: string, track: Track) {
  const period = periods.get(key) ?? { ms: 0, plays: 0, tracks: new Map<string, Track>() };
  period.ms += track.ms;
  period.plays += track.plays;
  const id = `${track.artist}\0${track.name}`;
  const previous = period.tracks.get(id);
  if (previous) {
    previous.ms += track.ms;
    previous.plays += track.plays;
    if (!previous.album && track.album) previous.album = track.album;
    if (!previous.genre && track.genre) previous.genre = track.genre;
    if (!previous.composer && track.composer) previous.composer = track.composer;
    if (!previous.releaseYear && track.releaseYear) previous.releaseYear = track.releaseYear;
    if (track.durationSampleMs > 0) {
      previous.durationSampleMs += track.durationSampleMs;
      previous.durationSamples += track.durationSamples;
    }
  } else {
    period.tracks.set(id, { ...track });
  }
  periods.set(key, period);
}

function favorite(period: Period) {
  return [...period.tracks.values()].reduce((best, track) =>
    track.plays > best.plays || (track.plays === best.plays && track.ms > best.ms) ? track : best);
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

function history(sourceFileName: string) {
  let header: ReturnType<typeof columns> | undefined;
  const days = new Map<string, Period>();
  const months = new Map<string, Period>();
  const allTracks = new Map<string, Track>();
  const yearCounts = new Map<number, number>();
  const hourlyDistribution = Array<number>(24).fill(0);
  let totalMs = 0;
  let totalPlays = 0;
  let skipCount = 0;
  let rowCount = 0;

  function record(row: string[]) {
    if (!row.some(Boolean)) return;
    if (!header) {
      header = columns(row);
      return;
    }
    const field = (index: number) => row[index] ?? '';
    function numeric(index: number) {
      if (index < 0) return 0;
      const value = Number(field(index).replaceAll(',', ''));
      return Number.isFinite(value) && value > 0 ? value : 0;
    }
    const timestamp = field(header.date);
    const date = playDate(timestamp);
    if (!date) return;
    const plays = Math.floor(numeric(header.plays)) || 1;
    const hasDuration = header.duration >= 0 || header.seconds >= 0 || header.minutes >= 0;
    const ms = hasDuration
      ? numeric(header.duration) || numeric(header.seconds) * 1000 || numeric(header.minutes) * 60000
      : numeric(header.hours) * 3600000;
    const mediaMs = numeric(header.mediaDuration) || (plays === 1 && ms > 10000 ? ms : 0);
    const clock = /[T\s](\d{1,2}):\d{2}/.exec(timestamp);
    const hourField = field(header.hour) || (hasDuration && field(header.hours));
    const hour = hourField ? parseInt(hourField, 10) : clock ? Number(clock[1]) : -1;
    if (hour >= 0 && hour < 24) hourlyDistribution[hour] += plays;
    const description = field(header.description).split(/\s+[-–—]\s+/);
    const artist = field(header.artist) || (description.length > 1 ? description.shift()! : '');
    const name = field(header.title) || description.join(' - ') || '未命名曲目';
    const album = field(header.album);
    const genre = field(header.genre);
    const composer = field(header.composer);
    const releaseYear = parseYear(field(header.releaseDate));
    const track: Track = {
      name,
      artist,
      album,
      genre,
      composer,
      releaseYear,
      ms,
      plays,
      durationSampleMs: mediaMs,
      durationSamples: mediaMs > 0 ? 1 : 0,
    };
    addPlay(days, date, track);
    addPlay(months, date.slice(0, 7), track);
    const trackId = `${artist}\0${name}`;
    const existingTrack = allTracks.get(trackId);
    if (existingTrack) {
      existingTrack.ms += ms;
      existingTrack.plays += plays;
      if (!existingTrack.album && album) existingTrack.album = album;
      if (!existingTrack.genre && genre) existingTrack.genre = genre;
      if (!existingTrack.composer && composer) existingTrack.composer = composer;
      if (!existingTrack.releaseYear && releaseYear) existingTrack.releaseYear = releaseYear;
      if (mediaMs > 0) {
        existingTrack.durationSampleMs += mediaMs;
        existingTrack.durationSamples += 1;
      }
    } else {
      allTracks.set(trackId, { ...track });
    }
    const calendarYear = Number(date.slice(0, 4));
    yearCounts.set(calendarYear, (yearCounts.get(calendarYear) ?? 0) + plays);
    const skipped = /skip|next|prev|forward|^true$|^yes$|^1$/i.test(field(header.reason));
    skipCount += header.skips >= 0 ? Math.min(plays, numeric(header.skips)) : skipped ? plays : 0;
    totalMs += ms;
    totalPlays += plays;
    rowCount++;
  }

  function buildTierB(): TierBEnrichment {
    if (!rowCount) throw new Error('文件中没有可识别的播放记录。');
    let previous = 0;
    let streak = 0;
    let longestStreakDays = 0;
    const dates = [...days.keys()].sort();
    let busiest = dates[0];
    for (const date of dates) {
      const day = Date.parse(date) / 86400000;
      streak = day === previous + 1 ? streak + 1 : 1;
      longestStreakDays = Math.max(streak, longestStreakDays);
      previous = day;
      const current = days.get(date)!;
      const best = days.get(busiest)!;
      if (current.ms > best.ms || (current.ms === best.ms && current.plays > best.plays)) busiest = date;
    }
    const day = days.get(busiest)!;
    return {
      totalMinutes: minutes(totalMs), totalPlays, skipRate: skipCount / totalPlays,
      longestStreakDays, hourlyDistribution, rowCount, sourceFileName,
      busiestDay: { date: busiest, minutes: minutes(day.ms), plays: day.plays, topTrack: favorite(day).name },
      monthlyTop: [...months.keys()].sort().map(month => {
        const period = months.get(month)!;
        const top = favorite(period);
        return { month, minutes: minutes(period.ms), topTrack: top.name, topArtist: top.artist };
      }),
    };
  }

  function buildDataset(tierB: TierBEnrichment): ReplayDataset {
    const primaryYear = [...yearCounts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? new Date().getFullYear();
    const ranked = [...allTracks.values()]
      .sort((a, b) => b.plays - a.plays || b.ms - a.ms || a.name.localeCompare(b.name))
      .slice(0, 100);

    const albumStats = new Map<string, { name: string; artist: string; plays: number; ms: number; year: number; genres: Set<string>; artwork: ResolvedArtwork }>();
    const artistStats = new Map<string, { name: string; plays: number; ms: number; genres: Set<string>; artwork: ResolvedArtwork }>();

    const songs: RankedSong[] = ranked.map((track, index) => {
      const artistName = track.artist || 'Unknown Artist';
      const albumName = track.album || track.name;
      const albumKey = `${artistName.toLowerCase()}\0${albumName.toLowerCase()}`;
      const artwork = buildArtwork(albumName, artistName);
      const avgDuration = track.durationSamples > 0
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
      extended: monthly.length >= 2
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

  function result(): TierBEnrichment {
    return buildTierB();
  }

  function fullResult(): PlayHistoryImportResult {
    const tierB = buildTierB();
    return { tierB, dataset: buildDataset(tierB) };
  }

  return { record, result, fullResult };
}

function csvReader(fileName: string) {
  const stats = history(fileName);
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closing = false;
  let delimiter = '';
  function write(chunk: string) {
    for (const char of chunk) {
      if (quoted) {
        if (char === '"') {
          if (closing) field += char;
          closing = !closing;
          continue;
        }
        if (!closing) {
          field += char;
          continue;
        }
        quoted = closing = false;
      }
      if (char === '"') {
        quoted = true;
        continue;
      }
      if (!delimiter && ',;\t'.includes(char)) delimiter = char;
      const newline = char === '\r' || char === '\n';
      if (char === delimiter || newline) {
        row.push(field.trim());
        field = '';
        if (newline) {
          stats.record(row);
          row = [];
        }
      } else field += char;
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
  const reader = csvReader(fileName);
  reader.write(csvText);
  return reader.finish();
}

export function parsePlayHistoryCsvText(csvText: string, fileName: string): PlayHistoryImportResult {
  const reader = csvReader(fileName);
  reader.write(csvText);
  return reader.finishFull();
}

async function extractHistoryBlob(file: File): Promise<Blob> {
  if (!/\.zip$/i.test(file.name)) return file;
  const archive = await JSZip.loadAsync(await file.arrayBuffer());
  const files = archive.file(/\.csv$/i).filter(entry => !entry.name.startsWith('__MACOSX/'));
  const entry =
    files.find(candidate => /play history daily tracks/i.test(candidate.name)) ??
    files.find(candidate => /play activity/i.test(candidate.name)) ??
    files[0];
  if (!entry) throw new Error('压缩包中没有 CSV 文件。');
  return entry.async('blob');
}

async function readCsvIntoReader(file: File) {
  const csv = await extractHistoryBlob(file);
  const reader = csvReader(file.name);
  const stream = csv.stream().pipeThrough(new TextDecoderStream()).getReader();
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    reader.write(value);
  }
  return reader;
}

export async function readHistoryFile(file: File): Promise<TierBEnrichment> {
  return (await readCsvIntoReader(file)).finish();
}

export async function readHistoryImportFile(file: File): Promise<PlayHistoryImportResult> {
  return (await readCsvIntoReader(file)).finishFull();
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }: MessageEvent<File | { file: File; includeDataset?: boolean }>) => {
    try {
      if (data instanceof File) {
        self.postMessage(await readHistoryFile(data));
      } else if (data.includeDataset) {
        self.postMessage(await readHistoryImportFile(data.file));
      } else {
        self.postMessage(await readHistoryFile(data.file));
      }
    } catch (error) {
      self.postMessage({ error: error instanceof Error ? error.message : '播放记录读取失败。' });
    }
  };
}
