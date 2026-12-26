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
  let resolveLogin!: (token: string) => void;
  let rejectLogin!: (error: unknown) => void;
  const complete = (token: string) => resolveLogin(token);
  const fail = (error: unknown) => rejectLogin(error);
  const instance = Object.assign(new EventTarget(), {
    authorize: vi.fn(() => new Promise<string>((resolve, reject) => {
      resolveLogin = resolve;
      rejectLogin = reject;
    })),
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
  function status(authorizationStatus: number) {
    instance.dispatchEvent(Object.assign(new Event('authorizationStatusDidChange'), { authorizationStatus }));
  }
  const onWaiting = vi.fn();
  const onAuthMethod = vi.fn();
  const controller = new AbortController();
  const options = { onWaiting, onAuthMethod, signal: controller.signal };
  return { instance, localStorage, browser, visibility, authorized, status, complete, fail, options, controller };
}

it.each(['apple-music-service-view', 'embedding-site'])('opens Apple Music from a tab named %s', async name => {
  const { instance, options, browser, localStorage } = await openLogin();
  const tab = Object.assign(browser, { name });
  instance.authorize.mockImplementation(async () => tab.name === 'apple-music-service-view' ? '' : 'new-user');
  const login = authorizeAppleMusic('/token', options);
  await vi.advanceTimersByTimeAsync(0);
  expect(tab.name).toBe(name === 'embedding-site' ? name : '');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'new-user' });
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(localStorage.setItem).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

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
  expect(options.onAuthMethod).toHaveBeenCalledWith('interactive', {
    auth_page: 'hidden', auth_status: 'authorized', auth_recovery: 'confirmed',
  });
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

it.each(['unauthorized', 'empty', 'authorization error'])('recovers a late confirmed token after returning with %s', async kind => {
  const { instance, visibility, options, fail, complete, authorized, localStorage } = await openLogin();
  const login = authorizeAppleMusic('/token', options);
  visibility(true);
  await vi.advanceTimersByTimeAsync(25_000);
  visibility(false);
  if (kind === 'empty') complete('');
  else fail(new Error(kind));
  await vi.advanceTimersByTimeAsync(1_200);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  expect(localStorage.setItem).not.toHaveBeenCalled();
  authorized();
  instance.dispatchEvent(new Event('authorizationStatusDidChange'));
  await vi.advanceTimersByTimeAsync(0);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'new-user' });
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(options.onAuthMethod).toHaveBeenCalledWith('interactive', {
    auth_page: 'hidden', auth_status: 'authorized', auth_recovery: 'late',
  });
  expect(localStorage.setItem).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('starts the confirmation window on return if MusicKit rejected while Safari was hidden', async () => {
  const { visibility, options, fail, authorized } = await openLogin();
  const login = authorizeAppleMusic('/token', options);
  visibility(true);
  fail(new Error('Unauthorized'));
  await vi.advanceTimersByTimeAsync(120_000);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  visibility(false);
  await vi.advanceTimersByTimeAsync(1_000);
  authorized();
  await vi.advanceTimersByTimeAsync(1_000);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'new-user' });
  expect(options.onAuthMethod).toHaveBeenCalledWith('interactive', expect.objectContaining({ auth_recovery: 'late' }));
  expect(vi.getTimerCount()).toBe(0);
});

const unauthorized = Object.assign(new Error('Unauthorized'), { name: 'AUTHORIZATION_ERROR' });

it.each(['unauthorized', 'authorization-error', 'missing-user-token', 'popup-closed'])(
  'retries %s three times and preserves the last failure', async reason => {
    const { instance, options, status, visibility, localStorage } = await openLogin();
    instance.musicUserToken = 'unconfirmed';
    instance.authorize.mockImplementation(async () => {
      if (reason === 'popup-closed') throw new Error('User closed the window');
      if (reason === 'unauthorized') status(0);
      else {
        visibility(true);
        visibility(false);
      }
      if (reason === 'missing-user-token') return '';
      throw reason === 'unauthorized' ? unauthorized : { errorCode: 'AUTHORIZATION_ERROR' };
    });
    const failure = expect(authorizeAppleMusic('/token', options)).rejects.toMatchObject({
      failure: { auth_stage: 'authorize', auth_reason: reason },
    });
    for (const attempt of [1, 2, 3, 4]) {
      await vi.advanceTimersByTimeAsync(1_999);
      expect(instance.authorize).toHaveBeenCalledTimes(attempt);
      expect(options.onAuthMethod).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
    }
    await failure;
    expect(instance.authorize).toHaveBeenCalledTimes(4);
    expect(options.onWaiting).not.toHaveBeenCalled();
    expect(options.onAuthMethod).toHaveBeenCalledOnce();
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  },
);

it('accepts a token on the last retry and writes one session', async () => {
  const { instance, options, localStorage, status } = await openLogin();
  for (let i = 0; i < 3; i++) instance.authorize.mockImplementationOnce(async () => {
    status(0);
    throw unauthorized;
  });
  instance.authorize.mockResolvedValueOnce('fresh');
  const login = authorizeAppleMusic('/token', options);
  await vi.advanceTimersByTimeAsync(6_000);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(instance.authorize).toHaveBeenCalledTimes(4);
  expect(localStorage.setItem).toHaveBeenCalledOnce();
  expect(options.onAuthMethod).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('waits for a visible page and a settled request before reopening Apple', async () => {
  const { instance, visibility, options, controller, browser, status, fail } = await openLogin();
  const cancelled = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('cancelled');
  status(0);
  for (const event of ['blur', 'focus', 'pageshow']) browser.dispatchEvent(new Event(event));
  await vi.advanceTimersByTimeAsync(10_000);
  expect(instance.authorize).toHaveBeenCalledOnce();
  visibility(true);
  fail(unauthorized);
  await vi.advanceTimersByTimeAsync(60_000);
  visibility(false);
  await vi.advanceTimersByTimeAsync(1_000);
  visibility(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(instance.authorize).toHaveBeenCalledOnce();
  visibility(false);
  await vi.advanceTimersByTimeAsync(2_000);
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  controller.abort();
  await cancelled;
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  [{ code: 'USER_CANCELLED' }, 'cancelled'],
  [new Error('Access denied'), 'denied'],
  [{ errorCode: 'POPUP_BLOCKED' }, 'popup-blocked'],
  [new TypeError('Failed to fetch'), 'network'],
  [{ status: 401, message: 'Unauthorized' }, 'http-401'],
  [{ status: 503, message: 'Unauthorized' }, 'http-5xx'],
  [{ errorCode: 'INVALID_DEVELOPER_TOKEN' }, 'invalid-token'],
] as const)('does not retry %j even when Apple resets its status', async (error, reason) => {
  const { instance, visibility, status, options, fail } = await openLogin();
  const failure = expect(authorizeAppleMusic('/token', options)).rejects.toMatchObject({
    failure: { auth_stage: 'authorize', auth_reason: reason },
  });
  visibility(true);
  visibility(false);
  status(0);
  fail(error);
  await failure;
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it.each([[1, 'denied'], [-1, 'unavailable'], [2, 'unauthorized'], [3, 'unauthorized']] as const)(
  'stops retrying when Apple returns status %i on the second attempt', async (value, reason) => {
    const { instance, options, status, fail } = await openLogin();
    instance.authorize.mockRejectedValueOnce(new Error('Popup closed'));
    const failure = expect(authorizeAppleMusic('/token', options)).rejects.toThrow(reason);
    await vi.advanceTimersByTimeAsync(2_000);
    status(value);
    status(0);
    fail(unauthorized);
    await vi.advanceTimersByTimeAsync(2_000);
    await failure;
    expect(instance.authorize).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  },
);

it.each([[1, 'denied'], [-1, 'unavailable'], [2, 'unauthorized'], [3, 'unauthorized']] as const)(
  'checks MusicKit status %i even when the status event is missing', async (value, reason) => {
    const { instance, options, visibility, fail } = await openLogin();
    const failure = expect(authorizeAppleMusic('/token', options)).rejects.toThrow(reason);
    visibility(true);
    visibility(false);
    fail(unauthorized);
    await vi.advanceTimersByTimeAsync(1_000);
    instance.authorizationStatus = value;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(instance.authorize).toHaveBeenCalledOnce();
    await failure;
    expect(vi.getTimerCount()).toBe(0);
  },
);

it('does not reopen Apple if the session changed during confirmation', async () => {
  const { instance, options, status, fail } = await openLogin();
  const changed = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('session-changed');
  status(0);
  fail(unauthorized);
  clearInMemoryMusicTokens();
  await vi.advanceTimersByTimeAsync(2_000);
  await changed;
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('offers a fresh gesture if an automatic retry stalls and ignores the old action', async () => {
  const { instance, options, status, fail, localStorage } = await openLogin();
  const userActivation = { isActive: true };
  vi.stubGlobal('navigator', { userActivation });
  const login = authorizeAppleMusic('/token', options);
  await vi.advanceTimersByTimeAsync(15_000);
  const stale = options.onWaiting.mock.calls[0][1];
  userActivation.isActive = false;
  status(0);
  fail(unauthorized);
  await vi.advanceTimersByTimeAsync(2_000);
  stale();
  expect(options.onWaiting.mock.calls.at(-1)).toEqual([false]);
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1_500);
  const resume = options.onWaiting.mock.calls.at(-1)![1];
  instance.authorize.mockResolvedValueOnce('fresh');
  userActivation.isActive = true;
  resume();
  resume();
  await expect(login).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(instance.authorize).toHaveBeenCalledTimes(3);
  expect(localStorage.setItem).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('handles a shared popup closing through the original call after a manual reopen', async () => {
  const { instance, options, fail, status } = await openLogin();
  const login = authorizeAppleMusic('/token', options);
  await vi.advanceTimersByTimeAsync(15_000);
  instance.authorize.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce('fresh');
  options.onWaiting.mock.calls[0][1]();
  status(0);
  fail(unauthorized);
  await vi.advanceTimersByTimeAsync(2_000);
  expect(instance.authorize).toHaveBeenCalledTimes(3);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(vi.getTimerCount()).toBe(0);
});

it('shares one foreground deadline across retries', async () => {
  const { instance, options, visibility, fail } = await openLogin();
  const timeout = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('timeout');
  await vi.advanceTimersByTimeAsync(40_000);
  visibility(true);
  fail(unauthorized);
  await vi.advanceTimersByTimeAsync(300_000);
  visibility(false);
  await vi.advanceTimersByTimeAsync(49_999);
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await timeout;
  expect(vi.getTimerCount()).toBe(0);
});

it.each([[1, 'denied'], [-1, 'unavailable']] as const)('never reuses credentials after MusicKit status %i', async (status, reason) => {
  const { instance, visibility, authorized, options, fail, localStorage } = await openLogin();
  const rejected = expect(authorizeAppleMusic('/token', options)).rejects.toThrow(reason);
  visibility(true);
  visibility(false);
  instance.authorizationStatus = status;
  instance.dispatchEvent(new Event('authorizationStatusDidChange'));
  instance.authorizationStatus = 0;
  instance.dispatchEvent(new Event('authorizationStatusDidChange'));
  fail(new Error('Unauthorized'));
  authorized();
  await rejected;
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('stops return recovery on cancellation and ignores subsequent SDK events', async () => {
  const { instance, visibility, controller, options, fail, authorized, localStorage } = await openLogin();
  const cancelled = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('cancelled');
  visibility(true);
  visibility(false);
  fail(new Error('Unauthorized'));
  await vi.advanceTimersByTimeAsync(200);
  controller.abort();
  await cancelled;
  authorized();
  instance.dispatchEvent(new Event('authorizationStatusDidChange'));
  await vi.advanceTimersByTimeAsync(2_000);
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('waits for a new gesture if setup consumed activation, then opens MusicKit in the click handler', async () => {
  const { instance, options, complete } = await openLogin();
  const userActivation = { isActive: false };
  vi.stubGlobal('navigator', { userActivation });
  const login = authorizeAppleMusic('/token', options);
  expect(instance.authorize).not.toHaveBeenCalled();
  const resume = options.onWaiting.mock.calls[0][1];
  userActivation.isActive = true;
  resume();
  expect(instance.authorize).toHaveBeenCalledOnce();
  resume();
  complete('new-user');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'new-user' });
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(options.onAuthMethod).toHaveBeenCalledWith('interactive', expect.objectContaining({ auth_activation: true, auth_prompt: 'activation' }));
  expect(vi.getTimerCount()).toBe(0);
});

it('offers an early Safari handoff only while the page has stayed in front', async () => {
  const { instance, options, controller } = await openLogin();
  vi.stubGlobal('navigator', { userAgent: 'iPhone AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1' });
  const cancelled = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('cancelled');
  await vi.advanceTimersByTimeAsync(3_999);
  expect(options.onWaiting).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(options.onWaiting).toHaveBeenCalledWith(true, expect.any(Function));
  await vi.advanceTimersByTimeAsync(15_000);
  expect(options.onWaiting).toHaveBeenCalledOnce();
  expect(instance.authorize).toHaveBeenCalledOnce();
  controller.abort();
  await cancelled;
  expect(vi.getTimerCount()).toBe(0);
});

it('never suggests reopening while Safari is on Apple or waiting for its confirmation', async () => {
  const { instance, options, visibility, complete } = await openLogin();
  vi.stubGlobal('navigator', { userAgent: 'iPhone AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1' });
  const login = authorizeAppleMusic('/token', options);
  await vi.advanceTimersByTimeAsync(150);
  visibility(true);
  await vi.advanceTimersByTimeAsync(45_000);
  visibility(false);
  await vi.advanceTimersByTimeAsync(4_000);
  expect(options.onWaiting).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(11_000);
  expect(options.onWaiting.mock.calls).toEqual([[true]]);
  complete('fresh');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('rejects an old gesture if the Apple session changed while waiting', async () => {
  const { instance, options } = await openLogin();
  vi.stubGlobal('navigator', { userActivation: { isActive: false } });
  const changed = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('session-changed');
  clearInMemoryMusicTokens();
  options.onWaiting.mock.calls[0][1]();
  await changed;
  expect(instance.authorize).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('offers a single direct retry when the page never left, ignoring the earlier response', async () => {
  const { instance, options, complete, localStorage } = await openLogin();
  const login = authorizeAppleMusic('/token', options);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(instance.authorize).toHaveBeenCalledOnce();
  let finish!: (value: string) => void;
  instance.authorize.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const resume = options.onWaiting.mock.calls[0][1];
  resume();
  resume();
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  complete('stale');
  await vi.advanceTimersByTimeAsync(15_000);
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(options.onWaiting.mock.calls.at(-1)).toEqual([true]);
  finish('fresh');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(options.onAuthMethod).toHaveBeenCalledWith('interactive', expect.objectContaining({ auth_prompt: 'stalled' }));
  expect(vi.getTimerCount()).toBe(0);
});

it('withdraws the reopen action as soon as the pending login leaves the page', async () => {
  const { instance, visibility, options, controller } = await openLogin();
  const cancelled = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('cancelled');
  await vi.advanceTimersByTimeAsync(15_000);
  const stale = options.onWaiting.mock.calls[0][1];
  visibility(true);
  visibility(false);
  stale();
  expect(options.onWaiting.mock.calls.at(-1)).toEqual([true]);
  controller.abort();
  await cancelled;
  stale();
  expect(instance.authorize).toHaveBeenCalledOnce();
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
  expect(options.onWaiting.mock.calls).toEqual([[true, expect.any(Function)]]);
  complete('slow-user');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'slow-user' });
  expect(options.onWaiting.mock.calls).toEqual([[true, expect.any(Function)], [false]]);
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
  expect(options.onWaiting.mock.calls).toEqual([[true, expect.any(Function)], [false]]);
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
  expect(options.onWaiting).toHaveBeenCalledWith(true, expect.any(Function));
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
  expect(options.onWaiting.mock.calls).toEqual([[true]]);
  expect(instance.authorize).toHaveBeenCalledOnce();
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
