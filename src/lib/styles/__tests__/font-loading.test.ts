import { afterEach, describe, expect, it, vi } from 'vitest';
import { onFontsReady, prepareCanvasFonts, watchFontFallbacks } from '../font-loading';

function pendingFonts() {
  let finish!: () => void;
  const ready = new Promise<void>(resolve => { finish = resolve; });
  const fonts = Object.assign(new EventTarget(), { ready, status: 'loading' }) as unknown as FontFaceSet;
  return { fonts, finish };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('font rendering', () => {
  it.each(['Replay Catalog TC', 'Replay Catalog'])('loads %s on demand and keeps the other catalog available', async first => {
    const sc = vi.fn(() => ({}));
    const tc = vi.fn(() => ({}));
    vi.resetModules();
    vi.doMock('noto-sans-cjk-sc/regular.css', sc);
    vi.doMock('@fontsource/noto-sans-tc/400.css', tc);
    try {
      const { prepareCanvasFonts } = await import('../font-loading');
      const faces = ['Replay Catalog', 'Replay Catalog TC'].map(family => ({ family: `"${family}"`, status: 'unloaded' }));
      const fonts = Object.assign(faces, { ready: Promise.resolve() });
      vi.stubGlobal('document', { fonts });
      const ctx = { font: '12px serif', measureText: vi.fn() } as unknown as CanvasRenderingContext2D;
      const render = () => prepareCanvasFonts(ctx, new Map([['40px Inter', 'Replay']]));
      await render();
      expect(tc).not.toHaveBeenCalled();
      expect(sc).not.toHaveBeenCalled();
      const order = first === 'Replay Catalog TC' ? [1, 0] : [0, 1];
      faces[order[0]].status = 'loading';
      await render();
      expect([sc, tc][order[0]]).toHaveBeenCalledOnce();
      expect([sc, tc][order[1]]).not.toHaveBeenCalled();
      faces[order[1]].status = 'loaded';
      await render();
      expect(sc).toHaveBeenCalledOnce();
      expect(tc).toHaveBeenCalledOnce();
    } finally {
      vi.doUnmock('noto-sans-cjk-sc/regular.css');
      vi.doUnmock('@fontsource/noto-sans-tc/400.css');
    }
  });

  it('refreshes once per font batch even if the browser omits loadingdone', async () => {
    const { fonts, finish } = pendingFonts();
    const refresh = vi.fn();
    const unsubscribe = onFontsReady(refresh);
    const dispose = watchFontFallbacks(fonts);
    try {
      fonts.dispatchEvent(new Event('loading'));
      expect(refresh).not.toHaveBeenCalled();
      finish();
      await fonts.ready;
      expect(refresh).toHaveBeenCalledOnce();
      fonts.dispatchEvent(new Event('loadingdone'));
      await fonts.ready;
      expect(refresh).toHaveBeenCalledOnce();
      const next = pendingFonts();
      Object.assign(fonts, { ready: next.fonts.ready });
      fonts.dispatchEvent(new Event('loading'));
      next.finish();
      await fonts.ready;
      expect(refresh).toHaveBeenCalledTimes(2);
    } finally {
      unsubscribe();
      dispose();
    }
  });

  it('does not invalidate a removed surface or a disposed observer', async () => {
    const { fonts, finish } = pendingFonts();
    const refresh = vi.fn();
    const unsubscribe = onFontsReady(refresh);
    const dispose = watchFontFallbacks(fonts);
    dispose();
    fonts.dispatchEvent(new Event('loading'));
    finish();
    await fonts.ready;
    unsubscribe();
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each(['loading', 'error'])('waits for an in-flight face reported as %s when WebKit resolves ready early', async status => {
    vi.useFakeTimers();
    const { fonts: face, finish } = pendingFonts();
    const unused = vi.fn();
    const fonts = Object.assign([
      { family: 'Inter', status, loaded: face.ready },
      { family: 'Inter', status: 'unloaded', get loaded() { return unused(); } },
    ], { ready: Promise.resolve(), status: 'loading' });
    vi.stubGlobal('document', { fonts });
    const ctx = { font: '', measureText: vi.fn() } as unknown as CanvasRenderingContext2D;
    const paint = vi.fn();
    const prepared = prepareCanvasFonts(ctx, new Map([['600 42px Inter', 'Variation 5']])).then(paint);
    await vi.advanceTimersByTimeAsync(500);
    expect(paint).not.toHaveBeenCalled();
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(paint).toHaveBeenCalledOnce();
    expect(unused).not.toHaveBeenCalled();
    await prepared;
  });

  it('keeps export available on a slow connection and requests one repaint once fonts arrive', async () => {
    vi.useFakeTimers();
    const { fonts, finish } = pendingFonts();
    vi.stubGlobal('document', { fonts });
    const ctx = { font: '12px serif', measureText: vi.fn() } as unknown as CanvasRenderingContext2D;
    const repaint = vi.fn();
    const paint = vi.fn();
    const prepared = prepareCanvasFonts(ctx, new Map([['40px Inter', '夜曲 ♭']]), repaint).then(paint);
    expect(ctx.font).toBe('12px serif');
    expect(ctx.measureText).toHaveBeenCalledWith('夜曲 ♭');
    await vi.advanceTimersByTimeAsync(1000);
    expect(paint).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1300);
    await prepared;
    expect(paint).toHaveBeenCalledOnce();
    expect(repaint).not.toHaveBeenCalled();
    finish();
    await vi.runAllTimersAsync();
    expect(repaint).toHaveBeenCalledOnce();
  });
});
