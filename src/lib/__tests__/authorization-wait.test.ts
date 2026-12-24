import { afterEach, expect, it, vi } from 'vitest';
import {
  authorizeAppleMusic,
  clearInMemoryMusicTokens,
  prepareMusicKit,
  rejectAppleSession,
  resetAfterConnectionFailure,
  tryRestoreAppleSession,
} from '../api/musickit';

afterEach(() => {
  clearInMemoryMusicTokens();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openLogin(storefrontId = 'tr') {
  vi.useFakeTimers();
  let complete!: (token: string) => void;
  let fail!: (error: Error) => void;
  const pending = new Promise<string>((resolve, reject) => { complete = resolve; fail = reject; });
  const instance = Object.assign(new EventTarget(), {
    authorize: vi.fn(() => pending),
    authorizationStatus: 0, musicUserToken: '', isAuthorized: false, storefrontId,
    unauthorize: vi.fn(async () => {
      instance.isAuthorized = false;
      instance.musicUserToken = '';
    }),
  });
  const storage = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => storage.set(key, value)),
    removeItem: (key: string) => storage.delete(key),
  };
  const browser = Object.assign(new EventTarget(), { MusicKit: { configure: () => instance }, localStorage });
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', page);
  vi.stubGlobal('fetch', async () => Response.json({ token: 'developer' }));
  await prepareMusicKit('/token');
  function visibility(hidden: boolean) {
    page.hidden = hidden;
    page.dispatchEvent(new Event('visibilitychange'));
  }
  function authorized(token = 'new-user') {
    Object.assign(instance, { isAuthorized: true, authorizationStatus: 3, musicUserToken: token });
  }
  const onWaiting = vi.fn();
  const onAuthMethod = vi.fn();
  const controller = new AbortController();
  const options = { onWaiting, onAuthMethod, signal: controller.signal };
  return { instance, localStorage, browser, visibility, authorized, complete, fail, options, controller };
}

it.each(['tr', 'us'])('resumes a confirmed %s session after a long verification without a popup callback', async storefront => {
  const { instance, options, visibility, authorized, fail, localStorage } = await openLogin(storefront);
  const login = authorizeAppleMusic('/token', options);
  expect(instance.authorize).toHaveBeenCalledOnce();
  visibility(true);
  await vi.advanceTimersByTimeAsync(300_000);
  expect(options.onWaiting).not.toHaveBeenCalled();
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  authorized();
  visibility(false);
  await vi.advanceTimersByTimeAsync(0);
  await expect(login).resolves.toEqual({ developerToken: 'developer', musicUserToken: 'new-user', storefront });
  expect(options.onAuthMethod).toHaveBeenCalledWith('interactive', { auth_page: 'hidden', auth_status: 'authorized' });
  expect(vi.getTimerCount()).toBe(0);
  fail(new Error('late cancellation'));
  await vi.advanceTimersByTimeAsync(90_000);
  expect(localStorage.setItem).toHaveBeenCalledOnce();
  expect(options.onAuthMethod).toHaveBeenCalledOnce();
  expect(options.onWaiting).not.toHaveBeenCalled();
});

it.each(['focus', 'pageshow', 'authorizationStatusDidChange'])('accepts a token published just after %s', async event => {
  const { browser, instance, options, authorized } = await openLogin();
  const login = authorizeAppleMusic('/token', options);
  instance.authorizationStatus = 3;
  const target = event === 'authorizationStatusDidChange' ? instance : browser;
  target.dispatchEvent(new Event(event));
  await vi.advanceTimersByTimeAsync(200);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  authorized();
  await vi.advanceTimersByTimeAsync(800);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'new-user' });
  expect(vi.getTimerCount()).toBe(0);
});

it('honors an explicit rejection before recovering a token from a concurrent status event', async () => {
  const { instance, options, authorized, fail, localStorage } = await openLogin();
  const denied = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('denied');
  authorized();
  instance.dispatchEvent(new Event('authorizationStatusDidChange'));
  fail(new Error('Access denied'));
  await denied;
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('only counts foreground time and never resets the deadline on duplicate resume events', async () => {
  const { browser, instance, options, visibility, localStorage } = await openLogin();
  const timeout = expect(authorizeAppleMusic('/token', options)).rejects.toMatchObject({
    failure: { auth_stage: 'authorize', auth_reason: 'timeout' },
  });
  await vi.advanceTimersByTimeAsync(10_000);
  browser.dispatchEvent(new Event('blur'));
  visibility(true);
  await vi.advanceTimersByTimeAsync(300_000);
  instance.authorizationStatus = 3;
  instance.musicUserToken = 'unconfirmed';
  visibility(false);
  await vi.advanceTimersByTimeAsync(4_999);
  expect(options.onWaiting).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(options.onWaiting.mock.calls).toEqual([[true]]);
  instance.musicUserToken = '  ';
  instance.isAuthorized = true;
  browser.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(74_999);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await timeout;
  expect(options.onWaiting.mock.calls).toEqual([[true], [false]]);
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps a way out if an embedded window blurs without a matching focus event', async () => {
  const { browser, options, controller } = await openLogin();
  const stopped = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('cancelled');
  browser.dispatchEvent(new Event('blur'));
  await vi.advanceTimersByTimeAsync(300_000);
  expect(options.onWaiting.mock.calls).toEqual([[true]]);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  controller.abort();
  await stopped;
  expect(vi.getTimerCount()).toBe(0);
});

it('lets a slow popup finish normally after offering to stop', async () => {
  const { options, complete } = await openLogin();
  const login = authorizeAppleMusic('/token', options);
  await vi.advanceTimersByTimeAsync(16_000);
  expect(options.onWaiting.mock.calls).toEqual([[true]]);
  complete('slow-user');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'slow-user' });
  expect(options.onWaiting.mock.calls).toEqual([[true], [false]]);
  expect(vi.getTimerCount()).toBe(0);
});

it('allows a gesture-driven retry and ignores a late callback from the stopped attempt', async () => {
  const { controller, instance, options, complete, localStorage, browser } = await openLogin();
  const stopped = authorizeAppleMusic('/token', options).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(15_000);
  controller.abort();
  const error = await stopped;
  expect(error).toMatchObject({ failure: { auth_stage: 'authorize', auth_reason: 'cancelled' } });
  resetAfterConnectionFailure(error);
  expect(options.onWaiting.mock.calls).toEqual([[true], [false]]);
  expect(vi.getTimerCount()).toBe(0);
  instance.authorize.mockResolvedValueOnce('retry');
  const retry = authorizeAppleMusic('/token');
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  await expect(retry).resolves.toMatchObject({ musicUserToken: 'retry' });
  complete('abandoned');
  browser.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(100_000);
  expect(localStorage.setItem).toHaveBeenCalledOnce();
  expect(options.onAuthMethod).toHaveBeenCalledOnce();
  await expect(tryRestoreAppleSession('/token')).resolves.toMatchObject({ musicUserToken: 'retry' });
  expect(vi.getTimerCount()).toBe(0);
});

it('ignores a cached credential on forced reauthorization', async () => {
  const { options, authorized, browser, complete } = await openLogin();
  authorized('old');
  const login = authorizeAppleMusic('/token', { ...options, forceReauth: true });
  browser.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(16_000);
  expect(options.onWaiting).toHaveBeenCalledWith(true);
  complete('fresh');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'fresh' });
});

it('never recovers a previously rejected credential on an SDK event', async () => {
  const { instance, authorized, options } = await openLogin();
  authorized('rejected');
  rejectAppleSession(await authorizeAppleMusic('/token'));
  const login = authorizeAppleMusic('/token', options);
  await vi.advanceTimersByTimeAsync(0);
  authorized('rejected');
  instance.dispatchEvent(new Event('authorizationStatusDidChange'));
  await vi.advanceTimersByTimeAsync(16_000);
  expect(options.onWaiting).toHaveBeenCalledWith(true);
  authorized();
  instance.dispatchEvent(new Event('authorizationStatusDidChange'));
  await vi.advanceTimersByTimeAsync(0);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'new-user' });
  expect(options.onAuthMethod).toHaveBeenLastCalledWith('reauth', expect.objectContaining({ auth_credential: 'different' }));
});

it('times out if MusicKit never finishes clearing a rejected credential', async () => {
  const { instance, authorized, options } = await openLogin();
  authorized('rejected');
  rejectAppleSession(await authorizeAppleMusic('/token'));
  instance.unauthorize.mockReturnValueOnce(new Promise(() => {}));
  const timeout = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('timeout');
  await vi.advanceTimersByTimeAsync(10_000);
  await timeout;
  expect(instance.authorize).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
