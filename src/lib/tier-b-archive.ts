import JSZip from 'jszip';
import type { HistoryRequest } from './tier-b';
import { createCsvReader, createRecentReader, type PlayHistoryImportResult } from './tier-b-csv';
import { ActivityDetails, CompletedTracks } from './tier-b-activity';
import { parseTrackLibrary, type TrackLibrary } from './tier-b-library';
import type { HistoryCoverage, TierBEnrichment } from './types';

type HistoryResult = TierBEnrichment | PlayHistoryImportResult;
type Entry = JSZip.JSZipObject;
type StreamEntry = Entry & {
  internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>;
};

const MAX_NESTED_BYTES = 512 * 1024 * 1024;
const MAX_LIBRARY_BYTES = 64 * 1024 * 1024;
const MAX_DEPTH = 2;
const SOURCE_ORDER = ['daily', 'activity', 'tracks', 'recent', 'other'];
const LIBRARY_NAME = 'apple music library tracks.json';
const MEDIA_ARCHIVE = /^(?:apple )?media services(?: information)?(?: part \d+ of \d+)?(?: \(\d+\))?\.zip$/;
const FAILURES = ['missing-csv', 'invalid-format', 'zip-extract', 'no-plays-in-year'];

function basename(entry: Entry) {
  return entry.name.split('/').at(-1)!.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function visible(entry: Entry) {
  return !entry.dir && !/(^|\/)(__MACOSX\/|\._)/i.test(entry.name);
}

function folderOf(entry: Entry) {
  return entry.name.slice(0, entry.name.lastIndexOf('/') + 1);
}

function sourceOf(entry: Entry) {
  const name = basename(entry);
  if (name.includes('play history daily tracks')) return 'daily';
  if (/^(apple music |music )?play activity(?: \(\d+\))?\.csv$/.test(name)) return 'activity';
  if (name.includes('track play history')) return 'tracks';
  if (name.includes('recently played tracks')) return 'recent';
  return 'other';
}

function historyCandidates(entries: Entry[]) {
  return entries
    .filter(entry => /\.csv$/i.test(entry.name) && !/(video play activity|click activity|re ?download)/.test(basename(entry)))
    .map(entry => ({ entry, source: sourceOf(entry) }))
    .sort((a, b) => SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source));
}

function mediaArchives(entries: Entry[], hasHistory: boolean) {
  const nested = entries.filter(entry => /\.zip$/i.test(entry.name) && !/\.json\.zip$/i.test(entry.name));
  const media = nested.filter(entry => MEDIA_ARCHIVE.test(basename(entry)));
  if (media.length || hasHistory) return media;
  return nested.length === 1 ? nested : [];
}

function streamEntry(entry: Entry, consume: (chunk: Uint8Array) => void) {
  return new Promise<void>((resolve, reject) => {
    const stream = (entry as StreamEntry).internalStream('uint8array');
    stream.on('data', chunk => {
      try {
        consume(chunk);
      } catch (error) {
        stream.pause();
        reject(error);
      }
    });
    stream.on('error', () => reject(new Error('zip-extract')));
    stream.on('end', resolve);
    stream.resume();
  });
}

async function loadZip(bytes: ArrayBuffer | Uint8Array) {
  return JSZip.loadAsync(bytes).catch(() => {
    throw new Error('zip-extract');
  });
}

async function nestedZip(entry: Entry, maxBytes = MAX_NESTED_BYTES) {
  const chunks: Uint8Array[] = [];
  let length = 0;
  await streamEntry(entry, chunk => {
    length += chunk.length;
    if (length > maxBytes) throw new Error('zip-extract');
    chunks.push(chunk);
  });
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return loadZip(bytes);
}

async function readLibrary(siblings: Entry[], year: number) {
  let tracks = siblings.find(entry => basename(entry) === LIBRARY_NAME);
  if (!tracks) {
    const zip = siblings.find(entry => basename(entry) === LIBRARY_NAME + '.zip');
    if (!zip) return;
    const library = await nestedZip(zip, MAX_LIBRARY_BYTES);
    tracks = Object.values(library.files).find(entry => visible(entry) && basename(entry) === LIBRARY_NAME);
  }
  if (!tracks) return;
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  await streamEntry(tracks, chunk => {
    bytes += chunk.length;
    if (bytes > MAX_LIBRARY_BYTES) throw new Error('zip-extract');
    text += decoder.decode(chunk, { stream: true });
  });
  return parseTrackLibrary(text + decoder.decode(), year);
}

async function readCsv(entry: Entry, reader: { write: (text: string) => void }) {
  const decoder = new TextDecoder();
  await streamEntry(entry, chunk => reader.write(decoder.decode(chunk, { stream: true })));
  reader.write(decoder.decode());
}

async function readRecent(entry: Entry, year: number) {
  const reader = createRecentReader(year);
  await readCsv(entry, reader);
  return reader.finish();
}

async function parseEntry(
  entry: Entry, request: HistoryRequest, library?: TrackLibrary, activity?: ActivityDetails, recent?: Entry,
): Promise<HistoryResult> {
  const reader = createCsvReader(request.file.name, request, activity);
  await readCsv(entry, reader);
  const snapshot = recent && await readRecent(recent, request.year).catch(() => undefined);
  return request.includeDataset ? reader.finishFull(library, snapshot) : reader.finish(snapshot);
}

async function readActivityCoverage(entry: Entry, request: HistoryRequest, activity?: ActivityDetails): Promise<HistoryCoverage | undefined> {
  const events = await parseEntry(entry, { ...request, includeDataset: false }, undefined, activity);
  if ('tierB' in events || events.recordKind !== 'activity') return;
  const { firstPlayDate, lastPlayDate, activeDays, longestStreakDays } = events;
  return { firstPlayDate, lastPlayDate, activeDays, longestStreakDays };
}

async function readTrackIndex(entry: Entry, request: HistoryRequest) {
  const index = new CompletedTracks();
  const tracks = await parseEntry(entry, { ...request, includeDataset: false }, undefined, new ActivityDetails(request.year, index));
  if (!('tierB' in tracks) && tracks.recordKind === 'tracks') return index;
}

async function readDaily(entry: Entry, entries: Entry[], request: HistoryRequest) {
  const folder = folderOf(entry);
  const siblings = entries.filter(other => folderOf(other) === folder);
  const library = request.includeDataset ? await readLibrary(siblings, request.year).catch(() => undefined) : undefined;
  const events = siblings.find(other => sourceOf(other) === 'activity');
  const recent = siblings.find(other => sourceOf(other) === 'recent' && /\.csv$/i.test(other.name));
  const tracks = siblings.find(other => sourceOf(other) === 'tracks' && /\.csv$/i.test(other.name));
  const index = events && tracks && request.includeDataset ? await readTrackIndex(tracks, request).catch(() => undefined) : undefined;
  const activity = events && request.includeDataset ? new ActivityDetails(request.year, index) : undefined;
  const coverage = events && await readActivityCoverage(events, request, activity).catch(() => undefined);
  const result = await parseEntry(entry, request, library, coverage ? activity : undefined, recent);
  const stats = 'tierB' in result ? result.tierB : result;
  if (coverage && stats.recordKind === 'plays') stats.activityCoverage = coverage;
  return result;
}

async function readArchive(archive: JSZip, request: HistoryRequest, depth: number): Promise<HistoryResult> {
  const entries = Object.values(archive.files).filter(visible);
  const candidates = historyCandidates(entries);
  const onlyFile = depth === 0 && entries.length === 1;
  let failure = 0;
  function remember(error: unknown, isHistory = false) {
    const known = error instanceof Error ? FAILURES.indexOf(error.message) : -1;
    failure = Math.max(failure, known < 0 && isHistory ? FAILURES.indexOf('invalid-format') : known);
  }

  if (depth < MAX_DEPTH) {
    const archives = mediaArchives(entries, candidates.some(candidate => candidate.source !== 'other'));
    for (const entry of archives) {
      try {
        return await readArchive(await nestedZip(entry), request, depth + 1);
      } catch (error) {
        remember(error);
      }
    }
  }

  for (const { entry, source } of candidates) {
    try {
      if (source === 'daily') return await readDaily(entry, entries, request);
      return await parseEntry(entry, request);
    } catch (error) {
      remember(error, onlyFile || source !== 'other');
    }
  }
  throw new Error(FAILURES[failure]);
}

export async function readHistoryArchive(request: HistoryRequest) {
  return readArchive(await loadZip(await request.file.arrayBuffer()), request, 0);
}
