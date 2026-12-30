import { afterEach, expect, it, vi } from 'vitest';
import { buildReplayReport, reportNames } from '../analytics';
import { fetchMusicSummaries } from '../api/apple-music';
import { hydrateHistory } from '../api/history-catalog';
import { loadCatalogNames, localizedCatalog } from '../api/catalog-names';
import { cachedNames, rememberNames } from '../catalog-name';
import { genreReading } from '../genre-reading';
import { setLocale } from '../i18n';
import { topSongNote } from '../i18n/song-note';
import { clockSongUrl } from '../listening-insights';
import { monthlyViews } from '../monthly-chart';
import { mockPage } from '../poster/__tests__/mock-page';
import { sameCover } from '../poster/albums';
import { topSongsPoster } from '../poster/pages/library';
import { summaryStats } from '../poster/summary-stats';
import { historySources, parsePlayHistoryCsvText } from '../tier-b';
import type { CatalogRef, ReplayDataset } from '../types';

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

const load = (sources: CatalogRef[], signal = new AbortController().signal) => loadCatalogNames(sources, 'zh', '/token', signal);

function references({ songs, albums, artists, extended }: ReplayDataset) {
  const monthly = extended?.monthly.flatMap(entry => [entry.topArtist, entry.topAlbum]) ?? [];
  return [...songs, ...albums, ...artists, ...monthly].flatMap(item => item?.catalogRef ?? []);
}

function artist(id: string, name: string) {
  return { type: 'artists', id, attributes: { name, genreNames: ['Mandopop'], url: 'https://music.apple.com/us/artist/' + id } };
}

function album(id: string, name: string, artistName: string) {
  return { type: 'albums', id, attributes: { name, artistName, genreNames: ['Mandopop'], url: 'https://music.apple.com/us/album/' + id } };
}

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
  expect(localizedCatalog(region, locale)).toEqual({ storefront, language });
});

it('uses the original catalog name without a second lookup for the default storefront language', async () => {
  const fetch = stubApple(() => Response.json({ data: [] }));
  const controller = new AbortController();
  for (const [storefront, locale] of [['tr', 'en'], ['ar', 'es'], ['cm', 'fr'], ['cn', 'zh'], ['tw', 'zh-TW']] as const) {
    expect(await loadCatalogNames([{ type: 'songs', id: sunny, storefront }], locale, '/token', controller.signal)).toBe(false);
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('hydrates more than 25 missing artists before fetching their localized names', async () => {
  const annual = chart([song(sunny, 'Sunny Day')]);
  const artists = Array.from({ length: 26 }, (_, i) => ({ type: 'artists', id: String(i + 1) }));
  Object.assign(annual.views, { 'top-artists': { data: artists } });
  const batches: number[] = [];
  stubApple(({ pathname, searchParams }) => {
    if (searchParams.get('filter[year]') === 'latest') return Response.json({ data: [annual] });
    if (!pathname.endsWith('/artists')) return Response.json({ data: [] });
    const ids = searchParams.get('ids')!.split(',');
    batches.push(ids.length);
    const label = searchParams.has('l') ? '艺人' : 'Artist ';
    return Response.json({ data: ids.map(id => artist(id, label + id)) });
  });
  const raw = await fetchMusicSummaries(session);
  expect(raw.artists[25].name).toBe('Artist 26');
  await load(references(raw));
  expect(batches).toEqual([25, 1, 25, 1]);
  expect(reportNames(raw, 'zh').dataset.artists[25]).toMatchObject({ rank: 26, name: '艺人26' });
});

it('keeps local genre labels when the storefront already uses the interface language', async () => {
  const track = song(sunny, '晴天');
  track.attributes.genreNames = ['華語流行樂', '音樂'];
  stubApple(({ searchParams }) => Response.json({ data: searchParams.get('filter[year]') === 'latest' ? [chart([track])] : [] }));
  const raw = await fetchMusicSummaries({ ...session, storefront: 'tw' });
  const report = buildReplayReport(reportNames(raw, 'zh-TW').dataset, undefined, 'zh-TW');
  expect(report.portrait.territories.groups).toEqual([{ name: '華語流行樂', ranks: [1] }]);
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
  const { dataset } = reportNames(raw, 'zh');
  const report = buildReplayReport(dataset);
  expect(report.topSong).toMatchObject({ name: '晴天', artistName: 'Jay Chou', previewUrl: 'preview', appleMusicUrl: a.attributes.url });
  expect(report.portrait.pulse.monthly[0].topSong?.name).toBe('青花瓷');
  expect(report.portrait.pulse.previousYear?.returningSongRanks).toEqual([1]);
  expect(report.portrait.age.effectiveYears).toEqual(original.portrait.age.effectiveYears);
  expect(report.portrait.age.effectiveYears[2].year).toBe(2005);
  const page = mockPage(report, 'zh');
  topSongsPoster(page, { songs: report.topSongs, active: report.topSong, seconds: () => '3:59' });
  expect(page.row.mock.calls.map(([row]) => [row.leading, row.title])).toEqual([['01', '晴天'], ['02', '青花瓷']]);
  expect(await load(raw.songs.map(track => track.catalogRef!))).toBe(false);
  expect(fetch.mock.calls.filter(([url]) => String(url).includes('/catalog/')).map(([url]) => String(url)))
    .toEqual([`https://api.music.apple.com/v1/catalog/us/songs?ids=${sunny},${porcelain}&relate=library&l=zh-Hans-CN`]);
  expect(reportNames(raw, 'en').dataset.songs.map(track => track.name)).toEqual([a.attributes.name, b.attributes.name]);
  expect(raw).toEqual(before);
});

it('localizes the three charts, monthly winners, composer, genre and poster without changing listening evidence', async () => {
  const sunnyDay = song(sunny, 'Sunny Day');
  const songData = { ...sunnyDay, attributes: {
    ...sunnyDay.attributes, albumName: 'Yeh, Hwei-Mei', composerName: 'Jay Chou',
  } };
  const annual = chart([songData, song(porcelain, 'Blue and White Porcelain')]);
  const previous = chart([song('1', 'Sunny Day')], 2025);
  const monthly = chart([songData], 2026, 6);
  for (const period of [annual, previous, monthly]) Object.assign(period.views, {
    'top-artists': { data: [artist('300117743', 'Jay Chou')] },
    'top-albums': { data: [album('1721464893', 'Yeh, Hwei-Mei', 'Jay Chou')] },
  });
  const solo = { name: '晴天', artistName: '周杰伦', albumName: '叶惠美', composerName: '周杰伦', genreNames: ['音乐', '国语流行'] };
  const fetch = stubApple(({ pathname, searchParams }) => {
    const year = searchParams.get('filter[year]');
    if (year === 'latest') return Response.json({ data: [annual, monthly] });
    if (year === '2025') return Response.json({ data: [previous] });
    if (searchParams.has('relate')) return Response.json({ data: [
      { type: 'songs', id: sunny, attributes: solo },
      { type: 'songs', id: porcelain, attributes: { name: '青花瓷', artistName: '周杰伦' } },
    ] });
    if (pathname.endsWith('/artists')) return Response.json({ data: [artist('300117743', '周杰伦')] });
    if (pathname.endsWith('/albums')) return Response.json({ data: [album('1721464893', '叶惠美', '周杰伦')] });
    return Response.json({ data: [] });
  });
  const raw = await fetchMusicSummaries(session);
  const baseline = buildReplayReport(raw);
  fetch.mockClear();
  await load(references(raw));
  expect(fetch.mock.calls.slice(1).map(([url]) => new URL(String(url)).searchParams.get('ids')).sort())
    .toEqual(['1721464893', '300117743']);
  const report = buildReplayReport(reportNames(raw, 'zh').dataset);
  expect(report.topSong).toMatchObject({ name: '晴天', artistName: '周杰伦', albumName: '叶惠美', composerName: '周杰伦' });
  expect(report.artistsAndAlbums.artists[0]).toMatchObject({ id: '300117743', name: '周杰伦', appleMusicUrl: raw.artists[0].appleMusicUrl });
  expect(report.artistsAndAlbums.albums[0]).toMatchObject({ id: '1721464893', name: '叶惠美', artistName: '周杰伦', appleMusicUrl: raw.albums[0].appleMusicUrl });
  expect(report.portrait.pulse.monthly[0]).toMatchObject({
    topSong: { name: '晴天', artistName: '周杰伦', albumName: '叶惠美' },
    topArtist: { name: '周杰伦' }, topAlbum: { name: '叶惠美', artistName: '周杰伦' },
  });
  expect(report.portrait.pulse.previousYear).toMatchObject({ returningArtists: ['周杰伦'], returningSongRanks: [1] });
  expect(report.portrait.lead).toMatchObject({ tripleFirst: true, nextArtistRank: 2 });
  expect(report.portrait.overlap).toEqual(baseline.portrait.overlap);
  expect(report.portrait.overlap.hits).toEqual([1]);
  expect(report.portrait.credits[0]).toMatchObject({ name: '周杰伦', artists: [{ name: '周杰伦' }], albums: [{ albumName: '叶惠美' }] });
  expect(report.portrait.territories.groups).toEqual([{ name: '国语流行', ranks: [1, 2] }]);
  const page = mockPage(report, 'zh');
  topSongsPoster(page, { songs: report.topSongs, active: report.topSong, seconds: () => '3:59' });
  expect(page.row.mock.calls[0][0]).toMatchObject({ title: '晴天', detail: '周杰伦' });
  expect(reportNames(raw, 'en').dataset).toBe(raw);
});

it('keeps distinct artists, albums and composers separate when their display names collide', async () => {
  const songs = ['A', 'B'].map((key, index) => {
    const track = song(String(index + 1), key);
    return { ...track, attributes: { ...track.attributes, artistName: key, albumName: key, composerName: key } };
  });
  const annual = chart(songs);
  Object.assign(annual.views, {
    'top-artists': { data: [artist('1', 'A'), artist('2', 'B')] },
    'top-albums': { data: [album('1', 'A', 'A'), album('2', 'B', 'B')] },
  });
  stubApple(({ searchParams }) => Response.json({ data: searchParams.get('filter[year]') === 'latest' ? [annual] : [] }));
  const raw = await fetchMusicSummaries(session);
  for (const source of references(raw)) {
    rememberNames(source, 'zh', { name: '相同', artistName: '相同', albumName: '相同', composerName: '相同' });
  }
  const baseline = buildReplayReport(raw);
  const report = buildReplayReport(reportNames(raw, 'zh').dataset);
  expect(report.portrait.lead.nextArtistRank).toBeNull();
  expect(report.portrait.overlap.byAlbum.map(entry => entry.songRanks)).toEqual([[1], [2]]);
  expect(report.portrait.credits.map(entry => [entry.key, entry.name, entry.ranks])).toEqual([['a', '相同', [1]], ['b', '相同', [2]]]);
  expect(report.portrait.verdict.focus).toEqual(baseline.portrait.verdict.focus);
  expect(summaryStats(report, 'zh')).toEqual(summaryStats(baseline, 'zh'));
  expect(sameCover(report, report.topSongs[0], report.topSongs[1])).toBe(false);
  report.portrait.pulse.monthly = [{ month: 1,
    topArtist: { name: '相同', original: { name: 'B' } },
    topAlbum: { name: '相同', artistName: '相同', original: { name: 'B', artistName: 'B' } },
  }];
  const views = monthlyViews(report, 'zh');
  expect(views.find(view => view.kind === 'artists')?.rows[0].leader?.appleMusicUrl).toBe(raw.artists[1].appleMusicUrl);
  expect(views.find(view => view.kind === 'albums')?.rows[0].leader?.appleMusicUrl).toBe(raw.albums[1].appleMusicUrl);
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
  const report = buildReplayReport(reportNames(raw, 'zh').dataset);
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
  const source = raw.songs[0].catalogRef!;
  expect(cachedNames(source, 'zh-TW')).toBeUndefined();
  await loadCatalogNames([source], 'zh-TW', '/token', new AbortController().signal);
  expect(reportNames(raw, 'zh-TW').dataset.songs[0]).toMatchObject({ name: '晴天', previewUrl: 'preview' });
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
  expect(reportNames(imported.dataset, 'zh').load('/token')).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  await load(dataset.songs.flatMap(track => track.catalogRef ?? []));
  const translated = reportNames(dataset, 'zh').dataset;
  expect(translated.songs.map(track => [track.name, track.history?.plays])).toEqual([['晴天', 30], ['Keep Original', 5]]);
  expect(fetch).toHaveBeenCalledTimes(2);
  const [input, options] = fetch.mock.calls[1];
  const url = new URL(String(input));
  expect(url.origin + url.pathname).toBe('https://api.music.apple.com/v1/catalog/us/songs');
  expect(Object.fromEntries(url.searchParams)).toEqual({ ids: sunny, l: 'zh-Hans-CN', 'fields[songs]': 'name,artistName,albumName,composerName,genreNames', 'omit[resource:songs]': 'relationships' });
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
  expect(await load([raw.songs[0].catalogRef!])).toBe(true);
  expect(new URL(String(fetch.mock.calls.at(-1)![0])).searchParams.get('ids')).toBe(sunny);
  expect(reportNames(raw, 'zh').dataset.songs[0]).toMatchObject({ name: '晴天', id: '101', rank: 1, history: { plays: 10 } });
  expect(raw.songs[0].name).toBe('Sunny Day');
});

it('keeps the complete artist credit on an imported song and uses the album artist on the album chart', async () => {
  const imported = parsePlayHistoryCsvText([
    'Date Played,Track Identifier,Track Description,Play Count,Country',
    '20260101,11,A & B - Together,12,United States',
  ].join('\n'), 'plays.csv');
  const track = song('11', 'Together');
  const record = album('12', 'Debut', 'A');
  stubApple(({ pathname, searchParams }) => {
    if (!searchParams.has('l')) return Response.json({ data: [{
      ...track, attributes: { ...track.attributes, albumName: 'Debut', artistName: 'A & B' },
      relationships: { albums: { data: [record] }, artists: { data: [artist('13', 'A'), artist('14', 'B')] } },
    }] });
    if (pathname.endsWith('/albums')) return Response.json({ data: [album('12', '第一张', '甲')] });
    return Response.json({ data: [{ type: 'songs', id: '11', attributes: { name: '合唱', artistName: '甲和乙', albumName: '第一张' } }] });
  });
  const raw = await hydrateHistory(imported.dataset, '/token', new AbortController().signal);
  await load(references(raw));
  const localized = reportNames(raw, 'zh').dataset;
  expect(localized.songs[0]).toMatchObject({ name: '合唱', artistName: '甲和乙', albumName: '第一张', history: { plays: 12 } });
  expect(localized.artists[0].name).toBe('甲和乙');
  expect(localized.albums[0]).toMatchObject({ id: '12', name: '第一张', artistName: '甲' });
  expect(localized.extended?.monthly[0].topArtist?.name).toBe('甲和乙');
  expect(raw.songs[0].artistName).toBe('A & B');
});

it('keeps name lookups independent by resource type, ID and field when a batch fails', async () => {
  const sources: CatalogRef[] = [
    { type: 'artists', id: '1', storefront: 'us' }, { type: 'albums', id: '1', storefront: 'us' },
    { type: 'songs', id: '1', storefront: 'us' }, { type: 'artists', id: '2', storefront: 'us' },
  ];
  stubApple(({ pathname }) => {
    if (pathname.endsWith('/songs')) return new Response(null, { status: 503 });
    if (pathname.endsWith('/albums')) return Response.json({ data: [
      album('1', '  ', '甲'), artist('2', 'Unrequested'),
    ] });
    return Response.json({ data: [album('1', 'Wrong', 'Artist'), artist('1', '乙'), artist('2', '')] });
  });
  expect(await load(sources)).toBe(true);
  expect(sources.map(ref => cachedNames(ref, 'zh'))).toEqual([{ name: '乙' }, { artistName: '甲' }, undefined, undefined]);
});

it.each([['artists', 25], ['albums', 100], ['songs', 300]] as const)('honors the Apple batch limit for %s', async (type, limit) => {
  const sources = Array.from({ length: limit + 1 }, (_, i) => ({ type, id: String(i + 1), storefront: 'gb' }));
  const fetch = stubApple(() => Response.json({ data: [] }));
  await load([...sources, ...sources]);
  const requests = fetch.mock.calls.slice(1).map(([url]) => new URL(String(url)));
  expect(requests.map(url => url.searchParams.get('ids')!.split(',').length)).toEqual([limit, 1]);
  expect(requests.every(url => url.pathname === '/v1/catalog/us/' + type && url.searchParams.get('l') === 'zh-Hans-CN')).toBe(true);
});

it('keeps the same clock activity and link when the recording has a different localized name', async () => {
  const csv = [
    'Event Type,Event Start Timestamp,Track Identifier,Song Name,Artist Name,Album Name,Play Duration Milliseconds,UTC Offset In Seconds,Country',
    `PLAY_END,2026-02-04T11:35:00Z,${sunny},Sunny Day,Jay Chou,Album,180000,0,United States`,
  ].join('\n');
  const imported = parsePlayHistoryCsvText(csv, 'activity.csv');
  stubApple(({ searchParams }) => Response.json({ data: [searchParams.has('l')
    ? { type: 'songs', id: sunny, attributes: { name: '晴天', artistName: '周杰伦', albumName: '叶惠美' } }
    : song(sunny, 'Sunny Day')] }));
  const raw = await hydrateHistory(imported.dataset, '/token', new AbortController().signal);
  await load([raw.songs[0].catalogRef!]);
  const { dataset } = reportNames(raw, 'zh');
  const track = dataset.insights!.clockSongs![0];
  expect(track).toMatchObject({ id: sunny, name: '晴天', artistName: '周杰伦', albumName: '叶惠美' });
  expect(track.hourlyMs[11]).toBe(180000);
  expect(clockSongUrl(track, dataset.songs)).toBe('https://music.apple.com/us/song/' + sunny);
  expect(raw.insights?.clockSongs?.[0].name).toBe('Sunny Day');
});

it('ignores missing, blank, malformed and unrelated names and never guesses from another resource type', async () => {
  const sources = ['1', '2', '3', '4', '5', '6', '1', '7&term=Private'].map(id => ({ type: 'songs' as const, id, storefront: 'gb' }));
  const fetch = stubApple(() => Response.json({ data: [
    song('1', '晴天'), song('2', ' '), { ...song('3', 'Wrong'), type: 'albums' },
    { id: '4', type: 'songs', attributes: { name: 123 } }, null, song('7', 'Unrelated'),
  ] }));
  expect(await load(sources)).toBe(true);
  expect(new URL(String(fetch.mock.calls[1][0])).searchParams.get('ids')).toBe('1,2,3,4,5,6');
  expect(sources.map(source => cachedNames(source, 'zh')?.name)).toEqual(['晴天', undefined, undefined, undefined, undefined, undefined, '晴天', undefined]);
  expect(await load([sources[0]])).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each([401, 403, 429])('stops scheduling title requests on Apple HTTP %s', async status => {
  const sources = Array.from({ length: 1600 }, (_, i) => ({ type: 'songs' as const, id: String(i + 1), storefront: 'us' }));
  const fetch = stubApple(() => new Response(null, { status }));
  expect(await load(sources)).toBe(false);
  const batches = fetch.mock.calls.slice(1).map(([url]) => new URL(String(url)).searchParams.get('ids')!.split(','));
  expect(batches.map(batch => batch.length)).toEqual([300, 300, 300, 300]);
  expect(batches.flat()).toEqual(sources.map(source => source.id).sort().slice(0, 1200));
});

it('discards a title response after cancellation or timeout', async () => {
  vi.useFakeTimers();
  const source: CatalogRef = { type: 'songs', id: sunny, storefront: 'us' };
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
    expect(cachedNames(source, 'zh')).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  }
});
