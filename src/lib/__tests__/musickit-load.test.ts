import { afterEach, expect, it, vi } from 'vitest';

type Reply = 'stall' | 'error' | 'ready';
type FakeScript = EventTarget & { src: string; remove(): void };

const sdk = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';

afterEach(() => {
  vi.resetModules();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function setup(...replies: Reply[]) {
  vi.useFakeTimers();
  const { authorizeAppleMusic, clearInMemoryMusicTokens, prepareMusicKit } = await import('../api/musickit');
  const authorize = vi.fn(async () => 'user');
  const configure = vi.fn(() => ({ authorize, isAuthorized: false }));
  const browser = Object.assign(new EventTarget(), { setTimeout, clearTimeout, MusicKit: undefined as unknown });
  const requests: string[] = [];
  const stalled = new Set<string>();
  const page = Object.assign(new EventTarget(), {
    hidden: false,
    querySelector: () => null,
    createElement: (): FakeScript => Object.assign(new EventTarget(), { src: '', remove: () => {} }),
    head: {
      append(script: FakeScript) {
        if (stalled.has(script.src)) return;
        const reply = replies[requests.length] ?? 'ready';
        requests.push(script.src);
        if (reply === 'stall') return stalled.add(script.src);
        queueMicrotask(() => {
          if (reply === 'ready') browser.MusicKit = { configure };
          script.dispatchEvent(new Event(reply === 'ready' ? 'load' : 'error'));
        });
      },
    },
  });
  const token = vi.fn<typeof fetch>(async () => Response.json({ token: 'developer' }));
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', page);
  vi.stubGlobal('fetch', token);
  const onTokenRetry = vi.fn();
  const onWaiting = vi.fn();
  const controller = new AbortController();
  const options = { onTokenRetry, onWaiting, signal: controller.signal };
  const connect = () => authorizeAppleMusic('/token', options).catch((error: unknown) => error);
  const prepare = () => prepareMusicKit('/token').catch((error: unknown) => error);
  return { authorize, configure, browser, page, requests, token, onTokenRetry, onWaiting, controller, connect, prepare, disconnect: clearInMemoryMusicTokens };
}

const failedLoad = (reason: 'timeout' | 'script-error') => ({ failure: { auth_stage: 'sdk-load', auth_reason: reason } });

it.each([['error', 0], ['stall', 10_000]] as const)('recovers a connection from one MusicKit %s with a fresh request', async (reply, wait) => {
  const { connect, requests, configure, authorize, onTokenRetry } = await setup(reply);
  const login = connect();
  await vi.advanceTimersByTimeAsync(wait);
  await vi.advanceTimersByTimeAsync(0);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'user' });
  expect(requests[0]).toBe(sdk);
  expect(requests).toHaveLength(2);
  expect(new Set(requests).size).toBe(2);
  expect(configure).toHaveBeenCalledOnce();
  expect(authorize).toHaveBeenCalledOnce();
  expect(onTokenRetry).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it.each([['error', 'script-error'], ['stall', 'timeout']] as const)('reports a second MusicKit %s and lets the next tap start fresh', async (reply, reason) => {
  const { connect, requests, configure, authorize, onTokenRetry } = await setup(reply, reply);
  const failed = connect();
  await vi.advanceTimersByTimeAsync(60_000);
  await expect(failed).resolves.toMatchObject(failedLoad(reason));
  expect(requests).toHaveLength(2);
  expect(configure).not.toHaveBeenCalled();
  expect(authorize).not.toHaveBeenCalled();
  expect(onTokenRetry).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  await expect(connect()).resolves.toMatchObject({ musicUserToken: 'user' });
  expect(new Set(requests).size).toBe(3);
  expect(authorize).toHaveBeenCalledOnce();
});

it('leaves a failed background preparation alone until someone connects', async () => {
  const { connect, prepare, requests, authorize } = await setup('stall');
  const background = prepare();
  await vi.advanceTimersByTimeAsync(60_000);
  await expect(background).resolves.toMatchObject(failedLoad('timeout'));
  expect(requests).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(0);
  await expect(connect()).resolves.toMatchObject({ musicUserToken: 'user' });
  expect(authorize).toHaveBeenCalledOnce();
});

it('retries once for a connection that joined a stalled background preparation', async () => {
  const { connect, prepare, requests, configure, authorize } = await setup('stall');
  const background = prepare();
  await vi.advanceTimersByTimeAsync(4_000);
  const login = connect();
  await vi.advanceTimersByTimeAsync(6_000);
  await expect(background).resolves.toMatchObject(failedLoad('timeout'));
  await expect(login).resolves.toMatchObject({ musicUserToken: 'user' });
  expect(requests).toHaveLength(2);
  expect(configure).toHaveBeenCalledOnce();
  expect(authorize).toHaveBeenCalledOnce();
});

it.each(['cancelled', 'offline', 'disconnected'] as const)('does not reload MusicKit once the connection is %s', async state => {
  const { connect, controller, disconnect, requests, authorize } = await setup('stall');
  const login = connect();
  await vi.advanceTimersByTimeAsync(5_000);
  if (state === 'cancelled') controller.abort();
  if (state === 'offline') vi.stubGlobal('navigator', { onLine: false });
  if (state === 'disconnected') disconnect();
  await vi.advanceTimersByTimeAsync(60_000);
  await expect(login).resolves.toMatchObject(failedLoad('timeout'));
  expect(requests).toHaveLength(1);
  expect(authorize).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('honors a cancellation during the reload without opening Apple Music', async () => {
  const { connect, controller, browser, page, requests, configure, authorize } = await setup('error', 'stall');
  const login = connect();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(requests).toHaveLength(2);
  controller.abort();
  browser.MusicKit = { configure };
  page.dispatchEvent(new Event('musickitloaded'));
  await vi.advanceTimersByTimeAsync(0);
  await expect(login).resolves.toMatchObject({ failure: { auth_stage: 'authorize', auth_reason: 'cancelled' } });
  expect(authorize).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('uses the delayed first script if it arrives during the reload, configuring once', async () => {
  const { connect, browser, page, configure, authorize } = await setup('stall', 'stall');
  const login = connect();
  await vi.advanceTimersByTimeAsync(12_000);
  browser.MusicKit = { configure };
  page.dispatchEvent(new Event('musickitloaded'));
  page.dispatchEvent(new Event('musickitloaded'));
  await vi.advanceTimersByTimeAsync(0);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'user' });
  expect(configure).toHaveBeenCalledOnce();
  expect(authorize).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps the token retry separate from the MusicKit reload', async () => {
  const { connect, token, requests, configure, authorize, onTokenRetry } = await setup('stall');
  token.mockRejectedValueOnce(new TypeError('Load failed'));
  const login = connect();
  await vi.advanceTimersByTimeAsync(10_000);
  await expect(login).resolves.toMatchObject({ musicUserToken: 'user' });
  expect(onTokenRetry).toHaveBeenCalledOnce();
  expect(requests).toHaveLength(2);
  expect(configure).toHaveBeenCalledOnce();
  expect(authorize).toHaveBeenCalledOnce();
});

it('waits for a new tap when the reload outlasts the original gesture', async () => {
  const { connect, requests, authorize, onWaiting } = await setup('stall');
  const activation = { isActive: true };
  vi.stubGlobal('navigator', { userActivation: activation });
  const login = connect();
  activation.isActive = false;
  await vi.advanceTimersByTimeAsync(10_000);
  expect(requests).toHaveLength(2);
  expect(authorize).not.toHaveBeenCalled();
  expect(onWaiting.mock.calls).toEqual([[{ kind: 'open', proceed: expect.any(Function) }]]);
  activation.isActive = true;
  onWaiting.mock.calls[0][0].proceed();
  await expect(login).resolves.toMatchObject({ musicUserToken: 'user' });
  expect(authorize).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
