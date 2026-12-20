import { artworkSampler, colorLayer, type GlassRect } from './glass-lighting';

export type GlassTone = 'dark' | 'light';
export type BackdropKind = 'surface' | 'artwork' | 'floating';
export interface GlassBackdrop {
  tone: GlassTone;
  mixed: boolean;
}

const CENTER = [[0.5, 0.5]];
const CIRCLE = [...CENTER, [0.34, 0.38], [0.66, 0.38], [0.34, 0.62], [0.66, 0.62]];
const PILL = [...CENTER, [0.14, 0.4], [0.32, 0.6], [0.68, 0.4], [0.86, 0.6]];

export function resolveBackdrop(samples: readonly number[], previous?: GlassTone): GlassBackdrop {
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  const boundary = previous === 'dark' ? 0.57 : previous === 'light' ? 0.43 : 0.5;
  return {
    tone: mean >= boundary ? 'light' : 'dark',
    mixed: Math.max(...samples) - Math.min(...samples) > 0.42,
  };
}

export function createBackdropSampler() {
  const layers = new Map<Element, ReturnType<typeof colorLayer>>();
  const images = new Map<HTMLImageElement, ReturnType<typeof artworkSampler>>();

  function imageAt(image: HTMLImageElement, x: number, y: number) {
    let sample = images.get(image);
    if (!sample) {
      sample = artworkSampler(image);
      images.set(image, sample);
    }
    return sample(x, y);
  }

  function behind(node: HTMLElement, x: number, y: number, ambient: number) {
    let below = false;
    let luma = 0;
    let remaining = 1;
    for (const hit of document.elementsFromPoint(x, y)) {
      if (node.contains(hit)) {
        below = true;
        continue;
      }
      if (!below) continue;
      if (hit.hasAttribute('data-surface') || hit === document.body) break;
      if (hit instanceof HTMLImageElement) {
        const value = imageAt(hit, x, y);
        if (value !== undefined) return luma + remaining * value;
      }
      if (!layers.has(hit)) layers.set(hit, colorLayer(getComputedStyle(hit).backgroundColor));
      const layer = layers.get(hit);
      if (!layer?.alpha) continue;
      luma += remaining * layer.alpha * layer.luma;
      remaining *= 1 - layer.alpha;
      if (remaining < 0.01) break;
    }
    if (remaining < 1) return luma + remaining * ambient;
  }

  return (node: HTMLElement, box: GlassRect, kind: BackdropKind, ambient: number, previous?: GlassTone): GlassBackdrop => {
    const image = kind === 'artwork' ? node.parentElement?.querySelector('img') : null;
    const probes = kind === 'surface' ? CENTER : box.width > box.height * 2 ? PILL : CIRCLE;
    let hasContent = false;
    const samples = probes.map(([u, v]) => {
      const x = box.left + box.width * u;
      const y = box.top + box.height * v;
      const sample = (image && imageAt(image, x, y)) ?? behind(node, x, y, ambient);
      if (sample === undefined) return ambient;
      hasContent = true;
      return sample;
    });
    if (!hasContent) {
      const tone = node.closest<HTMLElement>('[data-surface]')?.dataset.surface;
      if (tone === 'light' || tone === 'dark') return { tone, mixed: false };
    }
    return resolveBackdrop(samples, previous);
  };
}
