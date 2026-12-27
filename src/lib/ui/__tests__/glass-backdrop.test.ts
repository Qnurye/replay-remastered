import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSlidePalette, contrastRatio, relativeLuminance } from '../../color';
import { createBackdropSampler, declaredTone, resolveBackdrop, sceneTone, toneOfLuminance } from '../glass-backdrop';
import { artworkSampler, parseColor } from '../glass-lighting';

const box = { left: 0, top: 0, width: 148, height: 48 };
const rect = { ...box, right: box.width, bottom: box.height };
const INK = { dark: '#fcfcfd', light: '#101013' } as const;

class Picture {
  src = 'cover';
  complete = true;
  naturalWidth = 320;
  dataset: Record<string, string> = {};
  backgroundColor = 'rgba(0, 0, 0, 0)';
  hasAttribute = () => false;
  getBoundingClientRect = () => rect;
  constructor(source: string, artworkColor?: string) {
    this.src = source;
    if (artworkColor) this.dataset.artworkColor = artworkColor;
  }
}

class Drawing {
  backgroundColor = 'rgba(0, 0, 0, 0)';
  hasAttribute = () => false;
}

function paletteOf(bgColor: string) {
  return buildSlidePalette({ url: '', bgColor, textColor1: '#ffffff', textColor2: '#cccccc', textColor3: '#999999', textColor4: '#666666' });
}

function surface(bg = '#11100f', image?: Picture) {
  const icon = {};
  const node = {
    bg,
    contains: (element: unknown) => element === icon,
    parentElement: { querySelector: () => image ?? null },
  } as unknown as HTMLElement;
  return { icon, node };
}

function layer(backgroundColor: string) {
  return { backgroundColor, hasAttribute: () => false };
}

function useScene(elementsFromPoint: (x: number, y: number) => unknown[], pixels?: (source: string) => Uint8ClampedArray | null) {
  const reads = vi.fn();
  vi.stubGlobal('HTMLImageElement', Picture);
  vi.stubGlobal('HTMLCanvasElement', Drawing);
  vi.stubGlobal('HTMLVideoElement', class {});
  vi.stubGlobal('getComputedStyle', (element: { bg?: string }) => ({
    ...element,
    getPropertyValue: () => element.bg ?? '',
  }));
  vi.stubGlobal('document', {
    elementsFromPoint,
    createElement: () => {
      let source = '';
      return {
        getContext: () => ({
          drawImage: (image: Picture) => { source = image.src; },
          getImageData: () => {
            reads(source);
            const data = pixels?.(source);
            if (!data) throw new Error('SecurityError');
            return { data };
          },
        }),
      };
    },
  });
  return reads;
}

function flat(value: number) {
  const data = new Uint8ClampedArray(256);
  for (let i = 0; i < 64; i++) data.fill(value, 4 * i, 4 * i + 3);
  return data;
}

describe('glass tone', () => {
  it.each([
    ['a dark album', '#0c0c0e', 'dark'],
    ['a mid-dark album', '#6f6f6f', 'dark'],
    ['a saturated dark album', '#ab222d', 'dark'],
    ['a mid-light album', '#7c7c7c', 'light'],
    ['a light album', '#e6c84f', 'light'],
  ] as const)('gives %s the ink its palette was built for', (_, bgColor, tone) => {
    const palette = paletteOf(bgColor);
    expect(palette.isDark).toBe(tone === 'dark');
    expect(toneOfLuminance(relativeLuminance(palette.sourceBg))).toBe(tone);
    expect(toneOfLuminance(relativeLuminance(palette.bg))).toBe(tone);
    expect(contrastRatio(palette.bg, INK[tone])).toBeGreaterThanOrEqual(4.5);
    expect(declaredTone({ dataset: { artworkColor: bgColor } } as unknown as HTMLImageElement)).toBe(tone);
  });

  it('reads the tone of a control from the page it sits on', () => {
    const inside = (tone?: string) => ({ closest: () => tone ? { dataset: { surface: tone } } : null }) as unknown as Element;
    expect(sceneTone(inside('light'))).toBe('light');
    expect(sceneTone(inside('dark'))).toBe('dark');
    expect(sceneTone(inside())).toBe('dark');
  });

  it('follows the predominant backdrop and asks for a veil when the ink would not hold', () => {
    expect(resolveBackdrop([0.9, 0.02, 0.03, 0.04, 0.05])).toEqual({ tone: 'dark', mixed: true });
    expect(resolveBackdrop([0.62, 0.52, 0.7])).toEqual({ tone: 'light', mixed: false });
    expect(resolveBackdrop([0.02, 0.05, 0.09])).toEqual({ tone: 'dark', mixed: false });
    expect(resolveBackdrop([0.7, 0.02])).toEqual({ tone: 'light', mixed: true });
  });

  it('never carries a tone over from an earlier page', () => {
    expect(resolveBackdrop([0.17]).tone).toBe('dark');
    expect(resolveBackdrop([0.19]).tone).toBe('light');
  });

  it('fades in a floating shadow only as the measured background approaches white', () => {
    const opacity = (sample: number) => resolveBackdrop([sample], 'floating').shadowOpacity;
    expect(opacity(0)).toBe(0);
    expect(opacity(0.55)).toBe(0);
    expect(opacity(0.75)).toBeCloseTo(0.5);
    expect(opacity(0.95)).toBe(1);
    expect(opacity(1)).toBe(1);
    expect(resolveBackdrop([0.6, 0.9], 'floating').shadowOpacity).toBeCloseTo(0.5);
    expect(resolveBackdrop([1], 'artwork').shadowOpacity).toBeUndefined();
    expect(resolveBackdrop([1], 'surface').shadowOpacity).toBeUndefined();
  });
});

describe('glass backdrop', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('leaves a control on the bare page to the page palette', () => {
    const { node, icon } = surface('#d7cfbf');
    useScene(() => [icon, layer('rgba(0, 0, 0, 0)')]);
    expect(createBackdropSampler()(node, box, 'floating')).toEqual({ mixed: false });
  });

  it('measures only what is behind each control, including translucent layers', () => {
    const { icon, node } = surface('#f2f2f2');
    const sheen = layer('rgba(255, 255, 255, .22)');
    const dark = layer('#111');
    const bright = layer('color(srgb 1 1 1)');
    useScene(x => [bright, icon, sheen, x < 160 ? dark : bright]);
    const sample = createBackdropSampler();
    expect(sample(node, box, 'floating')).toEqual({ tone: 'dark', mixed: false, shadowOpacity: 0 });
    expect(sample(node, { ...box, left: 200 }, 'floating')).toEqual({ tone: 'light', mixed: false, shadowOpacity: 1 });
    expect(parseColor('#fff0')?.alpha).toBe(0);
    expect(parseColor('#00000080')?.alpha).toBeCloseTo(0.5);
  });

  it('ignores a sheet above the control and stops at the page', () => {
    const { node, icon } = surface('#f2f2f2');
    const page = { backgroundColor: '#000', hasAttribute: (name: string) => name === 'data-surface' };
    useScene(() => [layer('#000'), icon, page, layer('#000')]);
    expect(createBackdropSampler()(node, box, 'floating')).toEqual({ mixed: false });
  });

  it('turns to light ink over a dark cover it can read on a light page', () => {
    const { node, icon } = surface('#e6c84f');
    const cover = new Picture('readable-dark-cover', '#e6c84f');
    useScene(() => [icon, cover], () => flat(12));
    expect(createBackdropSampler()(node, box, 'floating')).toEqual({ tone: 'dark', mixed: false, shadowOpacity: 0 });
  });

  it('keeps its own veil over a dark cross-origin cover whose pixels cannot be read', () => {
    const { node, icon } = surface('#e6c84f');
    const cover = new Picture('https://is1-ssl.mzstatic.com/dark-cover.jpg', '#e6c84f');
    const reads = useScene(() => [icon, cover], () => null);
    const sample = createBackdropSampler();
    const result = sample(node, box, 'floating');
    expect(result).toMatchObject({ tone: 'light', mixed: true });
    expect(result.shadowOpacity).toBeGreaterThan(0);
    expect(sample(node, box, 'floating')).toEqual(result);
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it('keeps its own veil over a cover that has not loaded or declared a color', () => {
    const { node, icon } = surface('#0c0c0e');
    const cover = new Picture('pending-cover');
    cover.complete = false;
    useScene(() => [icon, cover]);
    expect(createBackdropSampler()(node, box, 'floating')).toEqual({ tone: undefined, mixed: true });
  });

  it('keeps its own veil over a canvas', () => {
    const { node, icon } = surface('#0c0c0e');
    useScene(() => [icon, new Drawing()]);
    expect(createBackdropSampler()(node, box, 'floating')).toEqual({ tone: undefined, mixed: true });
  });

  it('judges a control on a cover by that cover', () => {
    const cover = new Picture('split-cover', '#101010');
    const { node } = surface('#f2f2f2', cover);
    const data = new Uint8ClampedArray(256);
    for (let i = 0; i < 64; i++) data.fill(i % 8 < 4 ? 0 : 255, 4 * i, 4 * i + 3);
    useScene(() => [], () => data);
    const sample = createBackdropSampler();
    expect(sample(node, { left: 4, top: 8, width: 40, height: 32 }, 'artwork')).toEqual({ tone: 'dark', mixed: false });
    expect(sample(node, { left: 100, top: 8, width: 40, height: 32 }, 'artwork')).toEqual({ tone: 'light', mixed: false });
    expect(sample(node, { left: 54, top: 8, width: 40, height: 32 }, 'artwork').mixed).toBe(true);
  });

  it('falls back to the declared artwork color with a veil when a cover cannot be read', () => {
    const cover = new Picture('opaque-cover', '#101010');
    const { node } = surface('#f2f2f2', cover);
    useScene(() => [], () => null);
    expect(createBackdropSampler()(node, { left: 4, top: 8, width: 40, height: 32 }, 'artwork')).toEqual({ tone: 'dark', mixed: true });
  });

  it('reads each cover once and reports where its pixels are unknown', () => {
    const data = new Uint8ClampedArray(256);
    for (let i = 0; i < 64; i++) data.fill(i % 8 < 4 ? 0 : 255, 4 * i, 4 * i + 3);
    const reads = useScene(() => [], source => source === 'halved-cover' ? data : null);
    const readable = new Picture('halved-cover') as unknown as HTMLImageElement;
    expect(artworkSampler(readable)(8, 20)).toEqual({ color: { r: 0, g: 0, b: 0 }, known: true });
    expect(artworkSampler(readable)(120, 20)).toEqual({ color: { r: 255, g: 255, b: 255 }, known: true });
    expect(artworkSampler(readable)(200, 20)).toBeUndefined();
    const remote = new Picture('remote-cover', '#fff') as unknown as HTMLImageElement;
    expect(artworkSampler(remote)(8, 20)).toEqual({ color: { r: 255, g: 255, b: 255, alpha: 1 }, known: false });
    expect(artworkSampler(remote)(92, 20)?.known).toBe(false);
    expect(reads).toHaveBeenCalledTimes(2);
  });
});
