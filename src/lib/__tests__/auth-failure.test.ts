import { afterEach, expect, it, vi } from 'vitest';
import { AppleAuthError, musicKitFailure, musicKitReason } from '../api/auth-failure';
import { authorizeAppleMusic, clearInMemoryMusicTokens, fetchDeveloperToken, prepareMusicKit, resetAfterConnectionFailure } from '../api/musickit';
import { connectionCopy } from '../connection-copy';
import { beginConnection } from '../metrics';

afterEach(() => {
  clearInMemoryMusicTokens();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup() {
  const authorize = vi.fn<() => Promise<string | undefined>>().mockResolvedValue('user-secret');
  const configure = vi.fn(() => ({ authorize, isAuthorized: false }));
  const token = vi.fn<typeof fetch>(async () => Response.json({ token: 'developer-secret' }));
  vi.stubGlobal('window', { MusicKit: { configure } });
  vi.stubGlobal('navigator', { userActivation: { isActive: true } });
  vi.stubGlobal('document', {});
  vi.stubGlobal('fetch', token);
  return { authorize, configure, token };
}

it.each([
  [{ errorCode: 'POPUP_BLOCKED' }, 'popup-blocked', 'popup-blocked', 'edge.popupHint'],
  [new Error('User closed the window'), 'popup-closed', 'auth-unavailable', 'edge.closedHint'],
  [{ code: 'USER_CANCELLED' }, 'aborted', 'auth-unavailable', 'edge.interruptedHint'],
  [new Error('Access denied'), 'access-denied', 'auth-unavailable', 'edge.accessHint'],
  [new DOMException('Request interrupted', 'AbortError'), 'aborted', 'auth-unavailable', 'edge.interruptedHint'],
  [new DOMException('Not allowed', 'NotAllowedError'), 'not-allowed', 'auth-unavailable', 'edge.interactionHint'],
  [new DOMException('Cross origin window', 'SecurityError'), 'security', 'auth-unavailable', 'edge.browserHint'],
  [new DOMException('Offline', 'NetworkError'), 'network', 'network', 'edge.networkError'],
  [new Error('Apple authorization timed out'), 'timeout', 'auth-unavailable', 'edge.authorizationTimeout'],
  [Object.assign(new Error('Unauthorized'), { name: 'AUTHORIZATION_ERROR' }), 'unauthorized', 'auth-unavailable', 'edge.confirmationHint'],
  [{ reason: 'UNAUTHORIZED_ERROR' }, 'unauthorized', 'auth-unavailable', 'edge.confirmationHint'],
  [{ status: 403, message: 'Unauthorized' }, 'http-403', 'auth-unavailable', 'edge.accessHint'],
  [{ status: 503 }, 'http-5xx', 'auth-unavailable', 'edge.serviceBusy'],
  [{ errorCode: 'INVALID_DEVELOPER_TOKEN' }, 'invalid-developer-token', 'auth-unavailable', 'edge.serviceHint'],
  [Object.assign(new Error('Unknown response'), { errorCode: 'AUTHORIZATION_ERROR' }), 'authorization-error', 'auth-unavailable', 'edge.confirmationHint'],
  [{ reason: 'ACCESS_DENIED', data: { status: 403 } }, 'http-403', 'auth-unavailable', 'edge.accessHint'],
  [{ name: 'ACCESS_DENIED', status: 403 }, 'http-403', 'auth-unavailable', 'edge.accessHint'],
  [{ reason: 'UNAUTHORIZED_ERROR', data: { status: '401' } }, 'http-401', 'auth-unavailable', 'edge.sessionHint'],
  [{ reason: 'QUOTA_EXCEEDED', data: { status: 429 } }, 'http-429', 'auth-unavailable', 'edge.rateLimitHint'],
  [{ reason: 'SERVICE_UNAVAILABLE', data: { status: 503 } }, 'http-5xx', 'auth-unavailable', 'edge.serviceBusy'],
  [{ reason: 'QUOTA_EXCEEDED' }, 'rate-limited', 'auth-unavailable', 'edge.rateLimitHint'],
  [{ reason: 'SERVICE_UNAVAILABLE' }, 'service-unavailable', 'auth-unavailable', 'edge.serviceBusy'],
  [{ reason: 'SERVER_ERROR' }, 'service-unavailable', 'auth-unavailable', 'edge.serviceBusy'],
  [{ reason: 'USER_INTERACTION_REQUIRED' }, 'not-allowed', 'auth-unavailable', 'edge.interactionHint'],
  [{ reason: 'INVALID_MUSIC_USER_TOKEN' }, 'invalid-token', 'auth-unavailable', 'edge.credentialHint'],
  [{ reason: 'TOKEN_EXPIRED' }, 'invalid-token', 'auth-unavailable', 'edge.credentialHint'],
  ['Storefront Country Code error.', 'account-info', 'auth-unavailable', 'edge.accountHint'],
  [{ reason: 'GEO_BLOCK' }, 'unknown', 'auth-unavailable', 'edge.authUnavailable'],
  [{ reason: 'SUBSCRIPTION_ERROR' }, 'unknown', 'auth-unavailable', 'edge.authUnavailable'],
  [{ status: -1, message: 'Unavailable' }, 'unknown', 'auth-unavailable', 'edge.authUnavailable'],
  ['window did not respond', 'unknown', 'auth-unavailable', 'edge.authUnavailable'],
  ['blocked request', 'unknown', 'auth-unavailable', 'edge.authUnavailable'],
] as const)('classifies %j without blaming a popup by default', (cause, reason, result, line) => {
  const error = new AppleAuthError('authorize', musicKitReason(cause), cause);
  expect(error.failure).toEqual({ auth_stage: 'authorize', auth_reason: reason });
  expect(musicKitFailure(error)).toBe(result);
  const copy = connectionCopy(result, error.failure);
  expect(copy.line ?? copy.title).toBe(line);
  expect(copy.help).toBeUndefined();
});

it.each([
  [1, 'denied', 'denied', 'edge.deniedHint'],
  [-1, 'unavailable', 'unavailable', 'edge.authUnavailable'],
  [0, 'undetermined', 'unauthorized', 'edge.confirmationHint'],
] as const)('keeps the current MusicKit status %i through a generic failure and reset', async (status, observed, reason, hint) => {
  vi.useFakeTimers();
  const { authorize, configure } = setup();
  const emitter = new EventTarget();
  const remove = vi.spyOn(emitter, 'removeEventListener');
  configure.mockReturnValue(Object.assign(emitter, { authorize, isAuthorized: false }));
  authorize.mockImplementation(async () => {
    for (const authorizationStatus of [status, 0]) {
      emitter.dispatchEvent(Object.assign(new Event('authorizationStatusDidChange'), {
        authorizationStatus, musicUserToken: 'token-secret',
      }));
    }
    throw { code: 'AUTHORIZATION_ERROR', message: 'Unauthorized' };
  });
  const send = vi.fn();
  const attempt = beginConnection(send);
  const failure = authorizeAppleMusic('/token', { onAuthMethod: attempt.onAuthMethod }).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(8_000);
  const error = await failure;
  if (!(error instanceof AppleAuthError)) throw new Error('Expected an authorization failure');
  const copy = connectionCopy(musicKitFailure(error), error.failure);
  expect(copy.line ?? copy.title).toBe(hint);
  attempt.finish(musicKitFailure(error), error.failure);
  expect(send.mock.calls[1][0]).toMatchObject({ auth_method: 'interactive', auth_status: observed, auth_reason: reason });
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/secret|AUTHORIZATION_ERROR|musicUserToken/);
  expect(remove).toHaveBeenCalledOnce();
  authorize.mockResolvedValue('user-secret');
  await expect(authorizeAppleMusic()).resolves.toMatchObject({ musicUserToken: 'user-secret' });
  expect(remove).toHaveBeenCalledTimes(2);
});

it('only sends categories and reuses the prepared SDK on a manual retry', async () => {
  const { authorize, configure, token } = setup();
  authorize.mockRejectedValueOnce({ code: 'AUTHORIZATION_ERROR', message: 'private-credential' });
  await prepareMusicKit();
  const send = vi.fn();
  const attempt = beginConnection(send);
  const error = await attempt.measure('auth_ms', () =>
    authorizeAppleMusic('/token', { onAuthMethod: attempt.onAuthMethod }),
  ).catch((failure: unknown) => failure);
  if (!(error instanceof AppleAuthError)) throw new Error('Expected an authorization failure');
  resetAfterConnectionFailure(error);
  attempt.finish(musicKitFailure(error), error.failure);
  expect(send.mock.calls[1][0]).toMatchObject({
    event: 'connect_result', result: 'auth-unavailable', auth_method: 'interactive', authorized: false,
    auth_stage: 'authorize', auth_reason: 'authorization-error', auth_activation: true,
  });
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/private|credential|secret|AUTHORIZATION_ERROR/);
  expect(authorize).toHaveBeenCalledTimes(1);
  const retry = authorizeAppleMusic();
  expect(authorize).toHaveBeenCalledTimes(2);
  await expect(retry).resolves.toMatchObject({ musicUserToken: 'user-secret' });
  expect(configure).toHaveBeenCalledOnce();
  expect(token).toHaveBeenCalledOnce();
});

it('distinguishes an empty token from cancellation and records lack of activation separately', async () => {
  const { authorize } = setup();
  vi.stubGlobal('navigator', { userActivation: { isActive: false } });
  const onAuthMethod = vi.fn();
  authorize.mockResolvedValueOnce(undefined);
  await expect(authorizeAppleMusic('/token', { onAuthMethod })).rejects.toMatchObject({
    failure: { auth_stage: 'authorize', auth_reason: 'missing-user-token' },
  });
  expect(onAuthMethod).toHaveBeenCalledWith('interactive', { auth_activation: false });
});

it.each(['unchanged', 'blurred', 'hidden'] as const)('separates page state (%s) from a generic authorization error', async state => {
  vi.useFakeTimers();
  const { authorize, configure } = setup();
  const browser = Object.assign(new EventTarget(), { MusicKit: { configure } });
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', page);
  authorize.mockImplementation(async () => {
    if (state !== 'unchanged') browser.dispatchEvent(new Event('blur'));
    if (state === 'hidden') {
      page.hidden = true;
      page.dispatchEvent(new Event('visibilitychange'));
      page.hidden = false;
      browser.dispatchEvent(new Event('blur'));
    }
    throw Object.assign(new Error('Unauthorized'), { name: 'AUTHORIZATION_ERROR' });
  });
  const send = vi.fn();
  const attempt = beginConnection(send);
  const failure = authorizeAppleMusic('/token', { onAuthMethod: attempt.onAuthMethod }).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(8_000);
  const error = await failure;
  if (!(error instanceof AppleAuthError)) throw new Error('Expected an authorization failure');
  expect(authorize).toHaveBeenCalledOnce();
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  attempt.finish(musicKitFailure(error), error.failure);
  expect(send.mock.calls[1][0]).toMatchObject({
    result: 'auth-unavailable', auth_method: 'interactive', auth_stage: 'authorize',
    auth_reason: 'unauthorized', auth_page: state, auth_activation: true,
  });
});

it.each([
  [401, 'http-401'], [403, 'http-403'], [429, 'http-429'], [503, 'http-5xx'], [200, 'invalid-response'],
] as const)('keeps a transient developer token response (%s) retryable', async (status, reason) => {
  const { token, authorize } = setup();
  token.mockResolvedValueOnce(Response.json({}, { status }));
  const failure = { auth_stage: 'developer-token', auth_reason: reason } as const;
  await expect(authorizeAppleMusic()).rejects.toMatchObject({ failure });
  expect(connectionCopy('no-developer-token', failure)).toMatchObject({
    code: 'auth-unavailable', line: status === 429 ? 'edge.rateLimitHint' : 'edge.serviceHint',
  });
  expect(authorize).not.toHaveBeenCalled();
  await expect(authorizeAppleMusic()).resolves.toBeDefined();
});

it('releases a stalled SDK setup for a manual retry without misreporting it as a popup failure', async () => {
  vi.useFakeTimers();
  const { configure, authorize } = setup();
  vi.stubGlobal('window', { MusicKit: { configure: vi.fn().mockReturnValueOnce(new Promise(() => {})).mockImplementation(configure) } });
  const error = authorizeAppleMusic().catch((failure: unknown) => failure);
  await vi.advanceTimersByTimeAsync(10_000);
  const failure = await error;
  if (!(failure instanceof AppleAuthError)) throw new Error('Expected an SDK timeout');
  expect(failure.failure).toEqual({ auth_stage: 'sdk-configure', auth_reason: 'timeout' });
  expect(connectionCopy(musicKitFailure(failure), failure.failure).line).toBe('edge.timeoutHint');
  expect(authorize).not.toHaveBeenCalled();
  await expect(authorizeAppleMusic()).resolves.toMatchObject({ musicUserToken: 'user-secret' });
  expect(vi.getTimerCount()).toBe(0);
});

function setUpVisibility() {
  const page = Object.assign(new EventTarget(), { hidden: false, defaultView: new EventTarget() });
  vi.stubGlobal('document', page);
  return (hidden: boolean) => {
    page.hidden = hidden;
    page.dispatchEvent(new Event('visibilitychange'));
  };
}

it('preserves the last 3.2 seconds of the token retry when a tab spends 200 seconds in the background', async () => {
  vi.useFakeTimers();
  const { token, authorize } = setup();
  const hidden = setUpVisibility();
  const signals: AbortSignal[] = [];
  token.mockImplementation((_, options) => new Promise((_, reject) => {
    const signal = options!.signal!;
    signals.push(signal);
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  const onTokenRetry = vi.fn();
  const failure = expect(authorizeAppleMusic('/token', { onTokenRetry })).rejects.toMatchObject({
    failure: { auth_stage: 'developer-token', auth_reason: 'timeout' },
  });
  await vi.advanceTimersByTimeAsync(16_800);
  expect(signals).toHaveLength(2);
  expect(signals[0].aborted).toBe(true);
  hidden(true);
  await vi.advanceTimersByTimeAsync(200_000);
  hidden(false);
  await vi.advanceTimersByTimeAsync(3199);
  expect(signals[1].aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await failure;
  expect(signals[1].aborted).toBe(true);
  expect(onTokenRetry).toHaveBeenCalledOnce();
  expect(token).toHaveBeenCalledTimes(2);
  expect(authorize).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('shares a token response that arrives in the background without restarting the request', async () => {
  vi.useFakeTimers();
  const { token, authorize } = setup();
  const hidden = setUpVisibility();
  let deliver!: (value: Response) => void;
  token.mockImplementationOnce(() => new Promise(resolve => { deliver = resolve; }));
  const first = fetchDeveloperToken('/token');
  const other = fetchDeveloperToken('/token');
  expect(first).toBe(other);
  const signal = token.mock.calls[0][1]!.signal!;
  await vi.advanceTimersByTimeAsync(7000);
  hidden(true);
  await vi.advanceTimersByTimeAsync(45_000);
  expect(signal.aborted).toBe(false);
  deliver(Response.json({ token: 'fresh' }));
  await expect(other).resolves.toMatchObject({ developerToken: 'fresh' });
  hidden(false);
  expect(token).toHaveBeenCalledOnce();
  expect(authorize).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('lets a short network interruption clear before retrying the token', async () => {
  vi.useFakeTimers();
  const { token, authorize } = setup();
  const onTokenRetry = vi.fn();
  token.mockRejectedValueOnce(new TypeError('Load failed'));
  const login = authorizeAppleMusic('/token', { onTokenRetry });
  await vi.advanceTimersByTimeAsync(280);
  expect(token).toHaveBeenCalledOnce();
  expect(onTokenRetry).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(220);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'user-secret' });
  expect(token).toHaveBeenCalledTimes(2);
  expect(onTokenRetry).toHaveBeenCalledOnce();
  expect(authorize).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  ['offline', 'network'],
  ['cancelled', 'cancelled'],
  ['signed-out', 'session-changed'],
])('interrupts a delayed token retry when the session is %s', async (mode, reason) => {
  vi.useFakeTimers();
  const { token, authorize } = setup();
  const controller = new AbortController();
  const onTokenRetry = vi.fn();
  token.mockRejectedValueOnce(new TypeError('Load failed'));
  const login = authorizeAppleMusic('/token', { signal: controller.signal, onTokenRetry }).catch(error => error);
  await vi.advanceTimersByTimeAsync(150);
  if (mode === 'offline') vi.stubGlobal('navigator', { onLine: false });
  if (mode === 'cancelled') controller.abort();
  if (mode === 'signed-out') clearInMemoryMusicTokens();
  await vi.advanceTimersByTimeAsync(350);
  expect(await login).toMatchObject({ failure: { auth_reason: reason } });
  expect(onTokenRetry).not.toHaveBeenCalled();
  expect(token).toHaveBeenCalledOnce();
  expect(authorize).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps a deferred SDK script and configuration alive across background pauses', async () => {
  vi.useFakeTimers();
  const { token, authorize } = setup();
  const hidden = setUpVisibility();
  const script = Object.assign(new EventTarget(), { remove: vi.fn() });
  const append = vi.fn();
  Object.assign(document, { querySelector: () => null, createElement: () => script, head: { append } });
  const browser = {};
  vi.stubGlobal('window', browser);
  const ready = prepareMusicKit();
  await vi.advanceTimersByTimeAsync(5000);
  hidden(true);
  await vi.advanceTimersByTimeAsync(40_000);
  expect(script.remove).not.toHaveBeenCalled();
  hidden(false);
  let configured!: () => void;
  const configure = vi.fn(() => new Promise(resolve => { configured = () => resolve({ authorize }); }));
  Object.assign(browser, { MusicKit: { configure } });
  script.dispatchEvent(new Event('load'));
  await vi.advanceTimersByTimeAsync(7000);
  expect(configure).toHaveBeenCalledOnce();
  hidden(true);
  await vi.advanceTimersByTimeAsync(20_000);
  configured();
  await expect(ready).resolves.toMatchObject({ instance: { authorize } });
  hidden(false);
  expect(token).toHaveBeenCalledOnce();
  expect(append).toHaveBeenCalledOnce();
  expect(authorize).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('retries a timed-out token request once without repeating interactive authorization', async () => {
  vi.useFakeTimers();
  const { token, authorize } = setup();
  token.mockImplementationOnce((_, options) => new Promise((_, reject) => {
    options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  }));
  const send = vi.fn();
  const connection = beginConnection(send);
  const login = connection.measure('auth_ms', () => authorizeAppleMusic('/token', connection));
  await vi.advanceTimersByTimeAsync(10_000);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'user-secret' });
  connection.finish('success');
  expect(send.mock.calls.at(-1)?.[0]).toMatchObject({ authorized: true, auth_token_retry: true });
  expect(token).toHaveBeenCalledTimes(2);
  expect(authorize).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('stops after the second token timeout without opening Apple Music', async () => {
  vi.useFakeTimers();
  const { token, authorize } = setup();
  token.mockImplementation((_, options) => new Promise((_, reject) => {
    options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  }));
  const timeout = expect(authorizeAppleMusic()).rejects.toMatchObject({
    failure: { auth_stage: 'developer-token', auth_reason: 'timeout' },
  });
  await vi.advanceTimersByTimeAsync(20_000);
  await timeout;
  expect(token).toHaveBeenCalledTimes(2);
  expect(authorize).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['offline', 'cancelled'])('never retries a developer token request when %s', async mode => {
  const { token, authorize } = setup();
  const controller = new AbortController();
  token.mockImplementationOnce(async () => {
    if (mode === 'offline') vi.stubGlobal('navigator', { onLine: false });
    else controller.abort();
    throw new TypeError('Load failed');
  });
  await expect(authorizeAppleMusic('/token', { signal: controller.signal })).rejects.toThrow('network');
  expect(token).toHaveBeenCalledOnce();
  expect(authorize).not.toHaveBeenCalled();
});

it.each(['script-error', 'timeout'] as const)('cleans up the MusicKit script after %s', async reason => {
  vi.useFakeTimers();
  const script = Object.assign(new EventTarget(), { remove: vi.fn() });
  vi.stubGlobal('window', { setTimeout, clearTimeout });
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    querySelector: () => null, createElement: () => script, head: { append: vi.fn() },
  }));
  vi.stubGlobal('fetch', async () => Response.json({ token: 'developer-secret' }));
  const failed = expect(prepareMusicKit()).rejects.toMatchObject({
    failure: { auth_stage: 'sdk-load', auth_reason: reason },
  });
  if (reason === 'script-error') script.dispatchEvent(new Event('error'));
  else await vi.advanceTimersByTimeAsync(10000);
  await failed;
  expect(script.remove).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('reloads invalid developer credentials before the next authorization', async () => {
  const { token, authorize, configure } = setup();
  authorize.mockRejectedValueOnce({ errorCode: 'INVALID_DEVELOPER_TOKEN' });
  const failure = await authorizeAppleMusic().catch((error: unknown) => error);
  expect(failure).toMatchObject({ failure: { auth_stage: 'authorize', auth_reason: 'invalid-developer-token' } });
  resetAfterConnectionFailure(failure);
  await expect(authorizeAppleMusic()).resolves.toBeDefined();
  expect(token).toHaveBeenCalledTimes(2);
  expect(configure).toHaveBeenCalledTimes(2);
});

it('keeps an unavailable authorization distinct from service, setup and API failures', () => {
  expect(connectionCopy('no-developer-token', { auth_stage: 'developer-token', auth_reason: 'disabled' }).title)
    .toBe('edge.noToken');
  expect(connectionCopy('auth-unavailable', { auth_stage: 'sdk-load', auth_reason: 'script-error' }).line)
    .toBe('edge.serviceHint');
  expect(connectionCopy('auth-unavailable', { auth_stage: 'authorize', auth_reason: 'unavailable' }))
    .toEqual({ code: 'auth-unavailable', title: 'edge.authUnavailable', help: 'edge.subscriptionHelp' });
  expect(connectionCopy('auth-unavailable')).toEqual({ code: 'auth-unavailable', title: 'edge.authUnavailable' });
  expect(connectionCopy('auth-unavailable', { auth_stage: 'apple-api', auth_reason: 'http-5xx' }))
    .toEqual({ code: 'auth-unavailable', title: 'edge.authUnavailable', line: 'edge.summaryBusy' });
});

it.each([
  ['http-401', 'edge.sessionHint'], ['http-403', 'edge.accessHint'], ['timeout', 'edge.summaryTimeout'],
  ['http-429', 'edge.rateLimitHint'], ['http-4xx', 'edge.summaryHint'], ['invalid-response', 'edge.summaryHint'],
] as const)('uses the reading stage for Apple Music API failures (%s)', (reason, key) => {
  expect(connectionCopy('auth-unavailable', { auth_stage: 'apple-api', auth_reason: reason }).line).toBe(key);
});

it('reserves cancellation and offline language for known user actions and network state', () => {
  expect(connectionCopy('auth-cancelled', { auth_stage: 'authorize', auth_reason: 'cancelled' }).title)
    .toBe('edge.authCancelled');
  expect(connectionCopy('auth-cancelled', { auth_stage: 'session', auth_reason: 'session-changed' }).line)
    .toBe('edge.changedHint');
  vi.stubGlobal('navigator', { onLine: false });
  expect(connectionCopy('network').line).toBe('edge.offlineHint');
  vi.stubGlobal('navigator', { onLine: true });
  expect(connectionCopy('network')).toEqual({ code: 'network', title: 'edge.networkError' });
});
