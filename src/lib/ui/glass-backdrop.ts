import { contrastFromLum, isDarkLuminance, luminanceRgb } from '../color';
import { artworkSampler, parseColor, parseHex, type GlassRect, type Rgb, type Rgba } from './glass-lighting';
import { floatingShadowOpacity } from './glass-surface';

export type GlassTone = 'dark' | 'light';
export type BackdropKind = 'surface' | 'artwork' | 'floating';

export interface GlassBackdrop {
  tone?: GlassTone;
  mixed: boolean;
  shadowOpacity?: number;
}

interface Probe {
  luminance?: number;
  known: boolean;
}

const LEGIBLE_CONTRAST = 3;
const INK_LUMINANCE: Record<GlassTone, number> = { dark: 1, light: 0 };
const FALLBACK_AMBIENT: Rgb = { r: 17, g: 16, b: 15 };
const CIRCLE = [[0.5, 0.5], [0.34, 0.38], [0.66, 0.38], [0.34, 0.62], [0.66, 0.62]];
const PILL = [[0.5, 0.5], [0.14, 0.4], [0.32, 0.6], [0.68, 0.4], [0.86, 0.6]];

const luminanceOf = ({ r, g, b }: Rgb) => luminanceRgb(Math.round(r), Math.round(g), Math.round(b));

export function toneOfLuminance(luminance: number): GlassTone {
  return isDarkLuminance(luminance) ? 'dark' : 'light';
}

export function sceneTone(node: Element): GlassTone {
  return node.closest<HTMLElement>('[data-surface]')?.dataset.surface === 'light' ? 'light' : 'dark';
}

export function declaredTone(image: HTMLImageElement | null | undefined): GlassTone | undefined {
  const color = parseHex(image?.dataset.artworkColor ?? '');
  return color && toneOfLuminance(luminanceOf(color));
}

export function resolveBackdrop(samples: readonly number[], kind: BackdropKind = 'surface'): GlassBackdrop {
  const dark = samples.filter(isDarkLuminance).length;
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  const tone = dark * 2 === samples.length ? toneOfLuminance(mean) : dark * 2 > samples.length ? 'dark' : 'light';
  const weakest = Math.min(...samples.map((value) => contrastFromLum(value, INK_LUMINANCE[tone])));
  return {
    tone, mixed: weakest < LEGIBLE_CONTRAST,
    shadowOpacity: kind === 'floating' ? floatingShadowOpacity(mean) : undefined,
  };
}

export function createBackdropSampler() {
  const layers = new Map<Element, Rgba | undefined>();
  const images = new Map<HTMLImageElement, ReturnType<typeof artworkSampler>>();

  function imageAt(image: HTMLImageElement, x: number, y: number) {
    let sample = images.get(image);
    if (!sample) {
      sample = artworkSampler(image);
      images.set(image, sample);
    }
    return sample(x, y);
  }

  function artworkProbe(image: HTMLImageElement, x: number, y: number): Probe | undefined {
    const sample = imageAt(image, x, y);
    return sample && { luminance: sample.color && luminanceOf(sample.color), known: sample.known };
  }

  function behind(node: HTMLElement, x: number, y: number, ambient: Rgb): Probe | undefined {
    const seen = { r: 0, g: 0, b: 0 };
    let below = false;
    let known = true;
    let remaining = 1;
    const cover = (color: Rgb, alpha: number) => {
      seen.r += remaining * alpha * color.r;
      seen.g += remaining * alpha * color.g;
      seen.b += remaining * alpha * color.b;
      remaining *= 1 - alpha;
    };
    for (const hit of document.elementsFromPoint(x, y)) {
      if (node.contains(hit)) {
        below = true;
        continue;
      }
      if (!below) continue;
      if (hit.hasAttribute('data-surface') || hit === document.body) break;
      if (hit instanceof HTMLImageElement) {
        const sample = imageAt(hit, x, y);
        if (sample) {
          known &&= sample.known;
          if (!sample.color) return { known: false };
          cover(sample.color, 1);
          break;
        }
      } else if (hit instanceof HTMLCanvasElement || hit instanceof HTMLVideoElement) {
        return { known: false };
      }
      if (!layers.has(hit)) layers.set(hit, parseColor(getComputedStyle(hit).backgroundColor));
      const layer = layers.get(hit);
      if (!layer?.alpha) continue;
      cover(layer, layer.alpha);
      if (remaining < 0.01) break;
    }
    if (remaining === 1) return;
    cover(ambient, 1);
    return { luminance: luminanceOf(seen), known };
  }

  return (node: HTMLElement, box: GlassRect, kind: BackdropKind): GlassBackdrop => {
    const image = kind === 'artwork' ? node.parentElement?.querySelector('img') : null;
    const ambient = parseColor(getComputedStyle(node).getPropertyValue('--bg')) ?? FALLBACK_AMBIENT;
    const bare = luminanceOf(ambient);
    const samples: number[] = [];
    let content = false;
    let informed = false;
    let known = true;
    for (const [u, v] of box.width > box.height * 2 ? PILL : CIRCLE) {
      const x = box.left + box.width * u;
      const y = box.top + box.height * v;
      const probe = (image && artworkProbe(image, x, y)) ?? behind(node, x, y, ambient);
      content ||= probe !== undefined;
      informed ||= probe?.luminance !== undefined;
      known &&= probe?.known ?? true;
      samples.push(probe?.luminance ?? bare);
    }
    if (!informed) return { mixed: content };
    const backdrop = resolveBackdrop(samples, kind);
    if (!known) backdrop.mixed = true;
    return backdrop;
  };
}
