import { afterEach, expect, it, vi } from 'vitest';
import { nativeGlassOptics } from '../glass-optics';

vi.mock('../glass-shader', () => ({ createGlassProgram: () => (key: string) => key }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('uses the projected lens on touch devices without changing other native glass', () => {
  vi.stubGlobal('window', { chrome: {}, matchMedia: () => ({ matches: true }) });
  vi.stubGlobal('CSS', { supports: () => true });
  expect(nativeGlassOptics()).toBe(true);
  expect(nativeGlassOptics(true)).toBe(false);
  vi.stubGlobal('window', { chrome: {}, matchMedia: () => ({ matches: false }) });
  expect(nativeGlassOptics(true)).toBe(true);
  vi.stubGlobal('window', {});
  expect(nativeGlassOptics(true)).toBe(false);
});

function output(width: number, height: number) {
  return {
    canvas: { width, height }, save: vi.fn(), resetTransform: vi.fn(), restore: vi.fn(),
    drawImage: vi.fn(), globalCompositeOperation: 'source-over',
  };
}

it('uses one WebGL drawing buffer and crops the right viewport for each button', async () => {
  const gl = {
    viewport: vi.fn(), texImage2D: vi.fn(), uniform1f: vi.fn(), uniform2f: vi.fn(),
    drawArrays: vi.fn(), isContextLost: () => false,
  };
  const surface = { width: 300, height: 150, getContext: vi.fn(() => gl) };
  vi.stubGlobal('document', { createElement: () => surface });
  const { refractDock } = await import('../dock-refraction');
  for (const [width, height] of [[240, 96], [96, 96], [76, 76]]) {
    const target = output(width, height);
    refractDock(target as unknown as CanvasRenderingContext2D);
    expect(gl.uniform2f).toHaveBeenLastCalledWith('viewport', width / 2, height / 2);
    expect(gl.texImage2D.mock.calls.at(-1)?.at(-1)).toBe(target.canvas);
    expect(target.drawImage).toHaveBeenCalledWith(surface, 0, 150 - height, width, height, 0, 0, width, height);
    expect(target.restore).toHaveBeenCalledOnce();
  }
  expect(surface.getContext).toHaveBeenCalledOnce();
  expect(gl.drawArrays).toHaveBeenCalledTimes(3);
});

it('keeps a clear center and reuses its edge mask when WebGL is unavailable', async () => {
  const target = output(96, 96);
  const data = new Uint8ClampedArray(96 * 96 * 4);
  const mask = { createImageData: () => ({ data }), putImageData: vi.fn() };
  vi.stubGlobal('document', { createElement: () => ({ getContext: (type: string) => type === '2d' ? mask : null }) });
  const { refractDock } = await import('../dock-refraction');
  refractDock(target as unknown as CanvasRenderingContext2D);
  refractDock(target as unknown as CanvasRenderingContext2D);
  expect(mask.putImageData).toHaveBeenCalledOnce();
  expect(data[(48 * 96 + 48) * 4 + 3]).toBe(0);
  expect(data[48 * 4 + 3]).toBeGreaterThan(240);
  expect(target.restore).toHaveBeenCalledTimes(2);
});
