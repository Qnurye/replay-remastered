import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalogAlbum, catalogBase, catalogSong } from '../api/apple-music';
import { landingSession, readSession, rememberCovers, sessionKey, sessionLifetime, writeSession } from '../api/saved-apple-session';
import { RIBBON_CELLS, ribbonArtwork, storedRibbon } from '../landing/ribbon-artwork';
import { REPORT_YEAR } from '../season';
import { parsePlayHistoryCsvText } from '../tier-b-csv';
import type { ReplayDataset } from '../types';

const image = (id: number) => 'https://is1-ssl.mzstatic.com/art/' + id + '/{w}x{h}bb.jpg';
const cover = (id: number) => ({ art: image(id), tone: '#123456' });

function entry(id: number, url = image(id)) {
  const attrs = {
    name: 'Track ' + id, artistName: 'Artist ' + id, albumName: 'Album ' + id,
    url: '', genreNames: [], durationInMillis: 123456,
    artwork: { url, bgColor: '123456', width: 1200, height: 1200 },
  };
  const base = catalogBase(String(id), id, attrs);
  return { album: catalogAlbum(base, attrs), song: catalogSong(base, attrs, String(id)) };
}

const annual: ReplayDataset = {
  source: 'apple-music', period: 'year', year: REPORT_YEAR, expectedYear: REPORT_YEAR,
  storefront: 'us', albums: [], songs: [], artists: [],
};

it('uses the album chart first and fills with distinct song covers at ribbon resolution', () => {
  const albums = [entry(4, image(4).replace('.jpg', '.{f}?tracking=1')).album, entry(2, '').album];
  const songs = [
    { ...entry(1).song, albumId: '4' }, entry(2).song,
    entry(3, image(4).replace('{w}x{h}', '1200x1200')).song, entry(5).song,
  ];
  expect(ribbonArtwork({ ...annual, albums, songs })).toEqual([cover(4), cover(2), cover(5)]);
});

it('caps the chart at the available slots and never substitutes demo artwork', () => {
  const albums = Array.from({ length: 60 }, (_, i) => entry(i).album);
  expect(ribbonArtwork({ ...annual, albums })).toEqual(Array.from({ length: RIBBON_CELLS }, (_, i) => cover(i)));
  expect(ribbonArtwork({ ...annual, source: 'demo', albums })).toEqual([]);
  expect(ribbonArtwork({ ...annual, songs: [entry(1, '').song, entry(2, 'https://example.org/album.jpg').song] })).toEqual([]);
});

it('uses generated sleeves for offline imports only until real covers are available', () => {
  const { dataset } = parsePlayHistoryCsvText([
    'Date Played,Play Duration Milliseconds,Track Description,Play Count',
    REPORT_YEAR + '0115,240000,Local artist - First,3',
    REPORT_YEAR + '0215,240000,Local artist - Second,1',
  ].join('\n'), 'Apple Music - Play History Daily Tracks.csv');
  const offline = ribbonArtwork(dataset);
  expect(offline).toHaveLength(2);
  expect(offline.every(item => item.art.startsWith('data:image/svg+xml'))).toBe(true);
  expect(storedRibbon(offline)).toEqual([]);
  expect(ribbonArtwork({ ...dataset, songs: [...dataset.songs, entry(5).song] })).toEqual([cover(5)]);
});

it('validates untrusted stored artwork and only keeps bounded Apple URLs and colors', () => {
  expect(storedRibbon({})).toEqual([]);
  expect(storedRibbon([
    null, {}, { art: 4, tone: '' }, { art: image(0), tone: {} },
    { ...cover(1), art: 'https://mzstatic.com.example.org/1.jpg' },
    { ...cover(2), art: 'https://user:pass@is1.mzstatic.com/2.jpg' },
    { ...cover(3), art: image(3) + '?secret#user', title: 'Private title' },
  ])).toEqual([cover(3)]);
  expect(storedRibbon(Array.from({ length: 60 }, (_, i) => cover(i)))).toHaveLength(RIBBON_CELLS);
});

describe('the saved Apple Music ribbon', () => {
  const user = { musicUserToken: 'first', storefront: 'us', savedAt: Date.now() - 5000 };
  const empty = { connected: false, covers: [] };

  function localStore() {
    const values = new Map<string, string>();
    vi.stubGlobal('window', { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } });
    return values;
  }

  afterEach(() => vi.unstubAllGlobals());

  it('upgrades existing sessions without extending them and clears covers on disconnect', () => {
    const store = localStore();
    writeSession(user);
    expect(landingSession()).toEqual({ connected: true, covers: [] });
    rememberCovers(user, [cover(1)]);
    expect(JSON.parse(store.get(sessionKey)!)).toEqual({ ...user, ribbon: [cover(1)] });
    expect(landingSession()).toEqual({ connected: true, covers: [cover(1)] });
    writeSession(null);
    rememberCovers(user, [cover(2)]);
    expect(landingSession()).toEqual(empty);
    expect(store.size).toBe(0);
  });

  it('ignores late responses from a previous account or storefront', () => {
    localStore();
    writeSession(user);
    rememberCovers(user, [cover(1)]);
    writeSession({ ...user, musicUserToken: 'next' });
    rememberCovers(user, [cover(2)]);
    rememberCovers({ storefront: 'jp', musicUserToken: 'next' }, [cover(3)]);
    expect(landingSession()).toEqual({ connected: true, covers: [] });
  });

  it('forgets rejected and expired sessions, including their artwork', () => {
    const store = localStore();
    writeSession({ ...user, ribbon: [cover(1)] });
    expect(readSession(new Set([user.musicUserToken]))).toBeUndefined();
    expect(store.size).toBe(0);
    writeSession({ ...user, savedAt: Date.now() - sessionLifetime, ribbon: [cover(2)] });
    expect(landingSession()).toEqual(empty);
    expect(store.size).toBe(0);
  });

  it('still opens the landing page with corrupt or blocked storage', () => {
    localStore().set(sessionKey, 'broken');
    expect(landingSession()).toEqual(empty);
    vi.stubGlobal('window', { get localStorage() { throw Error('blocked'); } });
    rememberCovers(user, [cover(1)]);
    expect(landingSession()).toEqual(empty);
  });
});
