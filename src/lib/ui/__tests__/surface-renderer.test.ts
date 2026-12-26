import { afterEach, expect, it, vi } from 'vitest';
import { RIM_SAMPLES } from '../glass-lighting';
import { buildGlassShaderSources } from '../glass-shader';
import { CRYSTAL_MARGIN, normalizeCrystalConfig } from '../glass-surface';
import { surfaceRenderer } from '../surface-renderer';

vi.mock('../glass-shader', async importOriginal => ({
  ...await importOriginal<typeof import('../glass-shader')>(),
  createGlassProgram: () => (key: string) => key,
}));

function renderer(available = true) {
  vi.useFakeTimers();
  const gl = {
    isContextLost: () => false,
    drawArrays: vi.fn(), viewport: vi.fn(), texSubImage2D: vi.fn(),
    uniform1f: vi.fn(), uniform2f: vi.fn(), uniform3f: vi.fn(),
  };
  const postMessage = vi.fn();
  const context = vi.fn(() => available ? gl : null);
  const release = vi.fn();
  class Scratch extends EventTarget {
    width = 1;
    height = 1;
    getContext = context;
    transferToImageBitmap() {
      return { width: this.width, height: this.height, close: release };
    }
  }
  vi.stubGlobal('OffscreenCanvas', Scratch);
  const send = surfaceRenderer({ postMessage, setTimeout } as unknown as DedicatedWorkerGlobalScope);
  function attach(id: number, width: number, bitmap = true) {
    const present = vi.fn();
    const canvas = {
      getContext: (type: string) => type === '2d'
        ? { drawImage: present }
        : bitmap ? { transferFromImageBitmap: present } : null,
    } as unknown as OffscreenCanvas;
    send({ type: 'surface', id, canvas, config: normalizeCrystalConfig({ width, height: 40 }) });
    return present;
  }
  function stretch(id: number, input: Parameters<typeof normalizeCrystalConfig>[0]) {
    send({ type: 'surface', id, config: normalizeCrystalConfig(input) });
    return () => postMessage.mock.calls.filter(([message]) => message.type === 'frame' && message.id === id);
  }
  return { send, attach, stretch, context, postMessage, gl, release };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('leaves the CSS surface in place when workers cannot create a WebGL context', () => {
  const { context, postMessage, attach, gl } = renderer(false);
  attach(1, 48);
  attach(2, 128);
  expect(context).toHaveBeenCalledTimes(2);
  expect(postMessage.mock.calls).toEqual([['failed']]);
  expect(vi.getTimerCount()).toBe(0);
  expect(gl.drawArrays).not.toHaveBeenCalled();
});

it.each([true, false])('shares the physical finish and tone across both shader paths (WebGL2 %s)', modern => {
  const interactive = buildGlassShaderSources(modern, 'segmented').fragment;
  const handle = buildGlassShaderSources(modern, 'handle').fragment;
  expect(handle).toBe(interactive.replace('float handle = 0.0;', 'float handle = 1.0;'));
  expect(handle).toContain('float handle = 1.0;');
  const panel = buildGlassShaderSources(modern, 'surface').fragment;
  const projected = buildGlassShaderSources(modern, 'projection').fragment;
  const optics = interactive.split('uniform sampler2D')[0];
  expect(panel.split('uniform sampler2D')[0]).toBe(optics);
  expect(projected.split('uniform sampler2D')[0]).toBe(optics);
  for (const source of [interactive, projected]) {
    expect(source.slice(optics.length)).toContain('lensSample(p, normal, band, curve,');
  }
  const ground = optics.slice(optics.indexOf('vec3 barGround('), optics.indexOf('vec4 pillTint('));
  for (const name of ['glassRefraction', 'bodyTone', 'glassFinish']) expect(ground).toContain(name + '(');
  for (const name of ['barGround', 'barGlow', 'pillTint', 'barCast', 'glassHairline', 'shapeDistance', 'refractionCurve']) {
    expect(optics).toContain(name + '(');
    expect(panel.slice(optics.length)).toContain(name + '(');
    expect(interactive.slice(optics.length)).toContain(name + '(');
  }
  expect(panel).toContain('vec4 body = face * bodyAlpha;');
  expect(panel).toContain('if (within >= band) return body;');
  expect(panel).toContain('over(vec4(lit, 1.0) * rimAlpha, body) * cover');
  expect(panel).not.toContain('if (d <= -band) return vec4(0.0)');
});

it('reserves the refractive finish for floating controls on a shared context', () => {
  const { attach, gl, send } = renderer();
  attach(1, 38);
  attach(2, 360);
  send({ type: 'surface', id: 1, config: normalizeCrystalConfig({ width: 38, height: 38, refractive: true }) });
  vi.runAllTimers();
  expect(gl.uniform1f.mock.calls.filter(([name]) => name === 'refractive')).toEqual([
    ['refractive', 1], ['refractive', 0],
  ]);
});

it('updates the full material in place without leaking the previous palette or selection', () => {
  const { attach, send, gl, context } = renderer();
  attach(1, 120);
  attach(2, 48);
  vi.runAllTimers();
  const config = normalizeCrystalConfig({
    width: 120, height: 48, bgColor: '#ffffff', inkColor: '#000000', accentColor: '#0088ff',
    isDark: false, bodyAlpha: 0.78, selected: true,
  });
  send({ type: 'surface', id: 1, config });
  vi.runAllTimers();
  expect(context).toHaveBeenCalledTimes(1);
  expect(gl.uniform3f.mock.calls.slice(-3)).toEqual([
    ['paper', 1, 1, 1], ['ink', 0, 0, 0], ['accent', 0, 136 / 255, 1],
  ]);
  expect(gl.uniform1f).toHaveBeenCalledWith('bodyAlpha', 0.78);
  expect(gl.uniform1f).toHaveBeenCalledWith('selection', 1);
  gl.uniform1f.mockClear();
  send({ type: 'press', id: 2, x: 0.25 });
  vi.runAllTimers();
  expect(gl.uniform1f).toHaveBeenCalledWith('bodyAlpha', 1);
  expect(gl.uniform1f).toHaveBeenCalledWith('selection', 0);
  expect(gl.uniform1f).toHaveBeenCalledWith('light', 1);
  expect(gl.uniform1f).toHaveBeenCalledWith('touchX', 12);
  expect(vi.getTimerCount()).toBe(0);
});

it('starts a new reflection gently even after the renderer was idle for a slide turn', () => {
  const { attach, send, gl } = renderer();
  attach(1, 360);
  vi.runAllTimers();
  vi.advanceTimersByTime(800);
  const light: number[] = [];
  gl.texSubImage2D.mockImplementation((...args) => light.push(args.at(-1)[0]));
  send({ type: 'light', id: 1, rim: new Uint8Array(RIM_SAMPLES * 4).fill(255) });
  vi.runAllTimers();
  expect(light[0]).toBeGreaterThan(128);
  expect(light[0]).toBeLessThan(150);
  expect(light.at(-1)).toBe(255);
  expect(light).toEqual([...light].sort((a, b) => a - b));
});

it('tracks an uninterrupted press across a resize and eases back to rest on release', () => {
  const { attach, send, gl } = renderer();
  attach(1, 120);
  send({ type: 'press', id: 1, x: 0.8 });
  send({ type: 'surface', id: 1, config: normalizeCrystalConfig({ width: 240, height: 48 }) });
  vi.runAllTimers();
  expect(gl.uniform1f).toHaveBeenCalledWith('touchX', 192);
  expect(gl.uniform1f).toHaveBeenCalledWith('light', 1);
  gl.uniform1f.mockClear();
  send({ type: 'press', id: 1, x: null });
  vi.runAllTimers();
  expect(gl.uniform1f).toHaveBeenCalledWith('light', 0);
  expect(vi.getTimerCount()).toBe(0);
});

it('updates both edge radii when a drawer becomes a centered dialog', () => {
  const { attach, send, gl } = renderer();
  attach(1, 360);
  for (const [radius, bottomRadius] of [[23, 0], [38, 38]]) {
    send({ type: 'surface', id: 1, config: normalizeCrystalConfig({ width: 360, height: 420, radius, bottomRadius }) });
    vi.runOnlyPendingTimers();
    expect(gl.uniform2f).toHaveBeenCalledWith('radii', radius, bottomRadius);
  }
});

it('maps each axis of the rounded bitmap back to the entire CSS surface', () => {
  const { attach, send, gl } = renderer();
  attach(1, 414.5);
  const config = normalizeCrystalConfig({ width: 414.5, height: 202.25, dpr: 1.25 });
  send({ type: 'surface', id: 1, config });
  vi.runOnlyPendingTimers();
  const width = config.width + 2 * CRYSTAL_MARGIN;
  const height = config.height + 2 * CRYSTAL_MARGIN;
  const w = Math.round(width * config.dpr);
  const h = Math.round(height * config.dpr);
  expect(gl.viewport).toHaveBeenCalledWith(0, 0, w, h);
  expect(gl.uniform2f).toHaveBeenCalledWith('pixelSize', width / w, height / h);
});

it('shares one WebGL context, presents the right sizes and stops after the first frame', () => {
  const { attach, context, postMessage, gl, send } = renderer();
  const small = attach(1, 48);
  const wide = attach(2, 240);
  vi.runOnlyPendingTimers();
  expect(context).toHaveBeenCalledTimes(1);
  expect(gl.drawArrays).toHaveBeenCalledTimes(2);
  expect(small).toHaveBeenCalledWith(expect.objectContaining({ width: 48 + 2 * CRYSTAL_MARGIN }));
  expect(wide).toHaveBeenCalledWith(expect.objectContaining({ width: 240 + 2 * CRYSTAL_MARGIN }));
  expect(postMessage.mock.calls.map(([message]) => message)).toEqual([{ id: 1, type: 'ready' }, { id: 2, type: 'ready' }]);
  send({ type: 'surface', id: 1, config: normalizeCrystalConfig({ width: 82, height: 40 }) });
  vi.runOnlyPendingTimers();
  expect(small).toHaveBeenCalledTimes(2);
  expect(wide).toHaveBeenCalledTimes(1);
  expect(postMessage).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('pauses in the background, coalesces light changes and ignores released canvases', () => {
  const { attach, send, gl, release } = renderer();
  send({ type: 'visibility', hidden: true });
  const removed = attach(1, 48);
  const kept = attach(2, 128, false);
  send({ type: 'dispose', id: 1 });
  const rim = new Uint8Array(RIM_SAMPLES * 4).fill(173);
  send({ type: 'light', id: 1, rim });
  send({ type: 'light', id: 2, rim });
  expect(vi.getTimerCount()).toBe(0);
  send({ type: 'visibility', hidden: false });
  send({ type: 'light', id: 2, rim });
  expect(vi.getTimerCount()).toBe(1);
  vi.runAllTimers();
  expect(removed).not.toHaveBeenCalled();
  expect(kept.mock.calls.length).toBeGreaterThan(1);
  expect(gl.texSubImage2D.mock.calls.at(-1)?.at(-1)).toEqual(rim);
  expect(release.mock.calls.length).toBe(kept.mock.calls.length);
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  { height: 65, radius: 18, dpr: 2, cap: 68 },
  { height: 334.28125, radius: 18, dpr: 2, cap: 68 },
  { height: 90, radius: 8, dpr: 1.5, cap: 49 },
  { height: 24, radius: 999, dpr: 1, cap: 27 },
])('hands a stretchable surface its whole frame and corner depth at height $height', ({ height, radius, dpr, cap }) => {
  const { stretch, gl, release, postMessage } = renderer();
  const frames = stretch(1, { width: 350, height, radius, dpr });
  vi.runOnlyPendingTimers();
  const [[message, transfer]] = frames();
  expect(message).toEqual({ type: 'frame', id: 1, frame: expect.anything(), cap, dpr });
  expect(message.frame).toMatchObject({ width: 382 * dpr, height: Math.round((height + 32) * dpr) });
  expect(message.frame.height - 2 * cap).toBeGreaterThan(0);
  expect(transfer).toEqual([message.frame]);
  expect(postMessage.mock.calls.at(-1)?.[0]).toEqual({ type: 'ready', id: 1 });
  expect(gl.drawArrays).toHaveBeenCalledTimes(1);
  expect(release).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps one frame in flight per stretched surface without slowing its light or its neighbours', () => {
  const { stretch, attach, send, gl } = renderer();
  const frames = stretch(1, { width: 350, height: 65 });
  const neighbour = attach(2, 120);
  vi.runOnlyPendingTimers();
  const rim = new Uint8Array(RIM_SAMPLES * 4).fill(255);
  send({ type: 'light', id: 1, rim });
  send({ type: 'light', id: 2, rim });
  vi.advanceTimersByTime(2000);
  expect(frames()).toHaveLength(1);
  expect(neighbour.mock.calls.length).toBeGreaterThan(4);
  expect(vi.getTimerCount()).toBe(0);
  send({ type: 'presented', id: 1 });
  vi.runAllTimers();
  expect(frames()).toHaveLength(2);
  expect(gl.texSubImage2D.mock.calls.at(-1)?.at(-1)).toEqual(rim);
  expect(vi.getTimerCount()).toBe(0);
});

it('stops waiting for a stretched surface that was released before its frame was presented', () => {
  const { stretch, send } = renderer();
  const frames = stretch(1, { width: 350, height: 65 });
  vi.runOnlyPendingTimers();
  send({ type: 'press', id: 1, x: 0.5 });
  vi.advanceTimersByTime(40);
  expect(vi.getTimerCount()).toBe(1);
  send({ type: 'dispose', id: 1 });
  send({ type: 'presented', id: 1 });
  vi.runAllTimers();
  expect(frames()).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(0);
});
