import { afterEach, expect, it, vi } from 'vitest';
import { createImageLoader } from '../images';

const cover = 'https://is1-ssl.mzstatic.com/image/album/1200x1200bb.jpg';

function mockImages(outcome: (url: string) => 'ok' | 'error' | 'stall') {
  const requests: { url: string; cors: string; referrer: string; priority: string }[] = [];
  vi.stubGlobal('Image', class {
    crossOrigin = '';
    referrerPolicy = '';
    fetchPriority = '';
    onload!: () => void;
    onerror!: () => void;
    set src(url: string) {
      requests.push({ url, cors: this.crossOrigin, referrer: this.referrerPolicy, priority: this.fetchPriority });
      const status = outcome(url);
      if (status === 'ok') this.onload();
      if (status === 'error') this.onerror();
    }
  });
  return requests;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('reuses anonymous loads across flips and keeps local data off the network', async () => {
  const requests = mockImages(() => 'ok');
  const load = createImageLoader();
  expect(await load(cover, false, 'local')).toBeNull();
  expect(await load(cover, false, 'demo')).toBeNull();
  const first = load(cover, false, 'apple-music');
  const next = load(cover, false, 'apple-music');
  expect(await first).toBe(await next);
  expect(await load(cover, false, 'local')).toBeNull();
  expect(requests).toEqual([{ url: cover, cors: 'anonymous', referrer: 'no-referrer', priority: 'high' }]);
  expect(await load('data:image/svg+xml,artwork', true, 'local')).toBeTruthy();
  expect(requests.at(-1)?.priority).toBe('low');
});

it('retries a failed public Apple image without forwarding its query or fragment', async () => {
  const requests = mockImages(url => url.startsWith('/artwork-proxy?') ? 'ok' : 'error');
  const load = createImageLoader();
  const url = cover + '?v=2#fragment';
  expect(await load(url, false, 'apple-music')).toBeTruthy();
  expect(requests.map(request => request.url)).toEqual([url, '/artwork-proxy?url=' + encodeURIComponent(cover)]);
});

it.each([
  'https://example.org/cover.png', 'https://is1.mzstatic.com.example.org/cover.png',
  'https://user@is1.mzstatic.com/cover.png', 'https://is1.mzstatic.com:8443/cover.png',
  'http://is1.mzstatic.com/cover.png', 'data:image/svg+xml,image',
])('never proxies %s', async url => {
  const requests = mockImages(() => 'error');
  expect(await createImageLoader()(url, false, 'apple-music')).toBeNull();
  expect(requests.some(request => request.url.startsWith('/artwork-proxy'))).toBe(false);
});

it('bounds thumbnail latency and allows a later flip to retry a missing image', async () => {
  vi.useFakeTimers();
  let offline = true;
  const requests = mockImages(() => offline ? 'stall' : 'ok');
  const load = createImageLoader();
  const first = load(cover, true, 'apple-music');
  await vi.advanceTimersByTimeAsync(3000);
  expect(await first).toBeNull();
  expect(requests).toHaveLength(2);
  offline = false;
  expect(await load(cover, true, 'apple-music')).toBeNull();
  expect(requests).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await load(cover, true, 'apple-music')).toBeTruthy();
  expect(requests).toHaveLength(3);
  expect(vi.getTimerCount()).toBe(0);
});

it('prints an imported catalog cover directly from Apple and keeps other hosts and the proxy out of imports', async () => {
  const requests = mockImages(url => url === cover ? 'ok' : 'error');
  const load = createImageLoader();
  expect(await load(cover, false, 'local', true)).toBeTruthy();
  expect(await load(cover, false, 'demo', true)).toBeNull();
  expect(await load(cover.replace('mzstatic.com', 'mzstatic.com.example.org'), false, 'local', true)).toBeNull();
  expect(await load(cover.replace('https://', 'https://name@'), false, 'local', true)).toBeNull();
  expect(await load(cover.replace('https:', 'http:'), false, 'local', true)).toBeNull();
  expect(await load(cover + '?failed', true, 'local', true)).toBeNull();
  expect(requests.map(request => request.url)).toEqual([cover, cover + '?failed']);
});
