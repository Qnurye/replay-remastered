import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildReplayReport } from '../analytics';
import { savedReplayForImport } from '../api/history-catalog';
import {
  AppleMusicHttpError,
  fetchMusicSummaries,
  isAppleMusicAuthError,
  normalizeMusicSummaryResponse,
  withSessionRecovery,
} from '../api/apple-music';
import { beginConnection } from '../metrics';
import {
  authorizeAppleMusic,
  clearInMemoryMusicTokens,
  describeMusicKitError,
  disconnectAppleMusic,
  hasSavedAppleSession,
  invalidateSavedAppleSession,
  prepareMusicKit,
  rejectAppleSession,
  resetAfterConnectionFailure,
  tryRestoreAppleSession,
} from '../api/musickit';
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
      const progress = vi.fn();
      const dataset = await fetchMusicSummaries(
        { developerToken: 'dev', musicUserToken: 'user', storefront: 'cn' }, 2026, undefined, progress,
      );
      expect(progress).not.toHaveBeenCalled();
      expect(dataset).toMatchObject({ year: 2026, period: 'year', songs: [], albums: [], artists: [] });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('normalizes direct resource entries inside views without SongPeriodSummaries wrappers', () => {
    const recording = {
      workName: 'Goldberg Variations, BWV 988', movementName: 'Aria', movementNumber: 1, movementCount: 32,
      audioTraits: ['lossless', 'hi-res-lossless'], isAppleDigitalMaster: false, contentRating: 'clean',
    };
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
                    ...recording,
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
                    recordLabel: 'Sony Classical',
                    editorialNotes: { short: 'Short note', standard: 'Full note' },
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
    expect(dataset.songs[0]).toMatchObject({ name: 'Direct Track', ...recording });
    expect(dataset.songs[0].artwork).toMatchObject({
      url: 'https://is1-ssl.mzstatic.com/a/1200x1200.jpg',
      urlTemplate: 'https://is1-ssl.mzstatic.com/a/{w}x{h}.{f}',
      isPlaceholder: false,
    });
    expect(dataset.albums).toHaveLength(1);
    expect(dataset.albums[0]).toMatchObject({ recordLabel: 'Sony Classical', editorialNotes: 'Short note' });
    expect(dataset.albums[0].artwork).toMatchObject({ hasSourceBg: false, isPlaceholder: true, url: expect.stringMatching(/^data:image\/svg\+xml,/) });
    expect(decodeURIComponent(dataset.albums[0].artwork.url)).not.toContain('Direct Album');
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
      const progress = vi.fn();
      const dataset = await fetchMusicSummaries(
        { developerToken: 'dev-tok', musicUserToken: 'user-tok', storefront: 'cn' },
        2026,
        undefined,
        progress,
      );
      expect(progress.mock.calls).toEqual([[{ stage: 'summary' }], [{ stage: 'tracks', hasPreviews: false }]]);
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

const key = 'replay-rewritten:apple-music-session:v1';
const session = { developerToken: 'dev', musicUserToken: 'user', storefront: 'cn' };

function musicKitBrowser(musicUserToken = '') {
  const storage = new Map<string, string>();
  const localStorage = {
    getItem: (name: string) => storage.get(name) ?? null,
    setItem: (name: string, value: string) => storage.set(name, value),
    removeItem: (name: string) => storage.delete(name),
  };
  const instance = {
    authorize: vi.fn(async (): Promise<string> => {
      if (instance.musicUserToken) return instance.musicUserToken;
      instance.isAuthorized = true;
      instance.musicUserToken = 'user';
      return instance.musicUserToken;
    }),
    unauthorize: vi.fn(async (): Promise<void> => {
      instance.musicUserToken = '';
      instance.isAuthorized = false;
    }),
    storefrontId: 'cn',
    musicUserToken,
    isAuthorized: Boolean(musicUserToken),
  };
  const configure = vi.fn(() => instance);
  vi.stubGlobal('window', { localStorage, MusicKit: { configure } });
  vi.stubGlobal('document', {});
  const fetchToken = vi.fn(async () => Response.json({ token: 'dev', expiresIn: 3600 }));
  vi.stubGlobal('fetch', fetchToken);
  return { localStorage, instance, configure, fetchToken };
}

afterEach(() => {
  clearInMemoryMusicTokens();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Apple Music session persistence', () => {
  it('restores a matching Replay during import after a reload without asking for authorization', async () => {
    const { localStorage, instance, configure, fetchToken } = musicKitBrowser();
    const { signal } = new AbortController();
    expect(await savedReplayForImport(2026, '/token', signal)).toBeUndefined();
    expect(fetchToken).not.toHaveBeenCalled();
    localStorage.setItem(key, JSON.stringify({ musicUserToken: 'user', storefront: 'cn', savedAt: Date.now() }));
    const track = {
      type: 'songs', id: '123', attributes: { name: 'Song', albumName: 'Record', artistName: 'One', genreNames: ['Jazz'] },
    };
    const annual = {
      type: 'music-summaries', id: 'year-2026', attributes: { year: 2026, period: 'year' },
      views: { 'top-songs': { data: [track] } },
    };
    const requests = vi.fn(async (url: string, _options: RequestInit) => {
      if (url === '/token') return fetchToken();
      const latest = new URL(url).searchParams.get('filter[year]') === 'latest';
      return Response.json({ data: latest ? [annual] : [] });
    });
    vi.stubGlobal('fetch', requests);
    expect(await savedReplayForImport(2026, '/token', signal)).toMatchObject({
      year: 2026, source: 'apple-music', songs: [{ id: '123' }],
    });
    expect(await savedReplayForImport(2025, '/token', signal)).toBeUndefined();
    for (const [url, options] of requests.mock.calls) {
      if (url === '/token') {
        expect(options.headers).toBeUndefined();
      } else {
        expect(new URL(url).origin).toBe('https://api.music.apple.com');
        expect(options.headers).toMatchObject({ 'Music-User-Token': 'user' });
      }
    }
    expect(configure).not.toHaveBeenCalled();
    expect(instance.authorize).not.toHaveBeenCalled();
  });

  it('bounds an unresponsive Replay request and cancels it when the import closes', async () => {
    vi.useFakeTimers();
    const { localStorage, instance, fetchToken } = musicKitBrowser();
    localStorage.setItem(key, JSON.stringify({ musicUserToken: 'user', storefront: 'cn', savedAt: Date.now() }));
    const signals: AbortSignal[] = [];
    vi.stubGlobal('fetch', (url: string, options: RequestInit) => {
      if (url === '/token') return fetchToken();
      const signal = options.signal!;
      signals.push(signal);
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    });
    const controller = new AbortController();
    const stalled = savedReplayForImport(2026, '/token', controller.signal);
    await vi.advanceTimersByTimeAsync(12000);
    expect(await stalled).toBeUndefined();
    const cancelled = savedReplayForImport(2026, '/token', controller.signal);
    await vi.advanceTimersByTimeAsync(1);
    controller.abort();
    expect(await cancelled).toBeUndefined();
    expect(signals.map(s => s.aborted)).toEqual([true, true]);
    expect(instance.authorize).not.toHaveBeenCalled();
  });

  it('stores only the user session and refreshes developer tokens without MusicKit after reload', async () => {
    vi.useFakeTimers();
    const { localStorage, instance, fetchToken } = musicKitBrowser();
    expect(hasSavedAppleSession()).toBe(false);
    expect(await authorizeAppleMusic()).toEqual(session);
    const stored = { musicUserToken: 'user', storefront: 'cn', savedAt: Date.now() };
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(stored);
    expect(instance.authorize).toHaveBeenCalledTimes(1);
    instance.authorize.mockClear();
    expect(await authorizeAppleMusic()).toEqual(session);
    expect(await tryRestoreAppleSession()).toEqual(session);
    expect(fetchToken).toHaveBeenCalledTimes(1);

    clearInMemoryMusicTokens();
    vi.stubGlobal('document', undefined);
    vi.advanceTimersByTime(3600000);
    expect(hasSavedAppleSession()).toBe(true);
    fetchToken.mockResolvedValueOnce(Response.json({ token: 'new' }));
    expect(await authorizeAppleMusic()).toEqual({ ...session, developerToken: 'new' });
    clearInMemoryMusicTokens();
    expect(await tryRestoreAppleSession()).toEqual(session);
    expect(fetchToken).toHaveBeenCalledTimes(3);
    expect(instance.authorize).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(stored);
  });

  it('refreshes short-lived developer tokens and scopes them to the requested endpoint', async () => {
    vi.useFakeTimers();
    const { fetchToken, instance } = musicKitBrowser();
    fetchToken.mockResolvedValueOnce(Response.json({ token: 'short', expiresIn: 60 }));
    expect(await authorizeAppleMusic('/first')).toMatchObject({ developerToken: 'short' });
    vi.advanceTimersByTime(60000);
    expect(await tryRestoreAppleSession('/first')).toEqual(session);
    fetchToken.mockResolvedValueOnce(Response.json({ token: 'other' }));
    expect(await authorizeAppleMusic('/second')).toEqual({ ...session, developerToken: 'other' });
    expect(fetchToken).toHaveBeenCalledTimes(3);
    expect(instance.authorize).toHaveBeenCalledTimes(1);
  });

  it('shares the developer token request during startup and honors source precedence', async () => {
    const { instance, localStorage, fetchToken } = musicKitBrowser('kit-user');
    localStorage.setItem(key, JSON.stringify({ musicUserToken: 'user', storefront: 'cn', savedAt: Date.now() }));
    const [, restored] = await Promise.all([prepareMusicKit(), tryRestoreAppleSession()]);
    expect(restored).toEqual(session);
    expect(fetchToken).toHaveBeenCalledTimes(1);
    expect(await tryRestoreAppleSession()).toEqual(session);

    clearInMemoryMusicTokens();
    await prepareMusicKit();
    expect(await authorizeAppleMusic()).toEqual(session);
    clearInMemoryMusicTokens();
    await prepareMusicKit();
    expect(await tryRestoreAppleSession()).toEqual({ ...session, musicUserToken: 'kit-user' });
    expect(instance.authorize).not.toHaveBeenCalled();
  });

  it('uses an authorized instance without prompting and honors a changed SDK token on demand', async () => {
    const { instance, configure, localStorage } = musicKitBrowser('kit-user');
    await prepareMusicKit();
    expect(hasSavedAppleSession()).toBe(true);
    expect(await authorizeAppleMusic()).toEqual({ ...session, musicUserToken: 'kit-user' });
    expect(instance.authorize).not.toHaveBeenCalled();
    instance.musicUserToken = 'user';
    const login = authorizeAppleMusic('/token', { forceReauth: true });
    expect(instance.authorize).toHaveBeenCalledTimes(1);
    expect(await login).toEqual(session);
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ musicUserToken: 'user' });
    expect(configure).toHaveBeenCalledTimes(1);
  });

  it('drops only the rejected saved session during an optional history lookup without prompting', async () => {
    const { instance } = musicKitBrowser('stale');
    await authorizeAppleMusic();
    const request = vi.fn(async () => new Response(null, { status: 403 }));
    vi.stubGlobal('fetch', request);
    const { signal } = new AbortController();
    await expect(savedReplayForImport(2026, '/token', signal)).resolves.toBeUndefined();
    await expect(savedReplayForImport(2026, '/token', signal)).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledOnce();
    expect(hasSavedAppleSession()).toBe(false);
    expect(instance.unauthorize).not.toHaveBeenCalled();
    expect(instance.authorize).not.toHaveBeenCalled();
  });

  it('never starts interactive sign-in on a reload if the saved session disappeared', async () => {
    const { instance, configure } = musicKitBrowser();
    await expect(authorizeAppleMusic('/token', { restoreOnly: true })).rejects.toThrow('session-changed');
    expect(configure).not.toHaveBeenCalled();
    expect(instance.authorize).not.toHaveBeenCalled();
    expect(instance.unauthorize).not.toHaveBeenCalled();
  });

  it.each([
    [400, 'http-4xx'], [404, 'http-4xx'], [429, 'http-429'], [500, 'http-5xx'],
    [502, 'http-5xx'], [503, 'http-5xx'], ['bad-json', 'invalid-response'], ['offline', 'network'],
  ] as const)('keeps the session and classifies a failed annual request (%s)', async (status, reason) => {
    const rejectSession = vi.fn();
    const request = vi.fn(async () => {
      if (status === 'offline') throw new TypeError('Failed to fetch');
      if (status === 'bad-json') return new Response('not-json');
      return Response.json({ errors: [{ detail: 'private details' }] }, { status });
    });
    vi.stubGlobal('fetch', request);
    const result = withSessionRecovery(session,
      (current, signal) => fetchMusicSummaries(current, 2026, vi.fn(), undefined, signal),
      rejectSession, vi.fn());
    await expect(result).rejects.toMatchObject({ failure: { auth_stage: 'apple-api', auth_reason: reason } });
    expect(request).toHaveBeenCalledTimes(status === 400 ? 2 : 1);
    expect(rejectSession).not.toHaveBeenCalled();
  });

  it.each([
    null, {}, { errors: [{ status: '403' }] }, { data: 'invalid' }, { data: [null] }, { data: [{}] },
    { data: [], errors: [{ status: '500' }] }, { data: [{ attributes: { period: 'year' }, views: [] }] },
    { data: [{ attributes: { period: 'year' }, views: { 'top-songs': {} } }] },
  ])('does not turn an invalid annual response into an empty year (%j)', async body => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(body)));
    await expect(fetchMusicSummaries(session)).rejects.toMatchObject({
      failure: { auth_stage: 'apple-api', auth_reason: 'invalid-response' },
    });
  });

  it('stops a stalled annual request without rejecting a valid session', async () => {
    vi.useFakeTimers();
    const rejectSession = vi.fn();
    const replace = vi.fn();
    const request = vi.fn<typeof fetch>((_, options) => new Promise((_, reject) => {
      options?.signal?.addEventListener('abort', () => reject(options.signal?.reason));
    }));
    vi.stubGlobal('fetch', request);
    const result = withSessionRecovery(session,
      (current, signal) => fetchMusicSummaries(current, 2026, undefined, undefined, signal),
      rejectSession, replace);
    const failure = expect(result).rejects.toMatchObject({ failure: { auth_stage: 'apple-api', auth_reason: 'timeout' } });
    await vi.advanceTimersByTimeAsync(45_000);
    await failure;
    expect(request).toHaveBeenCalledOnce();
    expect(rejectSession).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops the current API request on sign-out and ignores its late response', async () => {
    vi.useFakeTimers();
    const signOut = new AbortController();
    const rejectSession = vi.fn();
    const replace = vi.fn();
    const aborted = vi.fn();
    let respond!: () => void;
    const result = withSessionRecovery(session, (_, signal) => {
      signal.addEventListener('abort', aborted);
      return new Promise<void>(resolve => { respond = resolve; });
    }, rejectSession, replace, signOut.signal);
    signOut.abort();
    expect(aborted).toHaveBeenCalledOnce();
    respond();
    await expect(result).rejects.toBe(signOut.signal.reason);
    expect(rejectSession).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([401, 403])('does not resend the same credential after a %i and reconnects on a user gesture', async status => {
    const { instance } = musicKitBrowser('rejected-secret');
    const stale = await authorizeAppleMusic();
    const request = vi.fn().mockRejectedValue(new AppleMusicHttpError(status, ''));
    const retry = vi.fn();
    await expect(withSessionRecovery(stale, request, rejectAppleSession, retry)).rejects.toMatchObject({
      failure: { auth_stage: 'apple-api', auth_reason: 'http-' + status },
    });
    expect(request).toHaveBeenCalledOnce();
    expect(retry).not.toHaveBeenCalled();
    expect(instance.unauthorize).not.toHaveBeenCalled();
    const send = vi.fn();
    const connection = beginConnection(send);
    const renewed = await connection.measure('auth_ms', () =>
      authorizeAppleMusic('/token', { onAuthMethod: connection.onAuthMethod }));
    expect(renewed.musicUserToken).not.toBe(stale.musicUserToken);
    expect(instance.unauthorize).toHaveBeenCalledOnce();
    expect(instance.authorize).toHaveBeenCalledOnce();
    await connection.measure('fetch_ms', async () => true);
    connection.finish('success');
    expect(send.mock.calls[1][0]).toMatchObject({ auth_method: 'reauth', auth_credential: 'different', retry_result: 'succeeded' });
    expect(JSON.stringify(send.mock.calls)).not.toContain('secret');
  });

  it.each([true, false])('retries once with a different session and stops even if the replacement fails (success %s)', async success => {
    const { instance, localStorage } = musicKitBrowser('new');
    localStorage.setItem(key, JSON.stringify({ musicUserToken: 'old', storefront: 'cn', savedAt: Date.now() }));
    await prepareMusicKit();
    const original = await authorizeAppleMusic();
    const request = vi.fn(async ({ musicUserToken }: typeof original) => {
      if (musicUserToken === 'old' || !success) throw new AppleMusicHttpError(403, '');
      return 'report';
    });
    const send = vi.fn();
    const connection = beginConnection(send);
    const loading = withSessionRecovery(original, request, rejectAppleSession, connection.onReplacement);
    if (success) await expect(loading).resolves.toBe('report');
    else await expect(loading).rejects.toThrow('http-403');
    expect(request.mock.calls.map(([value]) => value.musicUserToken)).toEqual(['old', 'new']);
    expect(instance.authorize).not.toHaveBeenCalled();
    expect(hasSavedAppleSession()).toBe(success);
    connection.finish(success ? 'success' : 'auth-unavailable');
    expect(send.mock.calls[1][0]).toMatchObject({ auth_credential: 'different', auth_method: 'reauth' });
  });

  it.each([true, false])('blocks a rejected SDK token until explicit reconnect (isAuthorized %s)', async authorized => {
    const { instance, configure, localStorage } = musicKitBrowser('stale');
    const rejected = await authorizeAppleMusic();
    instance.isAuthorized = authorized;
    expect(rejectAppleSession(rejected)).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
    expect(hasSavedAppleSession()).toBe(false);
    expect(await tryRestoreAppleSession()).toBeNull();
    expect(instance.unauthorize).not.toHaveBeenCalled();
    expect(instance.authorize).not.toHaveBeenCalled();
    const login = authorizeAppleMusic();
    expect(instance.unauthorize).toHaveBeenCalledOnce();
    await expect(login).resolves.toEqual(session);
    expect(instance.authorize).toHaveBeenCalledOnce();
    expect(await tryRestoreAppleSession()).toEqual(session);
    expect(configure).toHaveBeenCalledTimes(1);
  });

  it('offers only a different authorized SDK session for a silent retry', async () => {
    const { instance, localStorage } = musicKitBrowser('kit-user');
    localStorage.setItem(key, JSON.stringify({ musicUserToken: 'old', storefront: 'cn', savedAt: Date.now() }));
    await prepareMusicKit();
    const original = await authorizeAppleMusic();
    const replacement = rejectAppleSession(original);
    expect(replacement).toEqual({ ...session, musicUserToken: 'kit-user' });
    expect(rejectAppleSession(original)).toBeNull();
    expect(await tryRestoreAppleSession()).toBe(replacement);
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ musicUserToken: 'kit-user' });
    instance.musicUserToken = 'old';
    expect(rejectAppleSession(replacement!)).toBeNull();
    resetAfterConnectionFailure(new AppleMusicHttpError(403, ''));
    await prepareMusicKit();
    expect(await tryRestoreAppleSession()).toBeNull();
    expect(instance.authorize).not.toHaveBeenCalled();
    expect(instance.unauthorize).not.toHaveBeenCalled();
  });

  it('does not reuse a rejected token if MusicKit keeps it or issues it again', async () => {
    const { instance, localStorage } = musicKitBrowser('user');
    rejectAppleSession(await authorizeAppleMusic());
    instance.unauthorize.mockResolvedValueOnce(undefined);
    await expect(authorizeAppleMusic()).rejects.toThrow('invalid-token');
    expect(instance.authorize).not.toHaveBeenCalled();
    await expect(authorizeAppleMusic()).rejects.toThrow('invalid-token');
    expect(instance.authorize).toHaveBeenCalledOnce();
    expect(localStorage.getItem(key)).toBeNull();
    expect(await tryRestoreAppleSession()).toBeNull();
  });

  it('preserves a newer saved token when an earlier request fails', async () => {
    const { instance, localStorage } = musicKitBrowser('stale');
    const rejected = await authorizeAppleMusic();
    localStorage.setItem(key, JSON.stringify({ musicUserToken: 'new', storefront: 'cn', savedAt: Date.now() }));
    expect(rejectAppleSession(rejected)).toBeNull();
    expect(await tryRestoreAppleSession()).toMatchObject({ musicUserToken: 'new' });
    expect(instance.unauthorize).not.toHaveBeenCalled();
  });

  it('does not open a popup if another session connects during SDK cleanup', async () => {
    const { instance } = musicKitBrowser('stale');
    rejectAppleSession(await authorizeAppleMusic());
    const reconnect = authorizeAppleMusic();
    instance.musicUserToken = 'new';
    instance.isAuthorized = true;
    const newer = await authorizeAppleMusic();
    await expect(reconnect).rejects.toThrow('session-changed');
    expect(await tryRestoreAppleSession()).toBe(newer);
    expect(instance.authorize).not.toHaveBeenCalled();
  });

  it('stops a pending reconnect as soon as disconnect starts', async () => {
    const { instance } = musicKitBrowser('stale');
    rejectAppleSession(await authorizeAppleMusic());
    const reconnect = authorizeAppleMusic();
    const disconnect = disconnectAppleMusic();
    await expect(reconnect).rejects.toThrow('session-changed');
    await disconnect;
    expect(instance.authorize).not.toHaveBeenCalled();
    expect(hasSavedAppleSession()).toBe(false);
  });

  it.each([true, false])('disconnects and clears credentials even when unauthorize fails (%s)', async fails => {
    const { instance, localStorage } = musicKitBrowser('kit-user');
    if (fails) instance.unauthorize.mockRejectedValueOnce(new Error('offline'));
    await authorizeAppleMusic();
    await disconnectAppleMusic();
    expect(instance.unauthorize).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(key)).toBeNull();
    expect(hasSavedAppleSession()).toBe(false);
    expect(await tryRestoreAppleSession()).toBeNull();
  });

  it('ignores unavailable, invalid or expired storage and never opens a popup during restoration', async () => {
    expect(await tryRestoreAppleSession()).toBeNull();
    const { localStorage, instance, fetchToken } = musicKitBrowser();
    for (const value of [
      '{',
      JSON.stringify({ musicUserToken: '', storefront: 'cn', savedAt: Date.now() }),
      JSON.stringify({ musicUserToken: 'user', storefront: 'cn', savedAt: Date.now() - 30 * 86400000 }),
    ]) {
      localStorage.setItem(key, value);
      expect(hasSavedAppleSession()).toBe(false);
      expect(await tryRestoreAppleSession()).toBeNull();
    }
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
    expect(await tryRestoreAppleSession()).toBeNull();
    expect(instance.authorize).not.toHaveBeenCalled();
    expect(fetchToken).not.toHaveBeenCalled();
    expect(await authorizeAppleMusic()).toEqual(session);
    expect(await authorizeAppleMusic()).toEqual(session);
    expect(instance.authorize).toHaveBeenCalledTimes(1);
    await disconnectAppleMusic();
  });

  it('retains a saved user after token service errors and ignores a pending restoration after logout', async () => {
    const { fetchToken, instance } = musicKitBrowser();
    await authorizeAppleMusic();
    clearInMemoryMusicTokens();
    fetchToken.mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect(await tryRestoreAppleSession()).toBeNull();
    expect(hasSavedAppleSession()).toBe(true);
    const pending = tryRestoreAppleSession('/other');
    invalidateSavedAppleSession();
    expect(await pending).toBeNull();
    expect(hasSavedAppleSession()).toBe(false);
    expect(instance.authorize).toHaveBeenCalledTimes(1);
  });
});

function song(id: string, name: string, artistName = 'Artist') {
  return {
    id, type: 'songs',
    attributes: {
      name, artistName, albumName: 'Album', url: 'track/' + id,
      artwork: { url: 'cover/{w}x{h}.{f}', width: 500, height: 500 },
    },
  };
}

function annual(year: number, songs: unknown[]) {
  return {
    id: String(year), type: 'music-summaries', attributes: { year, period: 'year' },
    views: { 'top-songs': { data: songs } },
  };
}

function month(id: string, attributes: Record<string, unknown>) {
  return {
    id, type: 'music-summaries', attributes: { period: 'month', ...attributes },
    views: {
      'top-songs': { data: [
        { type: 'songs', id: 'runner-up', attributes: { rank: 2 } },
        { type: 'songs', id: 'monthly', attributes: { rank: 1 } },
      ] },
      'top-artists': { data: [{ type: 'artists', id: 'artist' }] },
    },
  };
}

function mockApple(handler: (url: URL) => Response) {
  const requests: URL[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input);
    requests.push(url);
    return handler(url);
  });
  return requests;
}

const chart = annual(2025, [song('one', 'First Track'), song('two', 'Second')]);

function rankedSong(rank: number, id = String(100 + rank)) {
  return {
    id: 'summary-' + rank, type: 'song-period-summaries', attributes: { rank },
    relationships: { song: { data: [{ id, type: 'songs' }] } },
  };
}

describe('Replay chart gaps', () => {
  it('reuses exact song details from the same year without treating period IDs or other resource types as songs', async () => {
    const tracks = [
      rankedSong(1),
      { id: '102', type: 'song-period-summaries', attributes: { rank: 2 } },
      { ...rankedSong(3), relationships: { song: { data: [{ type: 'albums', id: '103' }] } } },
      song('104', 'Fourth'),
    ];
    const current = month('2026-01', { year: 2026, month: 1 });
    const monthly = { ...current, views: { 'top-songs': { data: [song('101', 'First')] } } };
    const requests = mockApple(({ searchParams }) => {
      if (searchParams.get('filter[year]') === 'latest') return Response.json({
        data: [annual(2026, tracks), monthly], included: [song('102', 'Unrelated'), song('103', 'Other')],
      });
      return Response.json({ data: [] });
    });
    const dataset = await fetchMusicSummaries(session);
    expect(dataset.songs.map(({ name, rank }) => [name, rank])).toEqual([['First', 1], ['Fourth', 4]]);
    expect(dataset.unavailableSongs).toEqual([{ rank: 2 }, { rank: 3 }]);
    expect(requests.filter(url => url.pathname.includes('/catalog/') && !url.searchParams.has('relate'))).toEqual([]);
  });

  it.each([401, 403, 429])('does not retry a refused catalog request (%i) in a different region', async status => {
    const requests = mockApple(({ pathname, searchParams }) => {
      if (searchParams.get('filter[year]') === 'latest') return Response.json({
        data: [annual(2026, [rankedSong(1), song('102', 'Second')])],
      });
      if (pathname.includes('/catalog/')) return new Response(null, { status });
      return Response.json({ data: [] });
    });
    const dataset = await fetchMusicSummaries(session, 2026, vi.fn());
    expect(dataset.unavailableSongs).toEqual([{ rank: 1, id: '101' }]);
    expect(requests.filter(url => url.pathname.includes('/catalog/') && !url.searchParams.has('relate'))).toHaveLength(1);
  });

  it('retains exact matches and aborts stalled equivalent lookups within the recovery budget', async () => {
    vi.useFakeTimers();
    let lookup: AbortSignal | null | undefined;
    vi.stubGlobal('fetch', async (input: string, options: RequestInit) => {
      const { pathname, searchParams } = new URL(input);
      if (searchParams.get('filter[year]') === 'latest') return Response.json({
        data: [annual(2026, [rankedSong(1), rankedSong(2), song('103', 'Third')])],
      });
      if (pathname === '/v1/catalog/us/songs') return Response.json({ data: [song('101', 'First')] });
      if (searchParams.has('filter[equivalents]')) {
        lookup = options.signal;
        return new Promise(() => {});
      }
      if (pathname.includes('/catalog/') && !searchParams.has('relate')) return new Response(null, { status: 404 });
      return Response.json({ data: [] });
    });
    const pending = fetchMusicSummaries(session, 2026, vi.fn());
    await vi.advanceTimersByTimeAsync(3000);
    const dataset = await pending;
    expect(lookup?.aborted).toBe(true);
    expect(dataset.songs.map(song => song.rank)).toEqual([1, 3]);
    expect(dataset.unavailableSongs).toEqual([{ rank: 2, id: '102' }]);
  });

  it('recovers missing titles by catalog ID and unique equivalents, retaining the original ranks and signal IDs', async () => {
    const chart = annual(2026, [rankedSong(4), rankedSong(2), rankedSong(1), rankedSong(3)]);
    const calls: Array<[string, string | null, string | null]> = [];
    vi.stubGlobal('fetch', async (input: string, options: RequestInit) => {
      const { pathname, searchParams } = new URL(input);
      if (searchParams.get('filter[year]') === 'latest') return Response.json({
        data: [chart], included: [song('104', 'Fourth'), { id: '101', type: 'songs', attributes: {} }],
      });
      if (pathname === '/v1/me/ratings/songs') return Response.json({ data: [{ id: '102', attributes: { value: 1 } }] });
      if (!pathname.startsWith('/v1/catalog/') || searchParams.has('relate')) return Response.json({ data: [] });
      const equivalents = searchParams.get('filter[equivalents]');
      calls.push([pathname, equivalents ?? searchParams.get('ids'), new Headers(options.headers).get('Music-User-Token')]);
      if (equivalents) return Response.json({
        data: [song('999', 'Unrelated'), song('502', 'Second')],
        meta: { filters: { equivalents: { '102': [{ type: 'songs', id: '502' }] } } },
      });
      if (pathname === '/v1/catalog/us/songs') return Response.json({ data: [song('101', 'First')] });
      return Response.json({ data: [song('103', 'Third')] });
    });
    const dataset = await fetchMusicSummaries(session);
    expect(dataset.songs.map(({ id, name, rank }) => [id, name, rank])).toEqual([
      ['101', 'First', 1], ['102', 'Second', 2], ['103', 'Third', 3], ['104', 'Fourth', 4],
    ]);
    expect(dataset.songs[1].catalogMatch).toEqual({ id: '502', by: 'equivalent' });
    expect(dataset.extended?.songSignals['102']).toMatchObject({ rating: 1 });
    expect(dataset.extended?.multiYear?.at(-1)?.topSongName).toBe('First');
    expect(calls).toEqual([
      ['/v1/catalog/cn/songs', '101,102,103', session.musicUserToken],
      ['/v1/catalog/us/songs', '101,102', null],
      ['/v1/catalog/cn/songs', '102', null],
    ]);
    expect(buildReplayReport(dataset).portrait.mix.missingRanks).toBeUndefined();
  });

  it('keeps unresolved places out of the total and never promotes lower ranks into the top ten', async () => {
    const available = [4, 6, 10, 11, 14, 15, 16, 17, 18, 19];
    const tracks = Array.from({ length: 19 }, (_, index) => rankedSong(index + 1));
    const included = available.map(rank => {
      const track = song(String(100 + rank), 'Track ' + rank);
      return { ...track, attributes: { ...track.attributes, durationInMillis: 180000 } };
    });
    mockApple(({ searchParams }) => {
      if (searchParams.get('filter[year]') === 'latest') return Response.json({ data: [annual(2026, tracks)], included });
      if (searchParams.has('filter[equivalents]')) return Response.json({
        data: [song('201', 'Candidate'), song('202', 'Other')],
        meta: { filters: { equivalents: { '101': [{ id: '201', type: 'songs' }, { id: '202', type: 'songs' }] } } },
      });
      return Response.json({ data: [] });
    });
    const dataset = await fetchMusicSummaries(session);
    expect(dataset.songs.map(track => track.rank)).toEqual(available);
    for (const locale of ['zh', 'en'] as const) {
      const report = buildReplayReport(dataset, undefined, locale);
      expect(report.topSong.rank).toBe(4);
      expect(report.topSongs.map(song => song.rank)).toEqual([4, 6, 10]);
      expect(report.portrait.mix).toMatchObject({
        ranks: [4, 6, 10], missingRanks: [1, 2, 3, 5, 7, 8, 9], totalSeconds: null, longest: null,
      });
      expect(report.portrait.lead.tripleFirst).toBe(false);
      expect(report.topSong.judgment).toContain('4');
      expect(report.portrait.cues['share-poster']?.line).toContain('4');
      expect(dataset.extended?.multiYear?.at(-1)?.topSongName).toBeUndefined();
    }
  });
});

describe('Apple Music extended summaries', () => {
  it('combines independent annual charts in year order and reuses the previous chart', async () => {
    const requests = mockApple(({ searchParams }) => {
      const year = searchParams.get('filter[year]');
      if (year === 'latest') return Response.json({ data: [chart] });
      if (year === '2023') throw new Error('unavailable');
      if (year === '2024') return Response.json({ data: [annual(2024, [song('prior', 'Returning')])] });
      if (year === '2022') {
        const oldest = annual(2022, [{ type: 'songs', id: 'old' }, song('undated', 'Undated'), song('another', 'Another')]);
        return Response.json({
          data: [{
            ...oldest,
            views: { ...oldest.views, 'top-artists': { data: [{ id: 'artist', type: 'artists', attributes: { name: 'Soloist' } }] } },
          }],
          included: [
            { id: 'old', type: 'songs', attributes: { name: 'Old', releaseDate: '1999-03-01' } },
            { id: 'another', type: 'songs', attributes: { name: 'Another', releaseDate: '2010' } },
          ],
        });
      }
      return new Response(null, { status: 404 });
    });
    const { extended } = await fetchMusicSummaries(session);
    expect(extended?.multiYear).toMatchObject([
      { year: 2022, topSongName: 'Old', topArtistName: 'Soloist', songCount: 3, averageYear: 2004.5 },
      { year: 2024, topSongName: 'Returning', songCount: 1, averageYear: null },
      { year: 2025, topSongName: 'First Track', songCount: 2, averageYear: null },
    ]);
    expect(extended?.previousYear?.topSongIds).toEqual(['prior']);
    expect(extended?.recentlyAdded).toEqual([]);
    for (const year of ['2022', '2023', '2024']) {
      const matches = requests.filter(url => url.searchParams.get('filter[year]') === year);
      expect(matches).toHaveLength(1);
      expect(matches[0].searchParams.get('views')).toBe('top-artists,top-albums,top-songs');
    }
  });

  it('maps the first six named library additions and matches songs and albums on separate charts', async () => {
    const dateAdded = '2025-09-01T00:00:00Z';
    const album = {
      id: 'lp', type: 'albums', attributes: {
        name: 'Second', artistName: 'Artist', recordLabel: '4AD', editorialNotes: { short: '', standard: 'Long note' },
      },
    };
    mockApple(({ pathname, searchParams }) => {
      if (searchParams.get('filter[year]') === 'latest') return Response.json({
        data: [{ ...chart, views: { ...chart.views, 'top-albums': { data: [album] } } }],
      });
      if (pathname === '/v1/me/library/recently-added' && searchParams.get('limit') === '12') {
        return Response.json({ data: [
          { id: 'missing', type: 'library-albums' },
          { id: 'local', type: 'library-songs', attributes: {
            ...song('two', 'Renamed').attributes, playParams: { catalogId: 'two' }, dateAdded,
          } },
          { ...album, type: 'library-albums', id: 'local-lp', attributes: { name: ' Ｓecond ', artistName: 'ARTIST' } },
          { ...song('different', 'Second'), type: 'library-songs' },
          { ...album, type: 'library-albums', id: 'other', attributes: { name: 'First Track', artistName: 'Artist' } },
          ...Array.from({ length: 6 }, (_, i) => song(String(i), 'New ' + i)),
        ] });
      }
      if (searchParams.get('filter[year]') === '2023') return Response.json({ data: [annual(2023, [])] });
      if (searchParams.has('filter[year]')) return Response.json({ data: [chart] });
      return Response.json({ data: [] });
    });
    const { extended, albums } = await fetchMusicSummaries(session);
    expect(albums[0]).toMatchObject({ recordLabel: '4AD', editorialNotes: 'Long note' });
    expect(extended?.multiYear?.map(item => item.year)).toEqual([2025]);
    expect(extended?.previousYear).toBeUndefined();
    expect(extended?.recentlyAdded).toMatchObject([
      { id: 'local', name: 'Renamed', artistName: 'Artist', dateAdded, artwork: { url: 'cover/1200x1200.jpg' }, inAnnualRank: 2 },
      { id: 'local-lp', inAnnualRank: 1 }, { id: 'different', inAnnualRank: 2 }, { id: 'other', inAnnualRank: null },
      { id: '0', inAnnualRank: null }, { id: '1', inAnnualRank: null },
    ]);
  });

  it.each([401, 403])('propagates primary HTTP %i as a recoverable authentication error', async status => {
    const requests = mockApple(url => new Response(null, {
      status: url.searchParams.has('include') && status === 403 ? 400 : status,
    }));
    const error = await fetchMusicSummaries(session).catch(error => error);
    expect(error).toBeInstanceOf(AppleMusicHttpError);
    expect(error.status).toBe(status);
    expect(isAppleMusicAuthError(error)).toBe(true);
    expect(isAppleMusicAuthError(new AppleMusicHttpError(404, ''))).toBe(false);
    expect(requests).toHaveLength(status === 403 ? 2 : 1);
  });

  it('hydrates monthly and prior charts, merges signals and matches rotation by catalog ID or title', async () => {
    const previous = annual(2024, [{
      type: 'song-period-summaries', id: 'wrapper',
      relationships: { song: { data: [{ id: 'prior', type: 'songs' }] } },
    }, { id: 'unavailable', type: 'songs' }]);
    const requests = mockApple(({ pathname, searchParams }) => {
      const year = searchParams.get('filter[year]');
      const ids = searchParams.get('ids');
      if (year === 'latest') return Response.json({ data: [chart] });
      if (year === '2025') return Response.json({ data: [
        month('2025-11', { year: 2025 }),
        month('jan', { startDate: '2025-01-01' }),
        month('other', { year: 2024, month: 9 }),
        month('bad', { year: 2025, month: 13 }),
      ] });
      if (year === '2024') {
        if (searchParams.has('include')) return new Response(null, { status: 400 });
        return Response.json({ data: [{
          ...previous,
          views: {
            ...previous.views,
            'top-artists': { data: [{ type: 'artists', id: 'past' }] },
            'top-albums': { data: [{ type: 'albums', id: 'record' }] },
          },
        }] });
      }
      if (pathname === '/v1/me/ratings/songs') return Response.json({ data: [
        { id: 'one', attributes: { value: 1 } }, { id: 'two', attributes: { value: -1 } },
      ] });
      if (pathname === '/v1/catalog/cn/songs') {
        if (searchParams.get('relate') === 'library') return Response.json({ data: [
          { id: 'one', type: 'songs', relationships: { library: { data: [{ id: 'lib' }] } } },
          { id: 'two', type: 'songs' },
        ] });
        if (ids === 'monthly') return Response.json({ data: [song('monthly', 'Highlight')] });
        if (ids === 'prior,unavailable') return Response.json({ data: [song('prior', ' Ｆirst  Track ')] });
      }
      if (pathname === '/v1/catalog/cn/artists') return Response.json({ data: [
        { id: ids, type: 'artists', attributes: {
          name: ids === 'past' ? 'Prior Artist' : 'Soloist',
          artwork: { url: 'portrait/{w}x{h}.jpg' }, url: 'https://music.apple.com/cn/artist/123',
        } },
      ] });
      if (pathname === '/v1/catalog/cn/albums') return Response.json({ data: [
        { id: 'record', type: 'albums', attributes: { name: ' LP  One ', artistName: ' Artist' } },
      ] });
      if (pathname === '/v1/me/recent/played/tracks' && searchParams.get('limit') === '25') {
        return Response.json({ data: [
          { type: 'albums', id: 'album', attributes: { name: 'Album', artistName: 'Artist' } },
          song('two', 'Updated Title'),
          { ...song('library', ' FIRST   track ', 'artist'), type: 'library-songs' },
        ] });
      }
      if (pathname === '/v1/me/history/heavy-rotation' && searchParams.get('limit') === '10') {
        return Response.json({ data: [song('duplicate', 'First Track'), song('new', 'New')] });
      }
      return new Response(null, { status: 404 });
    });

    const dataset = await fetchMusicSummaries(session, 2026);
    expect(dataset.year).toBe(2025);
    expect(dataset.extended).toMatchObject({
      monthly: [1, 11].map(month => ({
        month,
        topSong: { id: 'monthly', name: 'Highlight', artwork: { url: 'cover/1200x1200.jpg' } },
        topArtist: {
          id: 'artist', name: 'Soloist', artwork: { url: 'portrait/1200x1200.jpg' },
          appleMusicUrl: 'https://music.apple.com/cn/artist/123',
        },
      })),
      previousYear: {
        year: 2024, topSongIds: ['prior', 'unavailable'], topSongKeys: ['first track::artist'],
        topArtistNames: ['Prior Artist'], topAlbumKeys: ['lp one::artist'],
        topSongName: ' Ｆirst  Track ', topArtistName: 'Prior Artist',
      },
      ratingsAvailable: true,
      libraryAvailable: true,
      songSignals: { one: { rating: 1, inLibrary: true }, two: { rating: -1, inLibrary: false } },
      recentRotation: [
        { id: 'two', inAnnualRank: 2, artwork: { url: 'cover/1200x1200.jpg' } },
        { id: 'library', inAnnualRank: 1 },
        { id: 'new', inAnnualRank: null },
      ],
    });
    expect(requests.filter(url => url.searchParams.get('filter[year]') === '2024')).toHaveLength(2);
  });

  it('reads the first album of each monthly chart and leaves months without that rank empty', async () => {
    const albumMonth = (index: number, data: unknown[]) => ({
      id: '2025-' + index, type: 'music-summaries', attributes: { period: 'month', year: 2025, month: index },
      views: { 'top-albums': { data } },
    });
    const requests = mockApple(({ pathname, searchParams }) => {
      if (searchParams.get('filter[year]') === 'latest') return Response.json({ data: [
        chart,
        albumMonth(1, [{ type: 'albums', id: '22', attributes: { rank: 2 } }, { type: 'albums', id: '11', attributes: { rank: 1 } }]),
        albumMonth(2, [{ type: 'albums', id: '22', attributes: { rank: 2 } }]),
        albumMonth(3, [{ type: 'albums', id: '33', attributes: { rank: 1 } }]),
      ] });
      if (pathname === '/v1/catalog/cn/albums') return Response.json({ data: [
        { id: '11', type: 'albums', attributes: {
          name: 'Winner', artistName: 'Band', url: 'https://music.apple.com/cn/album/11', artwork: { url: 'sleeve/{w}x{h}.jpg' },
        } },
        { id: '22', type: 'albums', attributes: { name: 'Runner-up', artistName: 'Band' } },
      ] });
      return Response.json({ data: [] });
    });
    const { extended } = await fetchMusicSummaries(session);
    expect(extended?.monthly.map(entry => [entry.month, entry.topAlbum?.name])).toEqual([[1, 'Winner'], [2, undefined], [3, undefined]]);
    expect(extended?.monthly[0].topAlbum).toMatchObject({
      id: '11', artistName: 'Band', appleMusicUrl: 'https://music.apple.com/cn/album/11', artwork: { url: 'sleeve/1200x1200.jpg' },
    });
    expect(requests.filter(url => url.pathname === '/v1/catalog/cn/albums')).toHaveLength(1);
  });

  it('keeps primary months, library and recent plays through independent secondary failures', async () => {
    const requests = mockApple(({ pathname, searchParams }) => {
      if (searchParams.get('filter[year]') === 'latest') return Response.json({
        data: [chart, month('march', { year: 2025, month: 3 })],
        included: [song('monthly', 'March')],
      });
      if (pathname === '/v1/me/ratings/songs') return new Response(null, { status: 403 });
      if (searchParams.has('relate')) return Response.json({ data: [{ id: 'one', type: 'songs' }] });
      if (pathname === '/v1/me/history/heavy-rotation') throw new Error('offline');
      if (pathname === '/v1/me/recent/played/tracks') return Response.json({ data: [song('one', 'First Track')] });
      return new Response(null, { status: 404 });
    });
    const dataset = await fetchMusicSummaries(session);
    expect(dataset.songs.map(track => track.id)).toEqual(['one', 'two']);
    expect(dataset.extended).toMatchObject({
      monthly: [{ month: 3, topSong: { name: 'March' } }],
      ratingsAvailable: false,
      libraryAvailable: true,
      songSignals: { one: { inLibrary: false } },
      recentRotation: [{ id: 'one', inAnnualRank: 1 }],
    });
    expect(dataset.extended?.previousYear).toBeUndefined();
    expect(requests.some(url => url.searchParams.get('filter[year]') === '2025')).toBe(false);
  });

  it('fills previews the summary left out from the library lookup without another request or replacing its own', async () => {
    const own = song('two', 'Second');
    const summary = annual(2025, [
      song('one', 'First Track'),
      { ...own, attributes: { ...own.attributes, previews: [{ url: 'summary-preview' }] } },
      song('three', 'Third'),
    ]);
    const requests = mockApple(({ searchParams }) => {
      if (searchParams.get('filter[year]') === 'latest') return Response.json({ data: [summary] });
      if (searchParams.has('relate')) return Response.json({ data: [
        { id: 'one', type: 'songs', attributes: { name: 'First Track', previews: [{ url: 'catalog-one' }] } },
        { id: 'two', type: 'songs', attributes: { name: 'Second', previews: [{ url: 'catalog-two' }] } },
        { id: 'three', type: 'songs', attributes: { name: 'Third' } },
        { id: 'other', type: 'songs', attributes: { name: 'Other', previews: [{ url: 'catalog-other' }] } },
      ] });
      return new Response(null, { status: 404 });
    });
    const { songs } = await fetchMusicSummaries(session);
    expect(songs.map(track => track.previewUrl)).toEqual(['catalog-one', 'summary-preview', undefined]);
    expect(requests.filter(url => url.pathname === '/v1/catalog/cn/songs')).toHaveLength(1);
  });

  it('continues past 100 songs, batches 50 IDs and distinguishes empty ratings from empty library responses', async () => {
    const songs = Array.from({ length: 101 }, (_, index) => song(String(index), 'Song ' + index));
    const requests = mockApple(({ pathname, searchParams }) => {
      if (searchParams.get('filter[year]') === 'latest') {
        const first = annual(2025, songs.slice(0, 100));
        return Response.json({ data: [{ ...first, views: { 'top-songs': { ...first.views['top-songs'], next: '/v1/me/more' } } }] });
      }
      if (pathname === '/v1/me/more') return Response.json({ data: songs.slice(100), next: '/v1/me/more' });
      if (pathname === '/v1/me/ratings/songs' && searchParams.get('ids')?.startsWith('0,')) {
        return new Response(null, { status: 403 });
      }
      if (pathname === '/v1/me/history/heavy-rotation') return Response.json({ data: songs.slice(0, 10) });
      return Response.json({ data: [] });
    });
    const dataset = await fetchMusicSummaries(session);
    expect(dataset.songs).toHaveLength(101);
    expect(requests.filter(url => url.pathname === '/v1/me/more')).toHaveLength(1);
    expect(dataset.extended).toMatchObject({ ratingsAvailable: true, libraryAvailable: false, songSignals: {} });
    expect(dataset.extended?.recentRotation).toHaveLength(6);
    for (const path of ['/v1/me/ratings/songs', '/v1/catalog/cn/songs']) {
      const batches = requests.filter(url => url.pathname === path).map(url => url.searchParams.get('ids')!.split(','));
      expect(batches.map(batch => batch.length)).toEqual([50, 50, 1]);
      expect(batches.flat()).toEqual(songs.map(track => track.id));
    }
  });
});
