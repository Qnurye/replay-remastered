import { afterEach, expect, it, vi } from 'vitest';
import {
  authorizeAppleMusic,
  clearInMemoryMusicTokens,
  hasSavedAppleSession,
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
    auth_page: 'hidden', auth_status: 'authorized', auth_status_source: 'snapshot', auth_recovery: 'confirmed',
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
    auth_page: 'hidden', auth_status: 'authorized', auth_status_source: 'snapshot', auth_recovery: 'late',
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
  'waits for a late token after %s without opening another window', async reason => {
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
    await vi.advanceTimersByTimeAsync(1_999);
    expect(instance.authorize).toHaveBeenCalledOnce();
    expect(options.onAuthMethod).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await failure;
    await vi.advanceTimersByTimeAsync(90_000);
    expect(instance.authorize).toHaveBeenCalledOnce();
    expect(options.onWaiting).not.toHaveBeenCalled();
    expect(options.onAuthMethod).toHaveBeenCalledOnce();
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  },
);

it('retries only on a new user action after confirmation expires', async () => {
  const { instance, options, localStorage, status, fail } = await openLogin();
  const failure = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('unauthorized');
  status(0);
  fail(unauthorized);
  await vi.advanceTimersByTimeAsync(2_000);
  await failure;
  expect(instance.authorize).toHaveBeenCalledOnce();
  instance.authorize.mockResolvedValueOnce('fresh');
  await expect(authorizeAppleMusic('/token', options)).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(localStorage.setItem).toHaveBeenCalledOnce();
  expect(options.onAuthMethod).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('allows a full confirmation period on return, even if the page was hidden twice', async () => {
  const { instance, visibility, options, browser, status, fail } = await openLogin();
  const failure = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('unauthorized');
  status(0);
  for (const event of ['blur', 'focus', 'pageshow']) browser.dispatchEvent(new Event(event));
  await vi.advanceTimersByTimeAsync(10_000);
  visibility(true);
  fail(unauthorized);
  await vi.advanceTimersByTimeAsync(60_000);
  visibility(false);
  await vi.advanceTimersByTimeAsync(1_000);
  visibility(true);
  await vi.advanceTimersByTimeAsync(60_000);
  visibility(false);
  await vi.advanceTimersByTimeAsync(1_999);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await failure;
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  [{ code: 'USER_CANCELLED' }, 'aborted'],
  [new Error('Access denied'), 'access-denied'],
  [{ errorCode: 'POPUP_BLOCKED' }, 'popup-blocked'],
  [new TypeError('Failed to fetch'), 'network'],
  [{ status: 401, message: 'Unauthorized' }, 'http-401'],
  [{ status: 503, message: 'Unauthorized' }, 'http-5xx'],
  [{ errorCode: 'INVALID_DEVELOPER_TOKEN' }, 'invalid-developer-token'],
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
  'respects status %i on the next user-initiated attempt', async (value, reason) => {
    const { instance, options, status, fail } = await openLogin();
    instance.authorize.mockRejectedValueOnce(new Error('Popup closed'));
    const closed = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('popup-closed');
    await vi.advanceTimersByTimeAsync(2_000);
    await closed;
    const failure = expect(authorizeAppleMusic('/token', options)).rejects.toThrow(reason);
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

it('withdraws a stalled gesture when confirmation fails', async () => {
  const { instance, options, status, fail } = await openLogin();
  const failure = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('unauthorized');
  await vi.advanceTimersByTimeAsync(15_000);
  const stale = options.onWaiting.mock.calls[0][0].proceed;
  status(0);
  fail(unauthorized);
  await vi.advanceTimersByTimeAsync(2_000);
  await failure;
  stale();
  expect(options.onWaiting.mock.calls.at(-1)).toEqual([undefined]);
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('ignores the first request failing after a manual handoff', async () => {
  const { instance, options, fail, status } = await openLogin();
  const login = authorizeAppleMusic('/token', options);
  await vi.advanceTimersByTimeAsync(15_000);
  let finish!: (token: string) => void;
  instance.authorize.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  options.onWaiting.mock.calls[0][0].proceed();
  status(0);
  fail(unauthorized);
  await vi.advanceTimersByTimeAsync(3_000);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  finish('fresh');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(vi.getTimerCount()).toBe(0);
});

it('shares the foreground deadline across a manual handoff', async () => {
  const { instance, options, visibility } = await openLogin();
  const timeout = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('timeout');
  await vi.advanceTimersByTimeAsync(40_000);
  options.onWaiting.mock.calls[0][0].proceed();
  visibility(true);
  await vi.advanceTimersByTimeAsync(300_000);
  visibility(false);
  await vi.advanceTimersByTimeAsync(49_999);
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await timeout;
  expect(vi.getTimerCount()).toBe(0);
});

it.each([-1, 1])('does not use a status left over from before sign-in (%i)', async value => {
  const { instance, options, fail } = await openLogin();
  instance.authorizationStatus = value;
  const failure = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('unauthorized');
  fail(unauthorized);
  await vi.advanceTimersByTimeAsync(2_000);
  await failure;
  expect(options.onAuthMethod.mock.calls[0][1].auth_status).toBeUndefined();
});

it.each([-1, 1, 2, 3])('isolates stale status %i and a late token from the stopped request', async value => {
  const { controller, status, browser, authorized, options, instance, localStorage, fail } = await openLogin();
  const first = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('cancelled');
  controller.abort();
  await first;
  let finish!: (token: string) => void;
  instance.authorize.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const retry = authorizeAppleMusic('/token', { onAuthMethod: options.onAuthMethod });
  status(value);
  if (value > 1) authorized('stale');
  fail(unauthorized);
  browser.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(3_000);
  expect(localStorage.setItem).not.toHaveBeenCalled();
  finish('fresh');
  await expect(retry).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(options.onAuthMethod.mock.calls[1][1].auth_status).toBeUndefined();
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
  const resume = options.onWaiting.mock.calls[0][0].proceed;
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
  expect(options.onWaiting).toHaveBeenCalledWith({ kind: 'open', proceed: expect.any(Function) });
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
  expect(options.onWaiting.mock.calls).toEqual([[{ kind: 'pending' }]]);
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
  options.onWaiting.mock.calls[0][0].proceed();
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
  const resume = options.onWaiting.mock.calls[0][0].proceed;
  resume();
  resume();
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  complete('stale');
  await vi.advanceTimersByTimeAsync(15_000);
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(options.onWaiting.mock.calls.at(-1)).toEqual([{ kind: 'pending' }]);
  finish('fresh');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(options.onAuthMethod).toHaveBeenCalledWith('interactive', expect.objectContaining({ auth_prompt: 'stalled' }));
  expect(vi.getTimerCount()).toBe(0);
});

it('withdraws the reopen action as soon as the pending login leaves the page', async () => {
  const { instance, visibility, options, controller } = await openLogin();
  const cancelled = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('cancelled');
  await vi.advanceTimersByTimeAsync(15_000);
  const stale = options.onWaiting.mock.calls[0][0].proceed;
  visibility(true);
  visibility(false);
  stale();
  expect(options.onWaiting.mock.calls.at(-1)).toEqual([{ kind: 'pending' }]);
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
  expect(options.onWaiting.mock.calls).toEqual([[{ kind: 'pending' }]]);
  instance.musicUserToken = '  ';
  instance.isAuthorized = true;
  browser.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(74_999);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await timeout;
  expect(options.onWaiting.mock.calls).toEqual([[{ kind: 'pending' }], [undefined]]);
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps a way out if an embedded window blurs without a matching focus event', async () => {
  const { browser, options, controller } = await openLogin();
  const stopped = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('cancelled');
  browser.dispatchEvent(new Event('blur'));
  await vi.advanceTimersByTimeAsync(300_000);
  expect(options.onWaiting.mock.calls).toEqual([[{ kind: 'pending' }]]);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  controller.abort();
  await stopped;
  expect(vi.getTimerCount()).toBe(0);
});

it('lets a slow popup finish normally after offering to stop', async () => {
  const { options, complete } = await openLogin();
  const login = authorizeAppleMusic('/token', options);
  await vi.advanceTimersByTimeAsync(16_000);
  expect(options.onWaiting.mock.calls).toEqual([[{ kind: 'open', proceed: expect.any(Function) }]]);
  complete('slow-user');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'slow-user' });
  expect(options.onWaiting.mock.calls).toEqual([[{ kind: 'open', proceed: expect.any(Function) }], [undefined]]);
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
  expect(options.onWaiting.mock.calls).toEqual([[{ kind: 'open', proceed: expect.any(Function) }], [undefined]]);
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
  expect(options.onWaiting).toHaveBeenCalledWith({ kind: 'open', proceed: expect.any(Function) });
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
  expect(options.onWaiting.mock.calls).toEqual([[{ kind: 'verifying' }]]);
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

const safariAgent = 'iPhone AppleWebKit/605.1.15 Version/27.3 Mobile Safari/604.1';
const popupName = 'apple-music-service-view';
const loginUrl = 'https://authorize.music.apple.com/woa?a=demo&referrer=https%3A%2F%2Freplay.test%2F';
const popupFeatures = 'height=650,width=650,left=0,top=0';

async function openSafariLogin() {
  const login = await openLogin();
  const { browser, instance, status, fail } = login;
  const userActivation = { isActive: true };
  vi.stubGlobal('navigator', { userAgent: safariAgent, userActivation });
  const tabs: { name: string; closed: boolean; location: { href: string; replace: ReturnType<typeof vi.fn> }; focus: () => void; close: ReturnType<typeof vi.fn> }[] = [];
  const nativeOpen = vi.fn((url: string, target: string, _features?: string) => {
    const name = target === '_blank' ? '' : target;
    const named = name ? tabs.find(tab => tab.name === name) : undefined;
    if (named && !named.closed) {
      named.location.href = url;
      named.focus();
      return named;
    }
    if (!userActivation.isActive || named) return null;
    userActivation.isActive = false;
    const tab = { name, closed: false, location: { href: url, replace: vi.fn() }, focus: vi.fn(), close: vi.fn(() => { tab.closed = true; }) };
    tabs.push(tab);
    return tab;
  });
  const safari = Object.assign(browser, { open: nativeOpen });
  const pending = instance.authorize.getMockImplementation()!;
  instance.authorize.mockImplementation(() => {
    safari.open(loginUrl, popupName, popupFeatures);
    return pending();
  });
  function tap(action: () => void) {
    userActivation.isActive = true;
    action();
  }
  function closeTab() {
    tabs.at(-1)!.closed = true;
    status(0);
    fail(unauthorized);
  }
  return { ...login, safari, nativeOpen, tabs, userActivation, tap, closeTab };
}

it.each([safariAgent, 'Macintosh Version/27.3 Safari/605.1.15', 'Chrome/140.0'])(
  'opens a fresh Apple window only on user retry in %s', async userAgent => {
    const { instance, options, nativeOpen, safari, tabs, userActivation, closeTab, complete, localStorage } = await openSafariLogin();
    vi.stubGlobal('navigator', { userAgent, userActivation });
    const closed = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('popup-closed');
    closeTab();
    userActivation.isActive = true;
    await vi.advanceTimersByTimeAsync(2_000);
    await closed;
    expect(instance.authorize).toHaveBeenCalledOnce();
    expect(options.onWaiting).not.toHaveBeenCalled();
    const retry = authorizeAppleMusic('/token', options);
    expect(tabs).toHaveLength(2);
    expect(nativeOpen.mock.calls).toEqual(Array(2).fill([loginUrl, '_blank', popupFeatures]));
    expect(nativeOpen.mock.contexts).toEqual([safari, safari]);
    expect(safari.open).toBe(nativeOpen);
    complete('fresh');
    await expect(retry).resolves.toMatchObject({ musicUserToken: 'fresh' });
    expect(localStorage.setItem).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  },
);

it('offers another tap at once and reports a blocked popup if that tap is blocked too', async () => {
  const { instance, options, nativeOpen, tap } = await openSafariLogin();
  nativeOpen.mockReturnValue(null);
  const failure = expect(authorizeAppleMusic('/token', options)).rejects.toMatchObject({
    failure: { auth_stage: 'authorize', auth_reason: 'popup-blocked' },
  });
  expect(options.onWaiting.mock.calls).toEqual([[{ kind: 'open', proceed: expect.any(Function) }]]);
  tap(options.onWaiting.mock.calls[0][0].proceed);
  await vi.advanceTimersByTimeAsync(0);
  await failure;
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(options.onWaiting.mock.calls.at(-1)).toEqual([undefined]);
  expect(vi.getTimerCount()).toBe(0);
});

it('drops a blocked login action after cancellation', async () => {
  const { instance, options, nativeOpen, tabs, tap, controller } = await openSafariLogin();
  nativeOpen.mockReturnValueOnce(null);
  const cancelled = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('cancelled');
  const stale = options.onWaiting.mock.calls[0][0].proceed;
  controller.abort();
  await cancelled;
  tap(stale);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(tabs).toHaveLength(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('focuses an active login tab without interrupting it and closes it on cancellation', async () => {
  const { options, controller, instance, tabs, tap, userActivation, complete } = await openSafariLogin();
  const cancelled = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('cancelled');
  await vi.advanceTimersByTimeAsync(4_000);
  tabs[0].location.href = 'https://idmsa.apple.com/';
  tap(options.onWaiting.mock.calls[0][0].proceed);
  expect(tabs[0].location.href).toBe('https://idmsa.apple.com/');
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(tabs[0].focus).toHaveBeenCalledOnce();
  controller.abort();
  await cancelled;
  expect(options.onAuthMethod).toHaveBeenCalledWith('interactive', expect.objectContaining({ auth_prompt: 'focus' }));
  expect(tabs[0].close).toHaveBeenCalledOnce();
  expect(tabs[0].closed).toBe(true);
  userActivation.isActive = true;
  const retry = authorizeAppleMusic('/token');
  expect(tabs[0].location.href).toBe('https://idmsa.apple.com/');
  expect(tabs[0].focus).toHaveBeenCalledOnce();
  expect(tabs).toHaveLength(2);
  complete('fresh');
  await expect(retry).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(vi.getTimerCount()).toBe(0);
});

it('reloads the captured Apple page once without starting an overlapping authorization', async () => {
  const { instance, options, visibility, tabs, tap, complete, localStorage } = await openSafariLogin();
  const login = authorizeAppleMusic('/token', options);
  const tab = tabs[0];
  tab.location.href = 'https://idmsa.apple.com/';
  visibility(true);
  await vi.advanceTimersByTimeAsync(300_000);
  visibility(false);
  await vi.advanceTimersByTimeAsync(3_999);
  expect(options.onWaiting).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  const reload = options.onWaiting.mock.calls[0][0];
  expect(reload.kind).toBe('reload');
  expect(tab.location.replace).not.toHaveBeenCalled();
  tap(reload.proceed);
  tap(reload.proceed);
  expect(tab.location.replace).toHaveBeenCalledExactlyOnceWith(loginUrl);
  expect(tab.focus).toHaveBeenCalledOnce();
  expect(tab.close).not.toHaveBeenCalled();
  visibility(true);
  visibility(false);
  await vi.advanceTimersByTimeAsync(16_000);
  expect(options.onWaiting).toHaveBeenLastCalledWith({ kind: 'pending' });
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(localStorage.setItem).not.toHaveBeenCalled();
  complete('verified');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'verified', storefront: 'tr' });
  expect(options.onAuthMethod).toHaveBeenCalledWith('interactive', expect.objectContaining({ auth_prompt: 'reload' }));
  expect(tab.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('leaves the original login usable if the browser blocks a reload', async () => {
  const { instance, options, visibility, tabs, tap, complete } = await openSafariLogin();
  const login = authorizeAppleMusic('/token', options);
  visibility(true);
  visibility(false);
  await vi.advanceTimersByTimeAsync(4_000);
  tabs[0].location.replace.mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
  tap(options.onWaiting.mock.calls[0][0].proceed);
  await vi.advanceTimersByTimeAsync(16_000);
  expect(options.onWaiting).toHaveBeenLastCalledWith({ kind: 'manual' });
  expect(tabs[0].close).not.toHaveBeenCalled();
  expect(instance.authorize).toHaveBeenCalledOnce();
  complete('verified');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'verified' });
  expect(vi.getTimerCount()).toBe(0);
});

it('ignores a stale reload after the tab closes and gives a late approval time to arrive', async () => {
  const { instance, options, visibility, tabs, tap, complete } = await openSafariLogin();
  const login = authorizeAppleMusic('/token', options);
  visibility(true);
  visibility(false);
  await vi.advanceTimersByTimeAsync(4_000);
  const reload = options.onWaiting.mock.calls[0][0].proceed;
  tabs[0].closed = true;
  tap(reload);
  await vi.advanceTimersByTimeAsync(1_900);
  complete('late');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'late' });
  expect(tabs[0].location.replace).not.toHaveBeenCalled();
  expect(tabs[0].close).not.toHaveBeenCalled();
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('uses a confirmed login without reloading the tab when the user taps reload', async () => {
  const { instance, options, visibility, tabs, tap, authorized } = await openSafariLogin();
  const login = authorizeAppleMusic('/token', options);
  visibility(true);
  visibility(false);
  await vi.advanceTimersByTimeAsync(4_000);
  authorized('confirmed');
  tap(options.onWaiting.mock.calls[0][0].proceed);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'confirmed' });
  expect(tabs[0].location.replace).not.toHaveBeenCalled();
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(tabs[0].close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('withdraws a reload on Apple approval and waits for account verification before closing the tab', async () => {
  const { browser, instance, options, visibility, tabs, tap, authorized, complete, localStorage } = await openSafariLogin();
  const login = authorizeAppleMusic('/token', options);
  visibility(true);
  visibility(false);
  await vi.advanceTimersByTimeAsync(4_000);
  const reload = options.onWaiting.mock.calls[0][0].proceed;
  browser.dispatchEvent(Object.assign(new Event('message'), {
    source: tabs[0], origin: 'https://authorize.music.apple.com', data: { method: 'authorize' },
  }));
  authorized('provisional');
  tap(reload);
  expect(tabs[0].location.replace).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(16_000);
  expect(options.onWaiting).toHaveBeenLastCalledWith({ kind: 'verifying' });
  expect(tabs[0].close).not.toHaveBeenCalled();
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(localStorage.setItem).not.toHaveBeenCalled();
  complete('verified');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'verified' });
  expect(tabs[0].close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

async function cancelDuringAccountCheck() {
  const state = await openSafariLogin();
  const { browser, controller, options, instance, tabs, authorized, visibility } = state;
  instance.storefrontId = 'us';
  const login = authorizeAppleMusic('/token', options).catch(error => error);
  visibility(true);
  browser.dispatchEvent(Object.assign(new Event('message'), {
    source: tabs[0], origin: 'https://authorize.music.apple.com', data: { method: 'authorize' },
  }));
  authorized('provisional');
  visibility(false);
  await vi.advanceTimersByTimeAsync(4_000);
  expect(options.onWaiting).toHaveBeenLastCalledWith({ kind: 'verifying' });
  controller.abort();
  const error = await login;
  expect(error).toMatchObject({ failure: { auth_reason: 'cancelled' } });
  resetAfterConnectionFailure(error);
  return state;
}

it('rejoins an account check on retry without restoring the provisional US storefront', async () => {
  const { instance, localStorage, complete, options } = await cancelDuringAccountCheck();
  expect(hasSavedAppleSession()).toBe(false);
  await expect(tryRestoreAppleSession('/token')).resolves.toBeNull();
  const onAuthMethod = vi.fn();
  const retry = authorizeAppleMusic('/token', { onWaiting: options.onWaiting, onAuthMethod });
  await vi.advanceTimersByTimeAsync(1_500);
  expect(options.onWaiting).toHaveBeenLastCalledWith({ kind: 'verifying' });
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(instance.authorize).toHaveBeenCalledOnce();
  instance.storefrontId = 'tr';
  complete('provisional');
  await expect(retry).resolves.toMatchObject({ musicUserToken: 'provisional', storefront: 'tr' });
  expect(onAuthMethod).toHaveBeenCalledExactlyOnceWith('restored');
  expect(options.onWaiting).toHaveBeenLastCalledWith(undefined);
  expect(localStorage.setItem).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps a cancelled account check out of storage until the next explicit connection', async () => {
  const { complete, instance, localStorage } = await cancelDuringAccountCheck();
  instance.storefrontId = 'tr';
  complete('provisional');
  await vi.advanceTimersByTimeAsync(30_000);
  expect(localStorage.setItem).not.toHaveBeenCalled();
  await expect(authorizeAppleMusic('/token')).resolves.toMatchObject({ storefront: 'tr' });
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(localStorage.setItem).toHaveBeenCalledOnce();
});

it('rejects an account check for a different credential without overwriting the current session', async () => {
  const { authorized, complete, localStorage } = await cancelDuringAccountCheck();
  const failure = expect(authorizeAppleMusic('/token')).rejects.toThrow('session-changed');
  authorized('new-user');
  complete('provisional');
  await failure;
  expect(localStorage.setItem).not.toHaveBeenCalled();
});

it.each(['cancelled', 'account-info', 'session-changed', 'timeout'])(
  'never saves a login when the resumed account check ends in %s', async reason => {
    const { instance, fail, complete, localStorage } = await cancelDuringAccountCheck();
    const controller = new AbortController();
    const failure = expect(authorizeAppleMusic('/token', { signal: controller.signal })).rejects.toThrow(reason);
    if (reason === 'cancelled') controller.abort();
    if (reason === 'account-info') fail('Storefront Country Code error.');
    if (reason === 'session-changed') {
      clearInMemoryMusicTokens();
      complete('provisional');
    }
    if (reason === 'timeout') await vi.advanceTimersByTimeAsync(15_000);
    await failure;
    complete('provisional');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(instance.authorize).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  },
);

it.each([
  ['another target', safariAgent, [loginUrl, '_self', popupFeatures]],
  ['another path', safariAgent, ['https://authorize.music.apple.com/upsell?a=demo', popupName, popupFeatures]],
  ['a longer path', safariAgent, ['https://authorize.music.apple.com/woah?a=demo', popupName]],
  ['a lookalike host', safariAgent, ['https://authorize.music.apple.com.example/woa?a=demo', popupName]],
  ['plain HTTP', safariAgent, ['http://authorize.music.apple.com/woa?a=demo', popupName]],
  ['no arguments', safariAgent, []],
])('forwards an open with %s untouched', async (_, userAgent, args) => {
  const { browser, instance, options } = await openLogin();
  vi.stubGlobal('navigator', { userAgent });
  const nativeOpen = vi.fn((..._args: string[]) => null);
  const safari = Object.assign(browser, { open: nativeOpen });
  const receiver = {};
  instance.authorize.mockImplementation(async () => {
    expect(Reflect.apply(safari.open, receiver, args)).toBeNull();
    return 'new-user';
  });
  await expect(authorizeAppleMusic('/token', options)).resolves.toMatchObject({ musicUserToken: 'new-user' });
  expect(nativeOpen.mock.calls).toEqual([args]);
  expect(nativeOpen.mock.contexts[0]).toBe(receiver);
  expect(options.onWaiting).not.toHaveBeenCalled();
  expect(safari.open).toBe(nativeOpen);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['authorize', 'open'])('restores window.open when %s throws', async source => {
  const { instance, options, nativeOpen, safari } = await openSafariLogin();
  const originalListen = safari.addEventListener;
  const error = new TypeError('Failed to fetch');
  let during: unknown;
  if (source === 'open') nativeOpen.mockImplementation(() => { throw error; });
  instance.authorize.mockImplementation(() => {
    during = safari.open;
    safari.open(loginUrl, popupName, popupFeatures);
    throw error;
  });
  await expect(authorizeAppleMusic('/token', options)).rejects.toThrow('network');
  expect(during).not.toBe(nativeOpen);
  expect(safari.open).toBe(nativeOpen);
  expect(safari.addEventListener).toBe(originalListen);
  expect(nativeOpen).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('does not replace a read-only message listener API', async () => {
  const { safari, options, complete } = await openSafariLogin();
  const listen = safari.addEventListener;
  Object.defineProperty(safari, 'addEventListener', { value: listen });
  const login = authorizeAppleMusic('/token', options);
  complete('fresh');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(safari.addEventListener).toBe(listen);
});

it('removes only the preceding MusicKit reply handler before a new authorization', async () => {
  const { instance, safari, options, controller, userActivation, complete } = await openSafariLogin();
  const listen = safari.addEventListener;
  const open = instance.authorize.getMockImplementation()!;
  const previous = vi.fn();
  const current = vi.fn();
  const unrelated = vi.fn();
  instance.authorize.mockImplementationOnce(() => {
    const result = open();
    safari.addEventListener('focus', unrelated);
    safari.addEventListener('message', previous);
    safari.addEventListener('message', unrelated);
    return result;
  }).mockImplementationOnce(() => {
    const result = open();
    safari.addEventListener('message', current);
    return result;
  });
  const first = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('cancelled');
  expect(safari.addEventListener).toBe(listen);
  controller.abort();
  await first;
  userActivation.isActive = true;
  const second = authorizeAppleMusic('/token');
  expect(safari.addEventListener).toBe(listen);
  safari.dispatchEvent(new Event('focus'));
  safari.dispatchEvent(new Event('message'));
  expect(previous).not.toHaveBeenCalled();
  expect(current).toHaveBeenCalledOnce();
  expect(unrelated).toHaveBeenCalledTimes(2);
  complete('fresh');
  await expect(second).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['absent', 'read-only'])('still signs in when window.open is %s', async kind => {
  const { browser, instance, options } = await openLogin();
  vi.stubGlobal('navigator', { userAgent: safariAgent });
  const nativeOpen = vi.fn(() => ({ closed: false }));
  if (kind === 'read-only') Object.defineProperty(browser, 'open', { value: nativeOpen });
  instance.authorize.mockImplementation(async () => {
    window.open?.(loginUrl, popupName, popupFeatures);
    return 'new-user';
  });
  await expect(authorizeAppleMusic('/token', options)).resolves.toMatchObject({ musicUserToken: 'new-user' });
  expect(instance.authorize).toHaveBeenCalledOnce();
  if (kind === 'read-only') expect(nativeOpen.mock.calls).toEqual([[loginUrl, popupName, popupFeatures]]);
  else expect('open' in browser).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

async function openOutlivedLogin() {
  const first = await openSafariLogin();
  const { instance, controller, safari, tabs, userActivation, status } = first;
  let rejectCancelled!: (error: unknown) => void;
  instance.authorize.mockImplementationOnce(() => {
    safari.open(loginUrl, popupName, popupFeatures);
    return new Promise((_, reject) => { rejectCancelled = reject; });
  });
  const cancelled = expect(authorizeAppleMusic('/token', { signal: controller.signal })).rejects.toThrow('cancelled');
  tabs[0].close.mockImplementation(() => { throw new Error('Cannot close tab'); });
  controller.abort();
  await cancelled;
  userActivation.isActive = true;
  const retry = new AbortController();
  const options = { ...first.options, signal: retry.signal };
  const login = authorizeAppleMusic('/token', options);
  expect(tabs.map(tab => tab.closed)).toEqual([false, false]);
  function rejectFirst() {
    status(0);
    rejectCancelled(unauthorized);
  }
  function closeCurrent() {
    tabs[1].closed = true;
    rejectFirst();
  }
  return { ...first, options, retry, login, rejectFirst, closeCurrent };
}

it('ignores only retired Apple callbacks if the browser refuses to close the old tab', async () => {
  const { browser, login, tabs, status } = await openOutlivedLogin();
  const origin = 'https://authorize.music.apple.com';
  const received = vi.fn();
  browser.addEventListener('message', received);
  const send = (source: unknown, method: string, from = origin) =>
    browser.dispatchEvent(Object.assign(new Event('message'), { source, origin: from, data: { method } }));
  for (const method of ['unavailable', 'decline', 'authorize']) send(tabs[0], method);
  expect(received).not.toHaveBeenCalled();
  send(tabs[0], 'unrelated', 'https://example.org');
  send(tabs[0], 'close');
  send(tabs[1], 'decline');
  expect(received).toHaveBeenCalledTimes(3);
  const denied = expect(login).rejects.toThrow('denied');
  status(1);
  await denied;
  expect(tabs[1].close).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('does not treat a setup message from the new tab as an authorization result', async () => {
  const { browser, login, tabs, status, complete } = await openOutlivedLogin();
  browser.dispatchEvent(Object.assign(new Event('message'), {
    source: tabs[1], origin: 'https://authorize.music.apple.com', data: { method: 'thirdPartyInfo' },
  }));
  status(-1);
  complete('fresh');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(vi.getTimerCount()).toBe(0);
});

it('retires a timed-out login and never revives it on focus', async () => {
  const { browser, options, tabs, instance, localStorage, complete } = await openSafariLogin();
  const failure = expect(authorizeAppleMusic('/token', options)).rejects.toThrow('timeout');
  await vi.advanceTimersByTimeAsync(90_000);
  await failure;
  expect(tabs[0].close).toHaveBeenCalledOnce();
  browser.dispatchEvent(new Event('focus'));
  complete('stale');
  await vi.advanceTimersByTimeAsync(5_000);
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(instance.authorize).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('identifies the closed tab even if MusicKit only rejects the earlier login', async () => {
  const { instance, options, login, closeCurrent } = await openOutlivedLogin();
  const failure = expect(login).rejects.toThrow('popup-closed');
  closeCurrent();
  await vi.advanceTimersByTimeAsync(1_999);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await failure;
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(options.onWaiting).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('accepts a late token after the current tab closes', async () => {
  const { instance, options, login, closeCurrent, authorized } = await openOutlivedLogin();
  closeCurrent();
  await vi.advanceTimersByTimeAsync(1_900);
  authorized();
  await vi.advanceTimersByTimeAsync(100);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'new-user' });
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(options.onAuthMethod).toHaveBeenLastCalledWith('interactive', expect.objectContaining({ auth_recovery: 'late' }));
  expect(options.onWaiting).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('ignores the cancelled login while the current tab is open, then notices it closing without an SDK event', async () => {
  const { instance, options, login, tabs, visibility, rejectFirst } = await openOutlivedLogin();
  const closed = expect(login).rejects.toThrow('popup-closed');
  visibility(true);
  tabs[0].closed = true;
  rejectFirst();
  await vi.advanceTimersByTimeAsync(60_000);
  visibility(false);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(options.onWaiting).not.toHaveBeenCalled();
  visibility(true);
  visibility(false);
  await vi.advanceTimersByTimeAsync(1_000);
  tabs[1].closed = true;
  await vi.advanceTimersByTimeAsync(2_999);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await closed;
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('waits for the visible page before reporting a closed tab', async () => {
  const { instance, login, options, visibility, closeCurrent } = await openOutlivedLogin();
  const closed = expect(login).rejects.toThrow('popup-closed');
  visibility(true);
  closeCurrent();
  await vi.advanceTimersByTimeAsync(60_000);
  visibility(false);
  await vi.advanceTimersByTimeAsync(1_999);
  expect(options.onAuthMethod).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await closed;
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['cancelled', 'session-changed'])('does not replace a closed tab once the login is %s', async reason => {
  const { instance, login, retry, tabs, closeCurrent } = await openOutlivedLogin();
  const stopped = expect(login).rejects.toThrow(reason);
  closeCurrent();
  await vi.advanceTimersByTimeAsync(1_000);
  if (reason === 'cancelled') retry.abort();
  else clearInMemoryMusicTokens();
  await vi.advanceTimersByTimeAsync(5_000);
  await stopped;
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(tabs).toHaveLength(2);
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  ['denied', 1, unauthorized],
  ['unavailable', -1, unauthorized],
  ['network', 0, new TypeError('Failed to fetch')],
] as const)('reports %s at once even though the current tab has closed', async (reason, value, error) => {
  const { instance, login, tabs, status, fail } = await openOutlivedLogin();
  const failure = expect(login).rejects.toMatchObject({ failure: { auth_stage: 'authorize', auth_reason: reason } });
  tabs[1].closed = true;
  status(value);
  fail(error);
  await vi.advanceTimersByTimeAsync(0);
  await failure;
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('lets MusicKit finish an approved login after its tab closes', async () => {
  const { instance, options, login, tabs, visibility, status, complete } = await openOutlivedLogin();
  visibility(true);
  tabs[1].closed = true;
  status(3);
  visibility(false);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(options.onWaiting).not.toHaveBeenCalled();
  complete('fresh');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'fresh' });
  expect(vi.getTimerCount()).toBe(0);
});

it.each([false, true])('waits for MusicKit to verify account details after an Apple approval (retry %s)', async retry => {
  const first = retry ? await openOutlivedLogin() : await openSafariLogin();
  const { browser, options, tabs, status, authorized, fail, localStorage } = first;
  const login = 'login' in first ? first.login : authorizeAppleMusic('/token', options);
  const tab = tabs.at(-1)!;
  browser.dispatchEvent(Object.assign(new Event('message'), {
    source: tab, origin: 'https://authorize.music.apple.com', data: { method: 'authorize' },
  }));
  authorized('provisional');
  status(3);
  tab.closed = retry;
  browser.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(3_000);
  expect(localStorage.setItem).not.toHaveBeenCalled();
  fail('Storefront Country Code error.');
  await expect(login).rejects.toThrow('account-info');
  expect(tab.close).toHaveBeenCalledTimes(retry ? 0 : 1);
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps a late approval in progress while MusicKit verifies the account without a status event', async () => {
  const { browser, options, tabs, complete, localStorage } = await openSafariLogin();
  const login = authorizeAppleMusic('/token', options);
  tabs[0].closed = true;
  browser.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(1_500);
  browser.dispatchEvent(Object.assign(new Event('message'), {
    source: tabs[0], origin: 'https://authorize.music.apple.com', data: { method: 'authorize' },
  }));
  await vi.advanceTimersByTimeAsync(4_000);
  expect(localStorage.setItem).not.toHaveBeenCalled();
  complete('verified');
  await expect(login).resolves.toMatchObject({ musicUserToken: 'verified' });
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['event', 'property'])('waits for the token when the status %s reports approval after the tab closes', async source => {
  const { instance, options, login, status, complete, closeCurrent } = await openOutlivedLogin();
  const result = expect(login).resolves.toMatchObject({ musicUserToken: 'approved' });
  closeCurrent();
  await vi.advanceTimersByTimeAsync(1_000);
  if (source === 'event') status(3);
  else instance.authorizationStatus = 3;
  await vi.advanceTimersByTimeAsync(5_000);
  expect(instance.authorize).toHaveBeenCalledTimes(2);
  expect(options.onWaiting).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(options.onWaiting.mock.calls).toEqual([[{ kind: 'verifying' }]]);
  complete('approved');
  await result;
  expect(vi.getTimerCount()).toBe(0);
});
