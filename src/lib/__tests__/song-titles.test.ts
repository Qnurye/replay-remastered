import { afterEach, expect, it, vi } from 'vitest';
import { buildReplayReport, reportSongs } from '../analytics';
import { fetchMusicSummaries } from '../api/apple-music';
import { hydrateHistory } from '../api/history-catalog';
import { loadSongTitles, titleCatalog } from '../api/song-titles';
import { cachedTitle } from '../catalog-name';
import { genreReading } from '../genre-reading';
import { setLocale } from '../i18n';
import { topSongNote } from '../i18n/song-note';
import { clockSongUrl } from '../listening-insights';
import { mockPage } from '../poster/__tests__/mock-page';
import { topSongsPoster } from '../poster/pages/library';
import { historySources, parsePlayHistoryCsvText } from '../tier-b';
import type { CatalogTitle } from '../types';

const sunny = '1721464906';
const porcelain = '1721455873';
const session = { developerToken: 'dev', musicUserToken: 'personal', storefront: 'us' };

function song(id: string, name: string) {
  return {
    type: 'songs', id, attributes: {
      name, artistName: 'Jay Chou', albumName: 'Album', releaseDate: '2007-01-01',
      genreNames: ['Mandopop'], durationInMillis: 239000, url: 'https://music.apple.com/us/song/' + id,
    },
  };
}

function chart(songs: ReturnType<typeof song>[], year = 2026, month?: number) {
  return {
    id: String(year), type: 'music-summaries', attributes: { period: month ? 'month' : 'year', year, month },
    views: { 'top-songs': { data: songs } },
  };
}

function stubApple(handler: (url: URL) => Response | Promise<Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    if (input === '/token') return Response.json({ token: 'dev', expiresIn: 120 });
    return handler(new URL(String(input)));
  });
}

const load = (titles: CatalogTitle[], signal = new AbortController().signal) => loadSongTitles(titles, 'zh', '/token', signal);

afterEach(() => {
  setLocale('zh');
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it.each([
  ['us', 'zh', 'us', 'zh-Hans-CN'], ['us', 'zh-TW', 'us', 'zh-Hant-TW'],
  ['tr', 'zh', 'us', 'zh-Hans-CN'], ['gb', 'zh-TW', 'us', 'zh-Hant-TW'],
  ['tw', 'zh', 'cn', 'zh-Hans-CN'], ['cn', 'zh-TW', 'tw', 'zh-Hant-TW'],
  ['sg', 'zh', 'sg', 'zh-Hans-CN'], ['hk', 'zh', 'us', 'zh-Hans-CN'],
  ['cn', 'en', 'cn', 'en-GB'], ['us', 'en', 'us', 'en-US'], ['ca', 'en', 'ca', 'en-CA'],
  ['us', 'ja', 'jp', 'ja'], ['us', 'ko', 'us', 'ko'], ['kr', 'ko', 'kr', 'ko'],
  ['us', 'es', 'us', 'es-MX'], ['es', 'es', 'es', 'es-ES'], ['ar', 'es', 'ar', 'es-MX'],
  ['ca', 'fr', 'ca', 'fr-CA'], ['gb', 'fr', 'fr', 'fr-FR'], ['ch', 'fr', 'ch', 'fr-FR'],
] as const)('uses a supported catalog for %s in %s', (region, locale, storefront, language) => {
  expect(titleCatalog(region, locale)).toEqual({ storefront, language });
});

it('uses the original catalog name without a second lookup for the default storefront language', async () => {
  const fetch = stubApple(() => Response.json({ data: [] }));
  const controller = new AbortController();
  for (const [storefront, locale] of [['tr', 'en'], ['ar', 'es'], ['cm', 'fr'], ['cn', 'zh'], ['tw', 'zh-TW']] as const) {
    expect(await loadSongTitles([{ id: sunny, storefront }], locale, '/token', controller.signal)).toBe(false);
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('uses the existing catalog response for the chart, monthly highlights and posters without changing the recording', async () => {
  const a = song(sunny, 'Sunny Day');
  const b = song(porcelain, 'Blue and White Porcelain (2005)');
  const fetch = stubApple(({ searchParams }) => {
    const year = searchParams.get('filter[year]');
    if (year === 'latest') return Response.json({ data: [chart([a, b]), chart([b], 2026, 2)] });
    if (year === '2025') return Response.json({ data: [chart([song('123', a.attributes.name)], 2025)] });
    if (searchParams.has('relate')) return Response.json({ data: [
      { type: 'songs', id: porcelain, attributes: { name: '青花瓷' } },
      { type: 'songs', id: sunny, attributes: { name: '晴天', previews: [{ url: 'preview' }] } },
    ] });
    return Response.json({ data: [] });
  });
  const raw = await fetchMusicSummaries(session);
  const before = structuredClone(raw);
  const original = buildReplayReport(raw);
  const { dataset } = reportSongs(raw, 'zh');
  const report = buildReplayReport(dataset);
  expect(report.topSong).toMatchObject({ name: '晴天', artistName: 'Jay Chou', previewUrl: 'preview', appleMusicUrl: a.attributes.url });
  expect(report.portrait.pulse.monthly[0].topSong?.name).toBe('青花瓷');
  expect(report.portrait.pulse.previousYear?.returningSongRanks).toEqual([1]);
  expect(report.portrait.age.effectiveYears).toEqual(original.portrait.age.effectiveYears);
  expect(report.portrait.age.effectiveYears[2].year).toBe(2005);
  const page = mockPage(report, 'zh');
  topSongsPoster(page, { songs: report.topSongs, active: report.topSong, seconds: () => '3:59' });
  expect(page.row.mock.calls.map(([row]) => [row.leading, row.title])).toEqual([['01', '晴天'], ['02', '青花瓷']]);
  expect(await load(raw.songs.map(track => track.catalogTitle!))).toBe(false);
  expect(fetch.mock.calls.filter(([url]) => String(url).includes('/catalog/')).map(([url]) => String(url)))
    .toEqual([`https://api.music.apple.com/v1/catalog/us/songs?ids=${sunny},${porcelain}&relate=library&l=zh-Hans-CN`]);
  expect(reportSongs(raw, 'en').dataset.songs.map(track => track.name)).toEqual([a.attributes.name, b.attributes.name]);
  expect(raw).toEqual(before);
});

it('keeps the original live version evidence and separates otherwise identical localized titles', async () => {
  const tracks = Array.from({ length: 6 }, (_, i) => song(String(i + 1), `Track ${i + 1} (Live)`));
  for (const track of tracks) track.attributes.genreNames = ['R&B/Soul'];
  stubApple(({ searchParams }) => {
    if (searchParams.get('filter[year]') === 'latest') return Response.json({ data: [chart(tracks)] });
    if (searchParams.has('relate')) return Response.json({ data: tracks.map(({ id }) => song(id, '同名')) });
    return Response.json({ data: [] });
  });
  const raw = await fetchMusicSummaries(session);
  const original = buildReplayReport(raw);
  const report = buildReplayReport(reportSongs(raw, 'zh').dataset);
  expect(report.topSongs.map(track => track.id)).toEqual(tracks.map(track => track.id));
  expect(report.topSong.name).toBe('同名');
  const ranks = report.topSongs.map(track => track.rank);
  expect(genreReading('rnb', report.topSongs, ranks, null, report.year, 'zh')?.trait).toBe('liveFan');
  expect(topSongNote(report, report.topSong, 'zh')).toBe(topSongNote(original, original.topSong, 'zh'));
});

it('retains library and preview data when Apple rejects the language on a library lookup', async () => {
  setLocale('zh-TW');
  const track = song(sunny, 'Sunny Day');
  const lookups: (string | null)[] = [];
  stubApple(({ searchParams }) => {
    if (searchParams.get('filter[year]') === 'latest') return Response.json({ data: [chart([track])] });
    if (searchParams.has('relate')) {
      lookups.push(searchParams.get('l'));
      if (searchParams.has('l')) return new Response(null, { status: 400 });
      return Response.json({ data: [{
        ...track, attributes: { ...track.attributes, previews: [{ url: 'preview' }] },
        relationships: { library: { data: [{ type: 'library-songs', id: 'i.1' }] } },
      }] });
    }
    if (searchParams.get('l') === 'zh-Hant-TW') return Response.json({ data: [song(sunny, '晴天')] });
    return Response.json({ data: [] });
  });
  const raw = await fetchMusicSummaries(session);
  expect(lookups).toEqual(['zh-Hant-TW', null]);
  expect(raw.extended?.songSignals[sunny].inLibrary).toBe(true);
  const source = raw.songs[0].catalogTitle!;
  expect(cachedTitle(source, 'zh-TW')).toBeUndefined();
  await loadSongTitles([source], 'zh-TW', '/token', new AbortController().signal);
  expect(reportSongs(raw, 'zh-TW').dataset.songs[0]).toMatchObject({ name: '晴天', previewUrl: 'preview' });
});

it('only requests names for verified public catalog IDs when merging online and offline records', async () => {
  const csv = [
    'Date Played,Track Identifier,Track Description,Play Count,Country',
    '20260101,' + sunny + ',Jay Chou - Sunny Day,30,United Kingdom',
    '20260203,1234,Local Artist - Keep Original,5,United Kingdom',
  ].join('\n');
  const imported = parsePlayHistoryCsvText(csv, 'private.csv');
  const fetch = stubApple(({ searchParams }) => {
    if (searchParams.has('l')) return Response.json({ data: [
      song('1234', 'Unrequested'), song(sunny, '晴天'),
    ] });
    if (searchParams.get('filter[year]') === 'latest') return Response.json({ data: [chart([song(sunny, 'Sunny Day')])] });
    return Response.json({ data: [] });
  });
  const live = await fetchMusicSummaries({ ...session, storefront: 'gb' });
  const { dataset } = historySources(imported, live);
  fetch.mockClear();
  expect(reportSongs(imported.dataset, 'zh').load('/token')).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  await load(dataset.songs.flatMap(track => track.catalogTitle ?? []));
  const translated = reportSongs(dataset, 'zh').dataset;
  expect(translated.songs.map(track => [track.name, track.history?.plays])).toEqual([['晴天', 30], ['Keep Original', 5]]);
  expect(fetch).toHaveBeenCalledTimes(2);
  const [input, options] = fetch.mock.calls[1];
  const url = new URL(String(input));
  expect(url.origin + url.pathname).toBe('https://api.music.apple.com/v1/catalog/us/songs');
  expect(Object.fromEntries(url.searchParams)).toEqual({ ids: sunny, l: 'zh-Hans-CN', 'fields[songs]': 'name' });
  expect(options?.headers).toEqual({ Authorization: 'Bearer dev' });
  expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store' });
});

it('localizes the exact song Apple matched for an import while retaining its original identifier', async () => {
  const imported = parsePlayHistoryCsvText('Date Played,Track Identifier,Track Description,Play Count,Country\n20260101,101,Artist - Title,10,United States', 'plays.csv');
  const fetch = stubApple(({ searchParams }) => {
    if (searchParams.has('filter[equivalents]')) return Response.json({
      data: [song(sunny, 'Sunny Day')], meta: { filters: { equivalents: { '101': [{ id: sunny, type: 'songs' }] } } },
    });
    if (searchParams.has('l')) return Response.json({ data: [song(sunny, '晴天')] });
    return Response.json({ data: [] });
  });
  const raw = await hydrateHistory(imported.dataset, '/token', new AbortController().signal);
  expect(await load([raw.songs[0].catalogTitle!])).toBe(true);
  expect(new URL(String(fetch.mock.calls.at(-1)![0])).searchParams.get('ids')).toBe(sunny);
  expect(reportSongs(raw, 'zh').dataset.songs[0]).toMatchObject({ name: '晴天', id: '101', rank: 1, history: { plays: 10 } });
  expect(raw.songs[0].name).toBe('Sunny Day');
});

it('keeps the same clock activity and link when the recording has a different localized name', async () => {
  const csv = [
    'Event Type,Event Start Timestamp,Track Identifier,Song Name,Artist Name,Album Name,Play Duration Milliseconds,UTC Offset In Seconds,Country',
    `PLAY_END,2026-02-04T11:35:00Z,${sunny},Sunny Day,Jay Chou,Album,180000,0,United States`,
  ].join('\n');
  const imported = parsePlayHistoryCsvText(csv, 'activity.csv');
  stubApple(({ searchParams }) => Response.json({ data: [song(sunny, searchParams.has('l') ? '晴天' : 'Sunny Day')] }));
  const raw = await hydrateHistory(imported.dataset, '/token', new AbortController().signal);
  await load([raw.songs[0].catalogTitle!]);
  const { dataset } = reportSongs(raw, 'zh');
  const track = dataset.insights!.clockSongs![0];
  expect(track).toMatchObject({ id: sunny, name: '晴天' });
  expect(track.hourlyMs[11]).toBe(180000);
  expect(clockSongUrl(track, dataset.songs)).toBe('https://music.apple.com/us/song/' + sunny);
  expect(raw.insights?.clockSongs?.[0].name).toBe('Sunny Day');
});

it('ignores missing, blank, malformed and unrelated names and never guesses from another resource type', async () => {
  const sources = ['1', '2', '3', '4', '5', '6', '1', '7&term=Private'].map(id => ({ id, storefront: 'gb' }));
  const fetch = stubApple(() => Response.json({ data: [
    song('1', '晴天'), song('2', ' '), { ...song('3', 'Wrong'), type: 'albums' },
    { id: '4', type: 'songs', attributes: { name: 123 } }, null, song('7', 'Unrelated'),
  ] }));
  expect(await load(sources)).toBe(true);
  expect(new URL(String(fetch.mock.calls[1][0])).searchParams.get('ids')).toBe('1,2,3,4,5,6');
  expect(sources.map(source => cachedTitle(source, 'zh'))).toEqual(['晴天', undefined, undefined, undefined, undefined, undefined, '晴天', undefined]);
  expect(await load([sources[0]])).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each([401, 403, 429])('stops scheduling title requests on Apple HTTP %s', async status => {
  const sources = Array.from({ length: 1600 }, (_, i) => ({ id: String(i + 1), storefront: 'us' }));
  const fetch = stubApple(() => new Response(null, { status }));
  expect(await load(sources)).toBe(false);
  const batches = fetch.mock.calls.slice(1).map(([url]) => new URL(String(url)).searchParams.get('ids')!.split(','));
  expect(batches.map(batch => batch.length)).toEqual([300, 300, 300, 300]);
  expect(batches.flat()).toEqual(sources.map(source => source.id).sort().slice(0, 1200));
});

it('discards a title response after cancellation or timeout', async () => {
  vi.useFakeTimers();
  const source = { id: sunny, storefront: 'us' };
  let release!: (value: Response) => void;
  stubApple(() => new Promise(resolve => { release = resolve; }));
  for (const cancel of [true, false]) {
    const controller = new AbortController();
    const pending = load([source], controller.signal);
    await vi.advanceTimersByTimeAsync(1);
    if (cancel) controller.abort();
    else await vi.advanceTimersByTimeAsync(6000);
    expect(await pending).toBe(false);
    release(Response.json({ data: [song(sunny, '晴天')] }));
    await vi.advanceTimersByTimeAsync(0);
    expect(cachedTitle(source, 'zh')).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  }
});
