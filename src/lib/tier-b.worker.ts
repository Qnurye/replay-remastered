import JSZip from 'jszip';
import type { TierBEnrichment } from './types';

interface Track {
  name: string;
  artist: string;
  ms: number;
  plays: number;
}

interface Period {
  plays: number;
  ms: number;
  tracks: Map<string, Track>;
}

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
    seconds: find('Play Duration Seconds', 'Seconds Played', 'Duration Seconds'),
    minutes: find('Play Duration Minutes', 'Minutes Played', 'Minutes'),
    hours: find('Hours', 'Hours Played'),
    hour: find('Hour', 'Hour Of Day', 'Play Hour'),
    title: find('Song Name', 'Track Name', 'Song Title', 'Title', 'Content Name'),
    description: find('Track Description', 'Track'),
    artist: find('Artist Name', 'Artist', 'Album Artist'),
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

function addPlay(periods: Map<string, Period>, key: string, track: Track) {
  const period = periods.get(key) ?? { ms: 0, plays: 0, tracks: new Map<string, Track>() };
  period.ms += track.ms;
  period.plays += track.plays;
  const id = `${track.artist}\0${track.name}`;
  const previous = period.tracks.get(id);
  if (previous) {
    previous.ms += track.ms;
    previous.plays += track.plays;
  } else {
    period.tracks.set(id, { ...track });
  }
  periods.set(key, period);
}

function favorite(period: Period) {
  return [...period.tracks.values()].reduce((best, track) =>
    track.plays > best.plays || (track.plays === best.plays && track.ms > best.ms) ? track : best);
}

function history(sourceFileName: string) {
  let header: ReturnType<typeof columns> | undefined;
  const days = new Map<string, Period>();
  const months = new Map<string, Period>();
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
    const clock = /[T\s](\d{1,2}):\d{2}/.exec(timestamp);
    const hourField = field(header.hour) || (hasDuration && field(header.hours));
    const hour = hourField ? parseInt(hourField, 10) : clock ? Number(clock[1]) : -1;
    if (hour >= 0 && hour < 24) hourlyDistribution[hour] += plays;
    const description = field(header.description).split(/\s+[-–—]\s+/);
    const artist = field(header.artist) || (description.length > 1 ? description.shift()! : '');
    const name = field(header.title) || description.join(' - ') || '未命名曲目';
    const track = { name, artist, ms, plays };
    addPlay(days, date, track);
    addPlay(months, date.slice(0, 7), track);
    const skipped = /skip|next|prev|forward|^true$|^yes$|^1$/i.test(field(header.reason));
    skipCount += header.skips >= 0 ? Math.min(plays, numeric(header.skips)) : skipped ? plays : 0;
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
  return { record, result };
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
  return { write, finish };
}

export function parseTierBCsvText(csvText: string, fileName: string): TierBEnrichment {
  const reader = csvReader(fileName);
  reader.write(csvText);
  return reader.finish();
}

export async function readHistoryFile(file: File): Promise<TierBEnrichment> {
  let csv: Blob = file;
  if (/\.zip$/i.test(file.name)) {
    const archive = await JSZip.loadAsync(await file.arrayBuffer());
    const files = archive.file(/\.csv$/i).filter(entry => !entry.name.startsWith('__MACOSX/'));
    const entry = files.find(file => /play history daily tracks/i.test(file.name)) ?? files[0];
    if (!entry) throw new Error('压缩包中没有 CSV 文件。');
    csv = await entry.async('blob');
  }
  const reader = csvReader(file.name);
  const stream = csv.stream().pipeThrough(new TextDecoderStream()).getReader();
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    reader.write(value);
  }
  return reader.finish();
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }: MessageEvent<File>) => {
    try {
      self.postMessage(await readHistoryFile(data));
    } catch (error) {
      self.postMessage({ error: error instanceof Error ? error.message : '播放记录读取失败。' });
    }
  };
}
