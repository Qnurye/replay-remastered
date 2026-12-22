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

it('includes a monthly winner outside the annual top 100, but not the rest of the file', async () => {
  const imported = parse([
    'Date Played,Track Identifier,Track Description,Play Count',
    ...Array.from({ length: 100 }, (_, i) => `20260101,${1000+i},A - Song ${i},3`),
    '20260201,3333,A - Winner,2',
    '20260201,4444,A - Private,1',
  ].join('\n'));
  const fetch = stubCatalog(() => Response.json({ data: [song('3333', 'A', 'Winner')] }));
  const result = await hydrate(imported.dataset);
  const ids = new URL(String(fetch.mock.calls[1][0])).searchParams.get('ids')!.split(',');
  expect(ids).toHaveLength(101);
  expect(ids).toContain('3333');
  expect(ids).not.toContain('4444');
  expect(result.extended?.monthly[1].topSong?.artwork.url).toMatch(/^https:/);
  expect(result.songs.every(t => t.artwork.url.startsWith('data:'))).toBe(true);
});

it('uses track references, respects the region and retries only missing IDs in the US', async () => {
  const source = parse(csv.replaceAll('United States', 'Japan').replace('Track Identifier', 'Track Reference'));
  const fetch = stubCatalog(url => Response.json({ data: url.pathname.includes('/jp/') ? [song('222')] : [song('111')] }));
  const dataset = await hydrate(source.dataset);
  expect(dataset.storefront).toBe('jp');
  expect(fetch.mock.calls.slice(1).map(([url]) => String(url).split('&')[0])).toEqual([
    'https://api.music.apple.com/v1/catalog/jp/songs?ids=111,222,333',
    'https://api.music.apple.com/v1/catalog/us/songs?ids=111,333',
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
    .mockResolvedValueOnce(Response.json({ data: [song('222')] }));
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
  expect(result.songs[1].artistName).toBe('Unknown Artist');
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

it('prefers real album covers to generated artwork for ensemble credits without a single artist image', async () => {
  const input = parse('Date Played,Track Identifier,Track Description\n20260101,222,One & Two - Song');
  const joint = song('222', 'One & Two');
  joint.relationships.artists.data = [];
  stubCatalog(() => Response.json({ data: [joint] }));
  const dataset = await hydrate(input.dataset);
  expect(dataset.artists[0].artwork.url).toMatch(/^https:/);
  expect(dataset.artists[0].name).toBe('One & Two');
});
