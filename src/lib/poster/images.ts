import { catalogImage } from '../api/apple-artwork';
import type { ReplayReport } from '../types';

export type PosterImages = Map<string, HTMLImageElement | null>;

function fetchImage(url: string, small: boolean, timeout: number, signal?: AbortSignal) {
  return new Promise<HTMLImageElement | null>(resolve => {
    if (signal?.aborted) return resolve(null);
    const image = new Image();
    function cancel() {
      finish(null);
      image.removeAttribute('src');
    }
    function finish(result: HTMLImageElement | null) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      image.onload = image.onerror = null;
      resolve(result);
    }
    const timer = setTimeout(() => finish(null), timeout);
    signal?.addEventListener('abort', cancel, { once: true });
    image.crossOrigin = 'anonymous';
    image.fetchPriority = small ? 'low' : 'high';
    image.referrerPolicy = 'no-referrer';
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = url;
  }).catch(() => null);
}

async function loadImage(url: string, small: boolean, source: ReplayReport['source'], signal?: AbortSignal) {
  if (!url || typeof Image === 'undefined') return null;
  const image = await fetchImage(url, small, small ? 1800 : 4500, signal);
  if (image || signal?.aborted || source !== 'apple-music' || !catalogImage(url)) return image;
  try {
    const cdn = new URL(url);
    cdn.hash = cdn.search = '';
    const proxy = '/artwork-proxy?url=' + encodeURIComponent(cdn.href);
    return fetchImage(proxy, small, small ? 1200 : 2500, signal);
  } catch {
    return null;
  }
}

export function createImageLoader(signal?: AbortSignal) {
  const pending = new Map<string, Promise<HTMLImageElement | null>>();
  const retryAt = new Map<string, number>();
  return (url: string, small: boolean, source: ReplayReport['source'], hasCatalogCovers = false) => {
    const fromCatalog = source === 'local' && hasCatalogCovers && catalogImage(url);
    if (source !== 'apple-music' && !fromCatalog && !url.startsWith('data:image/')) return Promise.resolve(null);
    if (Date.now() < (retryAt.get(url) ?? 0)) return Promise.resolve(null);
    const cached = pending.get(url);
    if (cached) return cached;
    const request = loadImage(url, small, source, signal).then(image => {
      if (!image) {
        pending.delete(url);
        retryAt.set(url, Date.now() + 10_000);
      }
      return image;
    });
    pending.set(url, request);
    return request;
  };
}
