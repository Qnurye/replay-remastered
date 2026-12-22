import { afterEach, describe, expect, it, vi } from 'vitest';
import { measureLensLabels, rasterizeLensLabels } from '../liquid-lens-labels';

describe('segmented lens labels', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('paints both previews from the same measured fonts, colors and dot geometry', () => {
    const style = {
      font: '500 13px Replay',
      letterSpacing: 'normal',
      columnGap: '6px',
      getPropertyValue: (key: string) => key === '--text-primary' ? '#123' : '#456',
    };
    const dot = { clientWidth: 7, backgroundColor: '#abc' };
    const buttons = [
      { ...style, querySelector: () => null },
      {
        ...style, font: '', fontWeight: '500', fontSize: '12px', fontFamily: 'Song',
        letterSpacing: '1px', querySelector: () => dot,
      },
    ];
    const track = { clientWidth: 206, clientHeight: 42, querySelectorAll: () => buttons } as unknown as HTMLElement;
    const computed = vi.fn(element => element);
    vi.stubGlobal('getComputedStyle', computed);
    const labels = measureLensLabels(track, [{ label: '按演绎' }, { label: '按作曲' }]);
    computed.mockClear();

    const runs: unknown[] = [];
    const ctx = {
      scale: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(),
      font: '', letterSpacing: '', fillStyle: '',
      measureText: () => ({ width: 36 }),
      fillText(text: string, x: number, y: number) {
        runs.push([text, x, y, this.font, this.letterSpacing, this.fillStyle]);
      },
    };
    vi.stubGlobal('OffscreenCanvas', class {
      constructor(readonly width: number, readonly height: number) {}
      getContext(type: string) { return type === '2d' ? ctx : null; }
      transferToImageBitmap() { return { width: this.width, height: this.height }; }
    });

    for (const index of [0, 1]) {
      expect(rasterizeLensLabels(labels, index, 2)).toEqual({ width: 412, height: 84 });
    }
    expect(computed).not.toHaveBeenCalled();
    expect(ctx.scale).toHaveBeenCalledWith(2, 2);
    expect(ctx.arc).toHaveBeenCalledWith(132, 21, 3.5, 0, 2 * Math.PI);
    expect(runs).toEqual([
      ['按演绎', 53, 21, '500 13px Replay', '0px', '#123'],
      ['按作曲', 159.5, 21, '500 12px Song', '1px', '#456'],
      ['按演绎', 53, 21, '500 13px Replay', '0px', '#456'],
      ['按作曲', 159.5, 21, '500 12px Song', '1px', '#123'],
    ]);
  });

  it('keeps the DOM fallback when the track is collapsed or the canvas has no drawing context', () => {
    const item = { text: 'A', font: '13px Replay', spacing: '0px', primary: '#fff', secondary: '#ccc', dot: null };
    const labels = { width: 0, height: 42, items: [item] };
    const getContext = vi.fn(() => null);
    vi.stubGlobal('OffscreenCanvas', class {
      getContext = getContext;
    });
    expect(rasterizeLensLabels(labels, 0, 2)).toBeUndefined();
    expect(getContext).not.toHaveBeenCalled();
    expect(rasterizeLensLabels({ ...labels, width: 160 }, 0, 2)).toBeUndefined();
    expect(getContext).toHaveBeenCalledWith('2d');
  });
});
