import { describe, expect, it, vi } from 'vitest';
import { fetchMusicSummaries, normalizeMusicSummaryResponse } from '../api/apple-music';
import { describeMusicKitError } from '../api/musickit';
import type { MusicSummaryResponse } from '../types';

describe('apple music live adapter resilience', () => {
  it('leaves a monthly-only response empty without following its cursors', async () => {
    const month: MusicSummaryResponse = {
      data: [{
        id: 'month', type: 'music-summaries', attributes: { period: 'month', year: 2025, month: 12 },
        views: { 'top-songs': { data: [{ id: 'one', type: 'songs' }], next: '/v1/me/month' } },
      }],
      included: [{
        id: 'one', type: 'songs',
        attributes: { name: 'Monthly', albumName: 'Album', artistName: 'Artist', durationInMillis: 1, genreNames: [], url: '' },
      }],
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(month));
    try {
      const dataset = await fetchMusicSummaries({ developerToken: 'dev', musicUserToken: 'user', storefront: 'cn' });
      expect(dataset).toMatchObject({ year: 2026, period: 'year', songs: [], albums: [], artists: [] });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('normalizes direct resource entries inside views without SongPeriodSummaries wrappers', () => {
    const directResponse = {
      data: [
        {
          id: 'year-2026',
          type: 'music-summaries',
          attributes: { period: 'year', year: 2026 },
          views: {
            'top-songs': {
              data: [
                {
                  id: 's-1',
                  type: 'songs',
                  attributes: {
                    name: 'Direct Track',
                    artistName: 'Direct Artist',
                    albumName: 'Direct Album',
                    releaseDate: '2026-03-01',
                    genreNames: ['Alternative'],
                    durationInMillis: 210000,
                    url: 'https://music.apple.com/cn/song/1',
                    artwork: { width: 1200, height: 1200, url: 'https://is1-ssl.mzstatic.com/a/{w}x{h}.{f}', bgColor: '223344' },
                  },
                },
              ],
            },
            'top-albums': {
              data: [
                {
                  id: 'al-1',
                  type: 'albums',
                  attributes: {
                    name: 'Direct Album',
                    artistName: 'Direct Artist',
                    releaseDate: '2026-03-01',
                    genreNames: ['Alternative'],
                    url: 'https://music.apple.com/cn/album/1',
                  },
                },
              ],
            },
            'top-artists': {
              data: [
                {
                  id: 'ar-1',
                  type: 'artists',
                  attributes: {
                    name: 'Direct Artist',
                    genreNames: ['Alternative'],
                    url: 'https://music.apple.com/cn/artist/1',
                  },
                },
              ],
            },
          },
        },
      ],
    } as unknown as MusicSummaryResponse;

    const dataset = normalizeMusicSummaryResponse(directResponse, {
      storefront: 'cn',
      expectedYear: 2026,
      source: 'apple-music',
    });

    expect(dataset.songs).toHaveLength(1);
    expect(dataset.songs[0].name).toBe('Direct Track');
    expect(dataset.albums).toHaveLength(1);
    expect(dataset.artists).toHaveLength(1);
  });

  it('falls back when include parameter returns 400 and hydrates missing songs, albums, and artists', async () => {
    const originalFetch = globalThis.fetch;
    const calledUrls: string[] = [];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('include=songs,albums,artists')) {
        return new Response(JSON.stringify({ errors: [{ title: 'Invalid Parameter', detail: 'include not supported' }] }), { status: 400 });
      }
      if (url.includes('/v1/me/music-summaries')) {
        return Response.json({
          data: [
            {
              id: 'year-2026',
              type: 'music-summaries',
              attributes: { period: 'year', year: 2026 },
              views: {
                'top-songs': { data: [{ id: 'ps-1', type: 'song-period-summaries', relationships: { song: { data: [{ id: '101', type: 'songs' }] } } }] },
                'top-albums': { data: [{ id: 'pa-1', type: 'album-period-summaries', relationships: { album: { data: [{ id: '201', type: 'albums' }] } } }] },
                'top-artists': { data: [{ id: 'par-1', type: 'artist-period-summaries', relationships: { artist: { data: [{ id: '301', type: 'artists' }] } } }] },
              },
            },
          ],
        });
      }
      if (url.includes('/v1/catalog/cn/songs?ids=101')) {
        return Response.json({
          data: [{ id: '101', type: 'songs', attributes: { name: 'Hydrated Song', artistName: 'A', albumName: 'B', releaseDate: '2026-01-01', genreNames: ['Jazz'], durationInMillis: 180000, url: 'https://music.apple.com/cn/song/101' } }],
        });
      }
      if (url.includes('/v1/catalog/cn/albums?ids=201')) {
        return Response.json({
          data: [{ id: '201', type: 'albums', attributes: { name: 'Hydrated Album', artistName: 'A', releaseDate: '2026-01-01', genreNames: ['Jazz'], url: 'https://music.apple.com/cn/album/201' } }],
        });
      }
      if (url.includes('/v1/catalog/cn/artists?ids=301')) {
        return Response.json({
          data: [{ id: '301', type: 'artists', attributes: { name: 'Hydrated Artist', genreNames: ['Jazz'], url: 'https://music.apple.com/cn/artist/301' } }],
        });
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    try {
      const dataset = await fetchMusicSummaries(
        { developerToken: 'dev-tok', musicUserToken: 'user-tok', storefront: 'cn' },
        2026,
      );
      expect(calledUrls.some((u) => u.includes('include=songs,albums,artists'))).toBe(true);
      expect(dataset.songs[0]?.name).toBe('Hydrated Song');
      expect(dataset.albums[0]?.name).toBe('Hydrated Album');
      expect(dataset.artists[0]?.name).toBe('Hydrated Artist');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('describes Error, string, and plain MusicKit error objects clearly', () => {
    expect(describeMusicKitError(new Error('Apple Music HTTP 401'))).toBe('Apple Music HTTP 401');
    expect(describeMusicKitError('AUTHORIZATION_ERROR')).toBe('AUTHORIZATION_ERROR');
    expect(describeMusicKitError({ errorCode: 'POPUP_BLOCKED', description: 'Window blocked' })).toBe(
      'POPUP_BLOCKED: Window blocked',
    );
  });
});
