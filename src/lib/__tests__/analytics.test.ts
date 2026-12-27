import { expect, it, vi } from 'vitest';
import { buildColorRibbon, buildReportState, ribbonGradient, ribbonPosition, ribbonSongStops } from '../analytics';
import { fetchMusicSummaries, normalizeMusicSummaryResponse } from '../api/apple-music';
import { authorizeAppleMusic, clearInMemoryMusicTokens } from '../api/musickit';
import { RIBBON_ALBUMS } from '../season';
import type { MusicSummaryResponse, RankedSong, ReplayDataset } from '../types';

const artwork = {
  url: '', bgColor: '#101b33', textColor1: '#eee', textColor2: '#ccc',
  textColor3: '#bfd', textColor4: '#456',
};

function dataset(count: number): ReplayDataset {
  const songs: RankedSong[] = Array.from({ length: count }, (_, i) => ({
    id: String(i), name: `曲目${i}`, artistName: `歌手${i % 10}`,
    albumId: String(i % 20), albumName: `唱片${i % 20}`,
    composerName: i % 2 ? '小林 & 王;李、王' : 'Unknown',
    releaseYear: [2026, 2022, 2010, 1998, 2010][i % 5],
    releaseDate: '', genreNames: ['Music', '音乐', `流派${i % 9}`],
    rank: i + 1, durationInMillis: 200000, audioSeed: i, appleMusicUrl: '', artwork,
  }));
  return {
    year: 2026, expectedYear: 2026, source: 'demo', storefront: 'cn', period: 'year',
    songs, albums: songs.slice(0, 10).map(song => ({ ...song, name: song.albumName })),
    artists: songs.slice(0, 10).map(song => ({ ...song, name: song.artistName })),
  };
}

function reportFor(data: ReplayDataset) {
  const state = buildReportState(data);
  if (!('report' in state)) throw new Error(state.message);
  return state.report;
}

it('gives repeated albums one weighted band at their best rank', () => {
  const songs = dataset(5).songs;
  for (const [i, song] of songs.entries()) {
    song.albumId = i % 2 ? 'second' : 'first';
    song.artwork = { ...artwork, bgColor: i % 2 ? '#eeeeee' : '#120034' };
    song.history = { plays: i === 4 ? 50 : 1, ms: 0 };
  }
  const bands = buildColorRibbon(songs);
  expect(bands.map(band => band.ranks)).toEqual([[1, 3, 5], [2, 4]]);
  expect(bands[0].start).toBe(0);
  expect(bands[0].end).toBeGreaterThan(0.9);
  expect(bands[1].start).toBe(bands[0].end);
  expect(bands[1].end).toBe(1);
  expect(ribbonPosition(bands, 5)).toBe(ribbonPosition(bands, 1));
  expect(ribbonPosition(bands, 4)).toBe((1 + bands[1].start) / 2);
});

it('paints each album band up to its measured edge', () => {
  const [band] = buildColorRibbon(dataset(1).songs);
  expect(ribbonGradient([])).toBeNull();
  expect(ribbonGradient([{ ...band, start: 0, end: 0.75 }, { ...band, hex: '#123456', start: 0.75, end: 1 }]))
    .toBe('linear-gradient(to right, #101b33 0.000% 75.000%, #123456 75.000% 100.000%)');
});

it('keeps distinct cover inks visible when two releases share the same black background', () => {
  const songs = dataset(2).songs;
  songs[0].artwork = { ...artwork, bgColor: '#161616', textColor3: '#dc4121' };
  songs[1].artwork = { ...artwork, bgColor: '#161616', textColor3: '#1199ee' };
  expect(buildColorRibbon(songs).map(band => band.hex)).toEqual(['#dc4121', '#1199ee']);
  expect(songs[0].artwork.bgColor).toBe('#161616');
});

it('places every represented rank in a contiguous part of its album band', () => {
  const songs = dataset(4).songs;
  for (const [index, song] of songs.entries()) {
    song.albumId = index % 2 ? 'b' : 'a';
    song.artwork = { ...artwork, bgColor: index % 2 ? '#eeeeee' : '#222222' };
  }
  const bands = buildColorRibbon(songs);
  const slots = ribbonSongStops(bands);
  expect(slots.map(slot => slot.rank)).toEqual([1, 3, 2, 4]);
  expect(slots[0].start).toBe(0);
  expect(slots[0].end).toBe(bands[0].end / 2);
  expect(slots[1].end).toBe(bands[0].end);
  expect(slots.at(-1)?.end).toBe(1);
  expect(slots.slice(1).map(slot => slot.start)).toEqual(slots.slice(0, -1).map(slot => slot.end));
  expect(ribbonSongStops([])).toEqual([]);
});

it('caps singles at the first distinct albums and reserves a visible width for quiet bands', () => {
  const songs = dataset(RIBBON_ALBUMS + 3).songs;
  for (const [i, song] of songs.entries()) {
    song.albumId = '';
    song.albumName = '';
    song.artwork = { ...artwork, bgColor: i % 2 ? '#222222' : '#eeeeee' };
    song.history = { plays: i ? 1 : 99999, ms: 0 };
  }
  const bands = buildColorRibbon(songs);
  expect(bands).toHaveLength(RIBBON_ALBUMS);
  expect(bands.at(-1)?.rank).toBe(RIBBON_ALBUMS);
  expect(bands.every(band => (band.end - band.start) * 390 > 7)).toBe(true);
});

it('keeps generated album colors distinct without treating them as original artwork', () => {
  const data = dataset(3);
  const colors = ['#334455', '#ddecff', '#334455'];
  data.songs.forEach((song, index) => {
    song.artwork = { ...song.artwork, hasSourceBg: false, bgColor: colors[index] };
  });
  const bands = buildColorRibbon(data.songs);
  expect(bands.map(band => band.hex)).toEqual(colors);
  expect(bands.every(band => !band.hasSourceBg)).toBe(true);
  expect(ribbonPosition(bands, 1)).toBeLessThan(ribbonPosition(bands, 3)!);
});

it('uses available artwork from the same album and coalesces adjacent matching colors', () => {
  const songs = dataset(4).songs;
  const [a, b, c, d] = songs;
  b.albumId = a.albumId;
  a.artwork = { ...artwork, bgColor: 'invalid' };
  b.artwork = { ...artwork, bgColor: '#223344', url: 'cover-b' };
  c.artwork = { ...artwork, bgColor: '#233345' };
  d.artwork = { ...artwork, isPlaceholder: true };
  const bands = buildColorRibbon(songs);
  expect(bands).toHaveLength(2);
  expect(bands[0]).toMatchObject({ rank: 1, ranks: [1, 2, 3], hex: '#223344', artworkUrl: 'cover-b' });
  expect(bands[1]).toMatchObject({ ranks: [4], hasSourceBg: false, hex: '#808080' });
  expect(buildColorRibbon([])).toEqual([]);
  expect(ribbonPosition([], 1)).toBeNull();
});

it('uses chart ranks and real denominators for all ten slides', () => {
  const data = dataset(100);
  data.songs.reverse();
  const report = reportFor(data);
  expect(data.songs[0].rank).toBe(100);
  expect(report.slides).toEqual([
    'color-ribbon', 'top-song', 'top-songs', 'artists-albums', 'release-era',
    'new-vs-old', 'composers', 'genre-map', 'identity', 'share-poster',
  ]);
  expect(report.colorRibbon).toHaveLength(1);
  expect(report.colorRibbon[0]).toMatchObject({ songId: '0', rank: 1, hex: artwork.bgColor });
  expect(report.ribbonVerdict).toMatchObject({ temperatureLabel: '冷调', dominantTone: '低明度' });
  expect(report.topSongs).toHaveLength(10);
  expect(report.topSong.id).toBe('0');
  expect(report.topSong.judgment).toBeTruthy();
  expect(report.topSongs.every(song => song.palette.contrastSecondary >= 4.5)).toBe(true);
  expect(report.topSongsVerdict).toBeTruthy();
  expect(report.sharePalette).toEqual(report.masterPalette);
  expect(report.artistsAndAlbums).toMatchObject({
    top10InTop5Albums: 5, top50InTop10Albums: 30, overlapRatio: 0.6, isAlbumListener: true,
  });
  expect(report.releaseEra).toMatchObject({
    averageYear: 2013.2, medianYear: 2010, oldestSong: { id: '3' }, newestSong: { id: '0' },
    peakYear: { year: 2010, count: 40 }, peakDecade: { count: 40, share: 0.4 },
    headline: '你今年最常听的音乐，平均发行于 2013 年',
  });
  expect(report.releaseEra.buckets.map(bucket => bucket.year)).toEqual([1998, 2010, 2022, 2026]);
  expect(report.newVsOld).toMatchObject({
    currentYearCount: 20, recentFiveYearsCount: 20, catalogCount: 60,
    currentYearShare: 0.2, recentFiveYearsShare: 0.2, catalogShare: 0.6,
    stance: 'balanced', stanceLabel: '新旧歌都听',
    representativeNew: { id: '0' }, representativeOld: { id: '2' },
  });
  expect(report.composers).toMatchObject({ enabled: true, coverageRatio: 0.5, coveredCount: 50 });
  expect(report.composers.items).toHaveLength(3);
  expect(report.composers.items[0]).toMatchObject({ songCount: 50, albumCount: 10 });
  expect(report.genreMap.genres.some(genre => genre.name === '其他')).toBe(true);
  expect(report.identity.axes.map(axis => axis.chosenLabel)).toEqual(['偏爱专辑', '新旧歌都听', '集中']);
  expect(report.identity.axes.map(axis => axis.score)).toEqual([0.6, 0.2, 0.5]);
  expect(report.identity.axes.every(axis => axis.metricText && axis.formulaText)).toBe(true);
  expect(report.identity.ruleSummary).toBeTruthy();
});

it('applies the coverage and name thresholds separately, with one credit per song', () => {
  const data = dataset(10);
  data.songs.forEach(song => song.composerName = '  , Unknown、未知 ');
  data.songs[0].composerName = ' Alice & Ray； ALICE & Ray ';
  data.songs[1].composerName = 'Bob, Carol';
  expect(reportFor(data).slides).not.toContain('composers');
  data.songs[2].composerName = ' bob, carol ; Carol ';
  const { composers } = reportFor(data);
  expect(composers.enabled).toBe(true);
  expect(composers.coveredCount).toBe(3);
  expect(composers.items[0]).toMatchObject({
    name: 'Bob, Carol', score: 2, songCount: 2,
    artists: [{ name: '歌手1', songCount: 1 }, { name: '歌手2', songCount: 1 }],
  });
  expect(composers.items[1]).toMatchObject({ name: 'Alice & Ray', score: 1, songCount: 1 });
  data.songs[2].composerName = 'Bob, Carol';
  expect(reportFor(data).slides).toHaveLength(9);
});

it('preserves all twelve analytics buckets while describing shared tastes in plain language', () => {
  const labels = new Set<string>();
  const buckets = new Set<string>();
  for (const matches of [8, 9]) {
    for (const recent of [3, 4, 7]) {
      for (const repeated of [1, 2]) {
        const data = dataset(20);
        data.songs.forEach((song, i) => {
          song.releaseYear = i < recent ? 2026 : 2021;
          song.artistName = i <= repeated ? '甲' : String(i);
        });
        data.albums.forEach((album, i) => album.artistName = i < matches ? data.songs[i].artistName : '未上榜');
        const { identity, portrait } = reportFor(data);
        expect(portrait.verdict.archetypeKey).not.toBeNull();
        expect(identity).toMatchObject({ label: portrait.verdict.title, subtitle: portrait.verdict.aside });
        expect(identity.axes.map(axis => axis.chosenLabel)).toEqual([
          matches === 9 ? '偏爱专辑' : '偏爱单曲', recent === 7 ? '常听新歌' : recent === 3 ? '往年歌曲为主' : '新旧歌都听', repeated === 2 ? '集中' : '分散',
        ]);
        expect(identity.label).toBeTruthy();
        labels.add(identity.label);
        expect(identity.subtitle).toBeTruthy();
        buckets.add(portrait.verdict.archetypeKey!);
      }
    }
  }
  expect(buckets.size).toBe(12);
  expect(labels).toEqual(new Set(['让我想想先放哪首', '就等巡演了']));
});

it.each([[3, 'archival'], [4, 'balanced'], [7, 'fresh']] as const)(
  'classifies %i new releases out of twenty as %s', (count, stance) => {
    const data = dataset(20);
    data.songs.forEach((song, i) => song.releaseYear = i < count ? 2026 : 2021);
    expect(reportFor(data).newVsOld.stance).toBe(stance);
  },
);

it.each([[1], [50, 1, 1], [7, 7, 7, 7], [30, 25, 19, 9, 7, 4, 3, 2, 1], [1, 2, 3, 4, 5, 6, 89]])(
  'tiles the genre map proportionally without overlaps for %j', (...weights) => {
    const names = weights.flatMap((weight, index) => Array<string>(weight).fill(`音乐${index}`));
    const data = dataset(names.length);
    data.songs.forEach((song, i) => song.genreNames = ['音乐', 'Music', names[i]]);
    const { genreMap, colorRibbon } = reportFor(data);
    expect(colorRibbon.length).toBeLessThanOrEqual(100);
    const genres = genreMap.genres;
    expect(genres.length).toBe(Math.min(weights.length, 7));
    let area = 0;
    for (const [index, genre] of genres.entries()) {
      const { x, y, w, h } = genre.rect;
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.min(w, h)).toBeGreaterThan(0);
      expect(Math.max(x + w, y + h)).toBeLessThanOrEqual(100);
      expect(w * h).toBeCloseTo(10000 * genre.count / names.length, 8);
      area += w * h;
      for (const other of genres.slice(0, index)) {
        const b = other.rect;
        expect(x + w <= b.x + 1e-10 || b.x + b.w <= x + 1e-10 ||
          y + h <= b.y + 1e-10 || b.y + b.h <= y + 1e-10).toBe(true);
      }
    }
    expect(area).toBeCloseTo(10000, 8);
  },
);

it('handles absent, sparse and older charts without invalid values', () => {
  expect(buildReportState(dataset(0))).toMatchObject({ kind: 'empty', year: 2026 });
  const sparse = dataset(1);
  sparse.songs[0].genreNames = [];
  sparse.songs[0].releaseYear = 0;
  sparse.albums = [];
  const state = buildReportState(sparse);
  expect(state).toMatchObject({ kind: 'sparse', songCount: 1 });
  JSON.stringify(state, (_, value) => {
    if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
    return value;
  });
  expect(buildReportState({ ...dataset(10), expectedYear: 2027 })).toMatchObject({
    kind: 'ready', warning: { kind: 'outdated-year', reportedYear: 2026, expectedYear: 2027 },
  });
});

const session = { developerToken: 'developer', musicUserToken: 'user', storefront: 'cn' };

function summaryFixture(): MusicSummaryResponse {
  return {
    data: [{
      id: 'year', type: 'music-summaries', attributes: { year: 2025, period: 'year' },
      views: {
        'top-songs': {
          data: [{
            id: 'period', type: 'song-period-summaries',
            relationships: { song: { data: [{ type: 'songs', id: 'one' }] } },
          }],
          next: '/v1/me/next',
        },
        'top-albums': { data: [{ id: 'lp', type: 'albums' }] },
        'top-artists': { data: [{ id: 'one', type: 'artists' }] },
      },
    }],
    included: [
      {
        id: 'one', type: 'songs', relationships: { albums: { data: [{ id: 'lp', type: 'albums' }] } },
        attributes: {
          name: '开场', albumName: '序', artistName: '甲', url: '', genreNames: ['爵士'],
          durationInMillis: 202000, releaseDate: '2001-01-01', previews: [{ url: 'preview' }],
          artwork: { ...artwork, width: 3000, height: 3000, url: 'cover/{w}x{h}.{f}' },
        },
      },
      { id: 'one', type: 'artists', attributes: { name: '甲', genreNames: [], url: '' } },
      { id: 'lp', type: 'albums', attributes: { name: '序', artistName: '甲', genreNames: [], url: '' } },
    ],
  };
}

it('resolves demo period links by resource type and preserves the original response', () => {
  const fixture = summaryFixture();
  const data = normalizeMusicSummaryResponse(fixture, {
    expectedYear: 2026, storefront: 'cn', source: 'demo', personaId: 'curator-2026',
  });
  expect(data).toMatchObject({
    year: 2025, expectedYear: 2026, personaId: 'curator-2026',
    songs: [{ id: 'one', rank: 1, releaseYear: 2001, previewUrl: 'preview', albumId: 'lp',
      artwork: { url: 'cover/1200x1200.jpg' } }],
    artists: [{ name: '甲' }], albums: [{ name: '序' }],
  });
  expect(fixture).toEqual(summaryFixture());
});

it('follows Apple cursors and looks up only missing catalog songs', async () => {
  const fixture = summaryFixture();
  const fetchMock = vi.spyOn(globalThis, 'fetch')
    .mockImplementation(async () => Response.json({ data: [] }))
    .mockResolvedValueOnce(Response.json(fixture))
    .mockResolvedValueOnce(Response.json({ data: [{ type: 'songs', id: 'two' }] }))
    .mockResolvedValueOnce(Response.json({ data: [{ ...fixture.included![0], id: 'two' }] }));
  try {
    const data = await fetchMusicSummaries(session);
    expect(data.songs.map(song => song.rank)).toEqual([1, 2]);
    expect(data.songs[0].audioSeed).not.toBe(data.songs[1].audioSeed);
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: 'Bearer developer', 'Music-User-Token': 'user',
    });
    expect(fetchMock.mock.calls[2][0]).toBe('https://api.music.apple.com/v1/catalog/cn/songs?ids=two');
  } finally {
    fetchMock.mockRestore();
  }
});

it('never forwards tokens to other cursor origins', async () => {
  const fixture = summaryFixture();
  fixture.data[0].views!['top-songs']!.next = 'https://example.org/v1/me/next';
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(fixture));
  try {
    await expect(fetchMusicSummaries(session)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  } finally {
    fetchMock.mockRestore();
  }
});

it('loads MusicKit once and discards the in-memory session on clear and expiry', async () => {
  vi.useFakeTimers();
  const configure = vi.fn(async () => ({ authorize: async () => 'user', storefrontId: 'cn' }));
  const browser = { setTimeout, clearTimeout, MusicKit: undefined as unknown };
  const script = Object.assign(new EventTarget(), { src: '' });
  const append = vi.fn(() => {
    browser.MusicKit = { configure };
    script.dispatchEvent(new Event('load'));
  });
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    querySelector: () => null, createElement: () => script, head: { append },
  }));
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    Response.json({ token: 'developer', expiresIn: 43200 }));
  try {
    expect(await authorizeAppleMusic('/token')).toEqual(session);
    expect(script.src).toBe('https://js-cdn.music.apple.com/musickit/v3/musickit.js');
    expect(await authorizeAppleMusic('/token')).toEqual(session);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    clearInMemoryMusicTokens();
    await authorizeAppleMusic('/token');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(43200000);
    await authorizeAppleMusic('/token');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(append).toHaveBeenCalledTimes(1);
  } finally {
    clearInMemoryMusicTokens();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    fetchMock.mockRestore();
  }
});
