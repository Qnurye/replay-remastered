import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackdropSampler, resolveBackdrop } from '../glass-backdrop';
import { artworkSampler, colorLayer } from '../glass-lighting';

const box = { left: 0, top: 0, width: 148, height: 48 };
const rect = { ...box, right: box.width, bottom: box.height };

function surface(tone?: 'light' | 'dark') {
  const icon = {};
  const node = {
    contains: (element: unknown) => element === icon,
    closest: () => tone ? { dataset: { surface: tone } } : null,
  } as unknown as HTMLElement;
  return { icon, node };
}

function layer(backgroundColor: string) {
  return { backgroundColor, hasAttribute: () => false };
}

function useLayers(elementsFromPoint: (x: number, y: number) => unknown[]) {
  vi.stubGlobal('document', { elementsFromPoint });
  vi.stubGlobal('getComputedStyle', (element: unknown) => element);
  vi.stubGlobal('HTMLImageElement', class {});
}

describe('glass backdrop', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stays in the current tone on intermediate backgrounds until a clear crossover', () => {
    expect(resolveBackdrop([0.51], 'dark').tone).toBe('dark');
    expect(resolveBackdrop([0.49], 'light').tone).toBe('light');
    expect(resolveBackdrop([0.62], 'dark').tone).toBe('light');
    expect(resolveBackdrop([0.37], 'light').tone).toBe('dark');
  });

  it('preserves the predominant tone across a small highlight and detects mixed content', () => {
    expect(resolveBackdrop([1, 0.14, 0.15, 0.2, 0.23])).toEqual({ tone: 'dark', mixed: true });
    expect(resolveBackdrop([0.82, 0.76, 0.85])).toEqual({ tone: 'light', mixed: false });
  });

  it('measures only what is behind each control, including translucent layers', () => {
    const { icon, node } = surface();
    const sheen = layer('rgba(255, 255, 255, .22)');
    const dark = layer('#111');
    const bright = layer('color(srgb 1 1 1)');
    useLayers(x => [bright, icon, sheen, x < 160 ? dark : bright]);
    const sample = createBackdropSampler();
    expect(sample(node, box, 'floating', 0.95).tone).toBe('dark');
    expect(sample(node, { ...box, left: 200 }, 'floating', 0.95).tone).toBe('light');
    expect(colorLayer('#fff0')?.alpha).toBe(0);
    expect(colorLayer('#00000080')?.alpha).toBeCloseTo(0.5);
  });

  it('ignores an occluding sheet and falls back to the slide for missing hits', () => {
    const { node } = surface();
    useLayers(() => [layer('#000')]);
    expect(createBackdropSampler()(node, box, 'floating', 0.85)).toEqual({ tone: 'light', mixed: false });
  });

  it('uses the slide contrast on bare backgrounds even inside the hysteresis band', () => {
    for (const tone of ['light', 'dark'] as const) {
      const { node, icon } = surface(tone);
      useLayers(() => [icon, layer('rgba(0, 0, 0, 0)')]);
      const previous = tone === 'light' ? 'dark' : 'light';
      expect(createBackdropSampler()(node, box, 'floating', 0.55, previous)).toEqual({ tone, mixed: false });
    }
  });

  it('keeps local contrast and hysteresis when content crosses a light slide', () => {
    const { node, icon } = surface('light');
    useLayers(() => [icon, layer('#888')]);
    expect(createBackdropSampler()(node, box, 'floating', 0.9, 'dark')).toEqual({ tone: 'dark', mixed: false });
  });

  it('handles local changes within a single cover without reading pixels on each frame', () => {
    const data = new Uint8ClampedArray(256);
    for (let i = 0; i < 64; i++) data.fill(i % 8 < 4 ? 0 : 255, 4 * i, 4 * i + 3);
    const getImageData = vi.fn(() => ({ data }));
    const ctx = { drawImage: vi.fn(), getImageData };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
    const img = {
      src: 'split-cover', complete: true, naturalWidth: 320, dataset: {}, getBoundingClientRect: () => rect,
    } as unknown as HTMLImageElement;
    expect(artworkSampler(img)(8, 20)).toBe(0);
    expect(artworkSampler(img)(120, 20)).toBeCloseTo(1);
    expect(artworkSampler(img)(200, 20)).toBeUndefined();
    expect(getImageData).toHaveBeenCalledTimes(1);
  });

  it('uses the artwork color if a remote cover cannot be read', () => {
    const getImageData = vi.fn(() => { throw new Error('SecurityError'); });
    const ctx = { drawImage: vi.fn(), getImageData };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
    const img = {
      src: 'opaque-cover', complete: true, naturalWidth: 320, dataset: { artworkColor: '#fff' }, getBoundingClientRect: () => rect,
    } as unknown as HTMLImageElement;
    expect(artworkSampler(img)(8, 20)).toBeCloseTo(1);
    expect(artworkSampler(img)(92, 20)).toBeCloseTo(1);
    expect(getImageData).toHaveBeenCalledTimes(1);
  });
});
