import { afterEach, expect, it, vi } from 'vitest';
import { buildReplayReport } from '../analytics';
import { hydrateHistory, searchHistory } from '../api/history-catalog';
import { historySources, parsePlayHistoryCsvText } from '../tier-b';
import type { ReplayDataset } from '../types';

const csv = [
  'Date Played,Track Identifier,Track Description,Play Count,Play Duration Milliseconds,Country',
  '20260101,222,One - Song,3,600000,United States',
  '20260102,111,Two - Tune,2,400000,United States',
  '20260201,333,One - Another,1,91000,United States',
].join('\n');

function parse(text = csv) {
  return parsePlayHistoryCsvText(text, 'private.csv');
}

function song(id: string, artistName = 'One', name = 'Song') {
  const artwork = { url: `https://is1-ssl.mzstatic.com/image/${id}/{w}x{h}bb.{f}`, bgColor: 'ae9980' };
  const album = {
    name: 'Record', artistName, trackCount: 12, recordLabel: 'Label', genreNames: ['Classical'], releaseDate: '2001-04-05',
    artwork, url: 'https://music.apple.com/us/album/101',
  };
  return {
    id, type: 'songs',
    attributes: {
      name, artistName, albumName: album.name, durationInMillis: 213000, artwork, releaseDate: album.releaseDate,
      composerName: 'Creator', genreNames: ['Classical'], isrc: 'GB2026111111', workName: 'The work',
      audioVariants: ['lossless', 'dolby-atmos'], url: 'https://music.apple.com/us/song/' + id,
      previews: [{ url: 'https://audio-ssl.itunes.apple.com/preview.m4a' }],
    },
    relationships: {
      albums: { data: [{ type: 'albums', id: '101', attributes: album }] },
      artists: { data: [{ type: 'artists', id: artistName === 'One' ? '102' : '103', attributes: { name: artistName, genreNames: ['Classical'], artwork,
        url: 'https://music.apple.com/us/artist/102' } }] },
    },
  };
}

function stubCatalog(respond: (url: URL) => Response | Promise<Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    if (input === '/token') return Response.json({ token: 'public-developer-token', expiresIn: 60 });
    return respond(new URL(String(input)));
  });
}

const hydrate = (dataset: ReplayDataset, controller = new AbortController()) =>
  hydrateHistory(dataset, '/token', controller.signal);

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('looks up sorted public IDs directly with Apple, retaining local order, counts and all visible artwork', async () => {
  const imported = parse();
  const fetch = stubCatalog(() => Response.json({ data: [song('333', 'One', 'Another'), song('222'), song('111', 'Two', 'Tune')] }));
  const dataset = await hydrate(imported.dataset);
  expect(fetch).toHaveBeenCalledTimes(2);
  const [request, options] = fetch.mock.calls[1];
  const url = new URL(String(request));
  expect(url.origin + url.pathname).toBe('https://api.music.apple.com/v1/catalog/us/songs');
  expect(url.searchParams.get('ids')).toBe('111,222,333');
  expect(url.searchParams.get('extend')).toBe('audioVariants');
  expect(url.searchParams.get('include')).toBe('artists,albums');
  expect(decodeURIComponent(url.href)).not.toMatch(/private|One|Song|600000|2026/);
  expect(options?.headers).toEqual({ Authorization: 'Bearer public-developer-token' });
  expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store' });
  expect(dataset.songs.map(t => [t.id, t.rank])).toEqual([['222', 1], ['111', 2], ['333', 3]]);
  expect(dataset.songs[0]).toMatchObject({
    history: { plays: 3, ms: 600000 }, durationInMillis: 213000, estimatedDuration: false,
    releaseYear: 2001, composerName: 'Creator', workName: 'The work', isrc: 'GB2026111111', albumId: '101',
    artwork: { isPlaceholder: false, hasSourceBg: true, url: 'https://is1-ssl.mzstatic.com/image/222/1200x1200bb.jpg' },
    previewUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
  });
  expect(dataset.albums[0]).toMatchObject({ id: '101', trackCount: 12, recordLabel: 'Label' });
  expect(dataset.artists[0]).toMatchObject({ id: '102', name: 'One' });
  expect(dataset.artists.every(artist => artist.artwork.url.startsWith('https://'))).toBe(true);
  expect(dataset.extended?.monthly[1].topSong?.artwork).toEqual(dataset.songs[2].artwork);
  expect(historySources({ ...imported, dataset }).tierB.chart).toMatchObject({ total: 3, covers: 3, details: 3 });
  const report = buildReplayReport(dataset, imported.tierB);
  expect(report.portrait.craft.audioQuality).toMatchObject({ atmosCount: 3, losslessCount: 3 });
  expect(report.portrait.light.validRanks).toEqual([1, 2, 3]);
  expect(imported.dataset.songs[0].artwork.url).toMatch(/^data:/);
});

it('enriches every distinct song including monthly winners and songs played just once', async () => {
  const imported = parse([
    'Date Played,Track Identifier,Track Description,Play Count',
    ...Array.from({ length: 100 }, (_, i) => `20260101,${1000+i},A - Song ${i},3`),
    '20260201,3333,A - Winner,2',
    '20260201,4444,A - Private,1',
  ].join('\n'));
  const fetch = stubCatalog(() => Response.json({ data: [song('3333', 'A', 'Winner')] }));
  const result = await hydrate(imported.dataset);
  const ids = new URL(String(fetch.mock.calls[1][0])).searchParams.get('ids')!.split(',');
  expect(ids).toHaveLength(102);
  expect(ids).toContain('3333');
  expect(ids).toContain('4444');
  expect(result.extended?.monthly[1].topSong?.artwork.url).toMatch(/^https:/);
  expect(result.songs[100].artwork.url).toMatch(/^https:/);
  expect(result.songs[101].artwork.url).toMatch(/^data:/);
});

it('uses track references, respects the region and retries only missing IDs in the US', async () => {
  const source = parse(csv.replaceAll('United States', 'Japan').replace('Track Identifier', 'Track Reference'));
  const fetch = stubCatalog(url => Response.json({ data: url.pathname.includes('/jp/') ? [song('222')] : [song('111')] }));
  const dataset = await hydrate(source.dataset);
  expect(dataset.storefront).toBe('jp');
  expect(fetch.mock.calls.slice(1).map(([url]) => String(url).split('&')[0])).toEqual([
    'https://api.music.apple.com/v1/catalog/jp/songs?ids=111,222,333',
    'https://api.music.apple.com/v1/catalog/us/songs?ids=111,333',
    'https://api.music.apple.com/v1/catalog/jp/songs?filter%5Bequivalents%5D=333',
    'https://api.music.apple.com/v1/catalog/jp/music-videos?ids=333',
    'https://api.music.apple.com/v1/catalog/us/songs?filter%5Bequivalents%5D=333',
  ]);
  expect(historySources({ ...source, dataset }).tierB.chart).toMatchObject({ covers: 2, details: 2 });
});

it('never sends file names, titles, account fields, crafted IDs or unrecognized references', async () => {
  const { dataset } = parse([
    'Date Played,Track Identifier,Track Description,Apple ID Number,Container ID,Provider ID,Country',
    '20260101,N/A,One - Private,1111,2222,3333,../../xx',
    '20260102,123&term=Personal,Two - Demo,4444,5555,6666,../../xx',
    '20260103,123456789123456,U - Other,1111,2222,3333,../../xx',
  ].join('\n'));
  const fetch = stubCatalog(() => Response.json({ data: [] }));
  expect(await hydrate(dataset)).toBe(dataset);
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps the import usable for a rejected token, cancellation or an unresponsive endpoint', async () => {
  const { dataset } = parse();
  const controller = new AbortController();
  controller.abort();
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 403 }));
  expect(await hydrate(dataset, controller)).toBe(dataset);
  expect(fetch).not.toHaveBeenCalled();
  expect(await hydrate(dataset)).toBe(dataset);
  vi.useFakeTimers();
  fetch.mockImplementationOnce((_, options) => new Promise((_, reject) => {
    options?.signal?.addEventListener('abort', () => reject(new DOMException('Timeout', 'AbortError')));
  }));
  const pending = hydrate(dataset);
  await vi.advanceTimersByTimeAsync(12001);
  expect(await pending).toBe(dataset);
  fetch.mockResolvedValueOnce(Response.json({ token: 'retry' }))
    .mockResolvedValueOnce(Response.json({ data: [song('222')] }))
    .mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(Response.json({ data: [] }));
  expect((await hydrate(dataset)).songs[0].artwork.url).toMatch(/^https:/);
  expect(vi.getTimerCount()).toBe(0);
});

it('uses only an explicit title lookup for activity without IDs and verifies the actual duration locally', async () => {
  const input = parse([
    'Event Type,Event Start Timestamp,Song Name,Album Name,Play Duration Milliseconds,Media Duration In Milliseconds',
    'PLAY_END,2026-02-04T11:35:00Z,Song,Record,100000,212999',
    'PLAY_END,2026-02-05T14:45:00Z,Another,Record,90000,150000',
  ].join('\n'));
  const progress = vi.fn();
  const fetch = stubCatalog(url => {
    if (url.pathname.endsWith('/songs')) return Response.json({ data: [song('200')] });
    const name = url.searchParams.get('term')!.split(' ')[0];
    return Response.json({ results: { songs: { data: [song('200', 'One', name)] } } });
  });
  const { signal } = new AbortController();
  expect(await hydrate(input.dataset)).toBe(input.dataset);
  expect(fetch).not.toHaveBeenCalled();
  const result = await searchHistory(input.dataset, '/token', signal, progress);
  expect(result.songs[0]).toMatchObject({ id: '200', name: 'Song', artistName: 'One', rank: 1 });
  expect(result.songs[1]).toMatchObject({ artistName: '', appleMusicUrl: '' });
  expect(result.songs[1].artwork.url).toMatch(/^data:/);
  const searches = fetch.mock.calls.filter(([url]) => String(url).includes('/search?'));
  expect(searches.map(([url]) => new URL(String(url)).searchParams.get('term'))).toEqual(['Another Record', 'Song Record']);
  for (const [url, options] of searches) {
    expect(String(url)).not.toMatch(/212999|100000|2026|private/);
    expect(options?.headers).toEqual({ Authorization: 'Bearer public-developer-token' });
  }
  expect(progress).toHaveBeenLastCalledWith(2, 2);
});

it('rejects ambiguous versions, skips unknown titles and stops requesting after cancellation', async () => {
  const input = parse('Date Played,Track Description\n20260101,One - Song\n20260102,Unknown\n20260103,N/A');
  const alternate = song('300');
  alternate.attributes.isrc = 'USXYZ1100001';
  const fetch = stubCatalog(() => Response.json({ results: { songs: { data: [song('200'), alternate] } } }));
  const controller = new AbortController();
  const result = await searchHistory(input.dataset, '/token', controller.signal, vi.fn());
  expect(result).toBe(input.dataset);
  expect(fetch.mock.calls.filter(([url]) => String(url).includes('/search?'))).toHaveLength(1);
  fetch.mockClear();
  controller.abort();
  expect(await searchHistory(input.dataset, '/token', controller.signal, vi.fn())).toBe(input.dataset);
  expect(fetch).not.toHaveBeenCalled();
});

it('accepts repeated listings of the same recording on one album and distinguishes other releases', async () => {
  const input = parse('Date Played,Track Description\n20260101,One - Song');
  const edition = song('300');
  stubCatalog(url => url.pathname.endsWith('/songs') ? Response.json({ data: [song('200')] })
    : Response.json({ results: { songs: { data: [song('200'), edition] } } }));
  const { signal } = new AbortController();
  const dataset = await searchHistory(input.dataset, '/token', signal, vi.fn());
  expect(historySources({ ...input, dataset }).tierB.chart).toMatchObject({ covers: 1, details: 1, searched: 1 });
  edition.attributes.albumName = 'Another release';
  expect(await searchHistory(input.dataset, '/token', signal, vi.fn())).toBe(input.dataset);
});

it('uses translated credits only with two distinct verified IDs, the same album and an observed duration', async () => {
  const input = parse([
    'Date Played,Track Identifier,Track Description',
    '20260101,111,Local & Ensemble - One',
    '20260102,222,Local & Ensemble - Two',
  ].join('\n'));
  const artist = 'Translated & Ensemble';
  stubCatalog(url => url.pathname.endsWith('/songs')
    ? Response.json({ data: [song('111', artist, 'One'), song('222', artist, 'Two')] })
    : Response.json({ results: { songs: { data: [song('444', artist, 'Three')] } } }));
  const verified = await hydrate(input.dataset);
  const extra = {
    ...input.dataset.songs[0], rank: 3, id: 'local', name: 'Three', albumName: 'Record',
    durationInMillis: 213000, estimatedDuration: false, history: undefined,
  };
  const lookup = (songs: ReplayDataset['songs']) =>
    searchHistory({ ...verified, songs }, '/token', new AbortController().signal, vi.fn());
  expect((await lookup([...verified.songs, extra])).songs[2]).toMatchObject({
    id: '444', name: 'Three', artistName: artist, catalogMatch: { id: '444', by: 'title' },
  });
  const [first, second] = verified.songs;
  expect((await lookup([first, extra])).songs[1]).toEqual(extra);
  expect((await lookup([first, { ...second, id: first.id }, extra])).songs[2]).toEqual(extra);
  for (const changes of [{ albumName: 'Other' }, { durationInMillis: 160000 }, { estimatedDuration: true }]) {
    const unknown = { ...extra, ...changes };
    expect((await lookup([first, second, unknown])).songs[2]).toEqual(unknown);
  }
});

it('uses measured millisecond precision only when the other versions have clearly different durations', async () => {
  const { dataset } = parse('Date Played,Track Description\n20260101,One - Song');
  const track = { ...dataset.songs[0], albumName: 'Record', durationInMillis: 213001, estimatedDuration: false };
  const source = { ...dataset, songs: [track] };
  const edition = song('300');
  edition.attributes.durationInMillis = 213400;
  edition.attributes.isrc = 'USXYZ1100001';
  stubCatalog(() => Response.json({ results: { songs: { data: [edition, song('200')] } } }));
  const lookup = () => searchHistory(source, '/token', new AbortController().signal, vi.fn());
  expect((await lookup()).songs[0].id).toBe('200');
  edition.attributes.durationInMillis = 213100;
  expect(await lookup()).toBe(source);
  edition.attributes.durationInMillis = 213002;
  expect(await lookup()).toBe(source);
});

it('uses only the album artwork when the album is verified but the recording is different', async () => {
  const input = parse('Date Played,Track Description\n20260101,One - Song');
  const track = { ...input.dataset.songs[0], albumName: 'Record', albumId: '101', durationInMillis: 330000, estimatedDuration: false };
  const source = { ...input.dataset, songs: [track] };
  const { attributes } = song('222');
  attributes.url = 'https://music.apple.com/us/album/record/101?i=222';
  const data = [{ id: '222', type: 'songs', attributes }];
  const fetch = stubCatalog(() => Response.json({ results: { songs: { data } } }));
  const lookup = () => searchHistory(source, '/token', new AbortController().signal, vi.fn());
  const dataset = await lookup();
  expect(fetch).toHaveBeenCalledTimes(2);
  const url = new URL(String(fetch.mock.calls[1][0]));
  expect(Object.fromEntries(url.searchParams)).toEqual({ term: 'Song One', types: 'songs', limit: '25' });
  expect(dataset.songs[0]).toEqual({ ...track, artwork: dataset.songs[0].artwork });
  expect(dataset.songs[0].artwork.url).toMatch(/^https:/);
  expect(historySources({ ...input, dataset }).tierB.chart).toMatchObject({ covers: 1, details: 0, searched: 0 });
  attributes.albumName = 'Another';
  expect(await lookup()).toBe(source);
  attributes.albumName = 'Record';
  attributes.url = 'https://music.apple.com/us/album/record/202?i=222';
  expect(await lookup()).toBe(source);
  attributes.url = 'https://music.apple.com/us/album/record/101?i=222';
  data.push({ id: '333', type: 'songs', attributes: { ...attributes, artwork: song('333').attributes.artwork } });
  expect(await lookup()).toBe(source);
});

it('checks a missing title against the complete track list of an album returned by Apple', async () => {
  const { dataset } = parse('Date Played,Track Description\n20260101,One - Song');
  const track = { ...dataset.songs[0], albumName: 'Record', albumId: '101', durationInMillis: 213000, estimatedDuration: false };
  const source = { ...dataset, songs: [track] };
  const sibling = song('444', 'Other', 'Other song');
  const tracks = { data: [song('555'), sibling], next: '' };
  const album = { ...sibling.relationships.albums.data[0], relationships: { tracks } };
  const fetch = stubCatalog(url => url.pathname.endsWith('/albums')
    ? Response.json({ data: [album] })
    : Response.json({ results: { songs: { data: [sibling] } } }));
  const lookup = () => searchHistory(source, '/token', new AbortController().signal, vi.fn());
  expect((await lookup()).songs[0]).toMatchObject({
    id: '555', catalogMatch: { by: 'title', id: '555' }, albumId: '101', releaseYear: 2001,
  });
  expect(fetch.mock.calls[2][0]).toBe('https://api.music.apple.com/v1/catalog/us/albums?ids=101&include=tracks');
  tracks.next = '/more';
  const partial = (await lookup()).songs[0];
  expect(partial.id).toBe(track.id);
  expect(partial.artwork.isPlaceholder).toBe(false);
  tracks.next = '';
  album.attributes.name = 'Other album';
  expect((await lookup()).songs[0]).toEqual(partial);
  fetch.mockClear();
  track.albumId = '999';
  expect(await lookup()).toBe(source);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each([
  ['作曲家', '風', 'tw'],
  ['作曲家', '風の音', 'jp'],
])('checks one alternate store for %s / %s and stops after a match or rate limit', async (artist, title, store) => {
  const { dataset } = parse('Date Played,Track Description\n20260101,' + artist + ' - ' + title);
  const seen: string[] = [];
  let status = 200;
  const match = song('111', artist, title);
  let local = false;
  stubCatalog(url => {
    const region = url.pathname.split('/')[3];
    seen.push(region);
    const data = local || region === store ? [match] : [];
    return Response.json({ results: { songs: { data } } }, { status });
  });
  const lookup = () => searchHistory(dataset, '/token', new AbortController().signal, vi.fn());
  expect((await lookup()).songs[0].id).toBe('111');
  expect(seen.splice(0)).toEqual(['us', store]);
  local = true;
  expect((await lookup()).songs[0].id).toBe('111');
  expect(seen.splice(0)).toEqual(['us']);
  status = 429;
  expect(await lookup()).toBe(dataset);
  expect(seen).toEqual(['us']);
});

it('prefers real album covers to generated artwork for ensemble credits without a single artist image', async () => {
  const input = parse('Date Played,Track Identifier,Track Description\n20260101,222,One & Two - Song');
  const joint = song('222', 'One & Two');
  joint.relationships.artists.data = [];
  stubCatalog(() => Response.json({ data: [joint] }));
  const dataset = await hydrate(input.dataset);
  expect(dataset.artists[0].artwork.url).toMatch(/^https:/);
  expect(dataset.artists[0].name).toBe('One & Two');
});

it('bounds simultaneous catalog requests, deduplicates IDs and reports progress across the entire import', async () => {
  const size = 1251;
  const { dataset } = parse([
    'Date Played,Track Identifier,Track Description,Play Count',
    ...Array.from({ length: size }, (_, i) => `20260101,${3000 - i},One - Title ${i},1`),
    '20260201,3000,One - Duplicate,3',
  ].join('\n'));
  const batches: string[][] = [];
  let pending = 0;
  let peak = 0;
  stubCatalog(async url => {
    const ids = url.searchParams.get('ids')!.split(',');
    batches.push(ids);
    peak = Math.max(peak, ++pending);
    await Promise.resolve();
    pending--;
    return Response.json({ data: ids.map(id => song(id)) });
  });
  const progress = vi.fn();
  const updated = await hydrateHistory(dataset, '/token', new AbortController().signal, progress);
  expect(batches.map(batch => batch.length)).toEqual([300, 300, 300, 300, 51]);
  expect(peak).toBe(4);
  expect(batches.flat()).toEqual(dataset.songs.map(s => s.id).sort());
  expect(updated.songs).toHaveLength(size);
  expect(updated.songs[0].history?.plays).toBe(4);
  expect(updated.songs.every(s => s.artwork.url.startsWith('https://'))).toBe(true);
  expect(progress).toHaveBeenNthCalledWith(1, 0, size);
  expect(progress).toHaveBeenLastCalledWith(size, size);
  expect(progress.mock.calls.map(([n]) => n)).toEqual([0, 300, 600, 900, 1200, size]);
});

it('accepts single equivalent links, keeps original dates and counts, and resolves video artwork without audio playback', async () => {
  const input = parse();
  const original = input.dataset.songs[0];
  original.releaseYear = 1983;
  original.releaseDate = '1983-01-02';
  const fetch = stubCatalog(url => {
    if (url.pathname.endsWith('/music-videos')) {
      return Response.json({ data: [{ ...song('111'), type: 'music-videos' }] });
    }
    if (url.searchParams.has('ids')) return Response.json({ data: [] });
    const jp = url.pathname.includes('/jp/');
    const equivalents = jp ? { '333': [{ type: 'songs', id: '603' }] } : {
      '222': [{ type: 'songs', id: '600' }],
      '333': [{ type: 'songs', id: '601' }, { type: 'songs', id: '602' }],
    };
    return Response.json({ data: ['600', '601', '602', '603'].map(id => song(id)), meta: { filters: { equivalents } } });
  });
  const dataset = await hydrate(input.dataset);
  expect(dataset.songs.map(s => [s.id, s.catalogMatch?.id])).toEqual([['222', '600'], ['111', undefined], ['333', '603']]);
  expect(dataset.songs[0]).toMatchObject({ rank: 1, history: { plays: 3 }, releaseYear: 1983, releaseDate: '1983-01-02' });
  expect(dataset.songs[1].previewUrl).toBeUndefined();
  expect(dataset.songs[1].artwork.url).toContain('/111/');
  expect(historySources({ ...input, dataset }).tierB.chart).toMatchObject({ covers: 3, equivalents: 2, searched: 0 });
  const requests = fetch.mock.calls.slice(1).map(([url]) => new URL(String(url)));
  expect(requests[2].searchParams.get('ids')).toBe('111,333');
  expect(requests[3].searchParams.get('filter[equivalents]')).toBe('333');
});

it('keeps completed batches when rate limited and retries only unresolved IDs', async () => {
  const input = parse([
    'Date Played,Track Identifier,Track Description,Play Count',
    ...Array.from({ length: 301 }, (_, i) => `20260101,${9000 + i},One - Track ${i},1`),
  ].join('\n'));
  const fetch = stubCatalog(url => {
    const ids = url.searchParams.get('ids')!.split(',');
    if (ids.length === 1) return new Response(null, { status: 429 });
    return Response.json({ data: ids.map(id => song(id)) });
  });
  const first = await hydrate(input.dataset);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(historySources({ ...input, dataset: first }).tierB.chart?.covers).toBe(300);
  fetch.mockClear();
  fetch.mockResolvedValueOnce(Response.json({ token: 'public' })).mockResolvedValueOnce(Response.json({ data: [song('9300')] }));
  const after = await hydrate(first);
  expect(new URL(String(fetch.mock.calls[1][0])).searchParams.get('ids')).toBe('9300');
  expect(historySources({ ...input, dataset: after }).tierB.chart?.covers).toBe(301);
});

it('keeps an unavailable public ID and only searches the explicitly selected missing covers', async () => {
  const input = parse();
  const fetch = stubCatalog(url => {
    const name = url.searchParams.get('term');
    if (name !== 'Song One') return new Response(null, { status: 403 });
    return Response.json({ results: { songs: { data: [song('800')] } } });
  });
  const dataset = await searchHistory(input.dataset, '/token', new AbortController().signal, vi.fn(), new Set(['222']));
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(dataset.songs[0]).toMatchObject({ id: '222', catalogMatch: { id: '800', by: 'title' }, history: { plays: 3 } });
  expect(dataset.extended?.monthly[0].topSong).toMatchObject({ id: '222', artwork: dataset.songs[0].artwork });
  expect(historySources({ ...input, dataset }).tierB.chart).toMatchObject({ searched: 1, covers: 1, equivalents: 0 });
});

it('keeps a literal catalog title named Unknown when counting complete metadata', async () => {
  const input = parse('Date Played,Track Identifier,Track Description\n20260101,111,One - Unknown');
  stubCatalog(() => Response.json({ data: [song('111', 'One', 'Unknown')] }));
  const dataset = await hydrate(input.dataset);
  expect(dataset.songs[0].name).toBe('Unknown');
  expect(historySources({ ...input, dataset }).tierB.chart).toMatchObject({ covers: 1, details: 1 });
});
