import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { consumeAppleResume, importWithRetry, isAssetLoadError, recoverReportAssets } from '../asset-recovery';

const safariError = new TypeError('Importing a module script failed.');
const savedApple = { canReload: () => true, resumeApple: true };

describe('isAssetLoadError', () => {
  it.each([
    new TypeError('Failed to fetch dynamically imported module: https://example.org/assets/report-A.js'),
    new TypeError('error loading dynamically imported module: https://example.org/assets/report-A.js'),
    safariError,
    new SyntaxError("Unexpected token '<'"),
    new Error('Unable to preload CSS for /assets/report-A.css'),
    new Error('Loading chunk 26 failed.\n(error: /assets/report.js)'),
    Object.assign(new Error(), { name: 'ChunkLoadError' }),
  ])('recognizes %s', error => {
    expect(isAssetLoadError(error)).toBe(true);
  });

  it.each([
    new TypeError('Failed to fetch'),
    new TypeError('Load failed'),
    new Error('NetworkError when attempting to fetch resource.'),
    new Error('Cannot read properties of undefined'),
    new SyntaxError('Unexpected token'),
    null,
  ])('ignores %s', error => {
    expect(isAssetLoadError(error)).toBe(false);
  });
});

describe('importWithRetry', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('retries a failed script transfer once and returns the module', async () => {
    const load = vi.fn(async () => 'ready').mockRejectedValueOnce(safariError);
    await expect(importWithRetry(load)).resolves.toBe('ready');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('propagates a persistent failure for the normal release check', async () => {
    const load = vi.fn().mockRejectedValue(safariError);
    await expect(importWithRetry(load)).rejects.toBe(safariError);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it.each([
    [false, safariError],
    [true, new TypeError('Load failed')],
    [true, new Error('Unable to preload CSS for /assets/report-A.css')],
    [true, new SyntaxError("Unexpected token '<'")],
  ] as const)('leaves offline, evaluation and stylesheet failures alone (%s, %s)', async (onLine, error) => {
    vi.stubGlobal('navigator', { onLine });
    const load = vi.fn().mockRejectedValue(error);
    await expect(importWithRetry(load)).rejects.toBe(error);
    expect(load).toHaveBeenCalledOnce();
  });
});

describe('recoverReportAssets', () => {
  const reload = vi.fn();
  const request = vi.fn<typeof fetch>();
  const values = new Map<string, string>();
  const storage = {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value); }),
    removeItem: (key: string) => values.delete(key),
  };
  const page = (src: string) => ({ querySelector: () => src ? { getAttribute: () => src } : null });

  beforeEach(() => {
    vi.useFakeTimers();
    values.clear();
    vi.stubGlobal('location', { reload });
    vi.stubGlobal('sessionStorage', storage);
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('document', page('/assets/index-old.js'));
    vi.stubGlobal('DOMParser', class { parseFromString = page; });
    vi.stubGlobal('fetch', request.mockImplementation(async () => new Response('/assets/index-new.js')));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it('checks the public entry, reloads once across builds and consumes only the Apple resume flag', async () => {
    expect(await recoverReportAssets(safariError, savedApple)).toBe(true);
    expect(request).toHaveBeenCalledWith('/', expect.objectContaining({
      mode: 'same-origin', cache: 'no-store', credentials: 'omit', redirect: 'error',
    }));
    expect([...values.values()].map(value => JSON.parse(value))).toEqual([{ at: Date.now(), resumeApple: true }]);
    vi.stubGlobal('document', page('/assets/index-new.js'));
    request.mockResolvedValueOnce(new Response('/assets/index-newer.js'));
    expect(consumeAppleResume()).toBe(true);
    expect(consumeAppleResume()).toBe(false);
    expect(await recoverReportAssets(safariError, savedApple)).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * 60 * 1000);
    expect(await recoverReportAssets(safariError, { canReload: () => true })).toBe(true);
    expect(consumeAppleResume()).toBe(false);
  });

  it('lets only one of two simultaneous foreground failures reload', async () => {
    const results = await Promise.all([
      recoverReportAssets(safariError, savedApple),
      recoverReportAssets(safariError, savedApple),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ignores stale resume requests', async () => {
    await recoverReportAssets(safariError, savedApple);
    vi.advanceTimersByTime(5 * 60 * 1000);
    expect(consumeAppleResume()).toBe(false);
  });

  it('skips the probe for runtime errors, unsafe state and offline tabs', async () => {
    expect(await recoverReportAssets(new Error('Load failed'), savedApple)).toBe(false);
    expect(await recoverReportAssets(safariError, { canReload: () => false })).toBe(false);
    vi.stubGlobal('navigator', { onLine: false });
    expect(await recoverReportAssets(safariError, savedApple)).toBe(false);
    expect(request).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('checks for an active report or import again after the probe', async () => {
    let safe = true;
    const pending = recoverReportAssets(safariError, { canReload: () => safe });
    safe = false;
    expect(await pending).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload if connectivity drops during the probe', async () => {
    const pending = recoverReportAssets(safariError, savedApple);
    vi.stubGlobal('navigator', { onLine: false });
    expect(await pending).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('skips the probe when there is no built entry script on the page', async () => {
    vi.stubGlobal('document', page(''));
    expect(await recoverReportAssets(safariError, savedApple)).toBe(false);
    expect(request).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it.each<[string, Response]>([
    ['unchanged', new Response('/assets/index-old.js')],
    ['missing', new Response('')],
    ['unavailable', new Response('/assets/index-new.js', { status: 503 })],
  ])('does not reload when the new entry is %s', async (_, response) => {
    request.mockResolvedValueOnce(response);
    expect(await recoverReportAssets(safariError, savedApple)).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('allows a later attempt when the probe fails', async () => {
    request.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await recoverReportAssets(safariError, savedApple)).toBe(false);
    expect(await recoverReportAssets(safariError, savedApple)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('requires readable, writable session storage', async () => {
    storage.getItem.mockImplementationOnce(() => { throw new Error('blocked'); });
    expect(await recoverReportAssets(safariError, savedApple)).toBe(false);
    storage.setItem.mockImplementationOnce(() => { throw new Error('quota'); });
    expect(await recoverReportAssets(safariError, savedApple)).toBe(false);
    storage.setItem.mockImplementationOnce(() => {});
    expect(await recoverReportAssets(safariError, savedApple)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(consumeAppleResume()).toBe(false);
  });

  it('does not resume when the flag cannot be consumed or reload throws', async () => {
    reload.mockImplementationOnce(() => { throw new Error('blocked'); });
    expect(await recoverReportAssets(safariError, savedApple)).toBe(false);
    expect(consumeAppleResume()).toBe(false);
    expect(await recoverReportAssets(safariError, savedApple)).toBe(true);
    storage.setItem.mockImplementationOnce(() => { throw new Error('quota'); });
    expect(consumeAppleResume()).toBe(false);
  });
});
