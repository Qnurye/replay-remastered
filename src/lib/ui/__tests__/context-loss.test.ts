import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { normalizeCrystalConfig } from '../glass-surface';

function brokenContext(losesAt: number) {
  let compiled = 0;
  const lost = () => compiled >= losesAt;
  const known = {
    compileShader: () => { compiled++; },
    isContextLost: lost,
    getShaderParameter: () => !lost() && losesAt !== Infinity,
    getProgramParameter: () => !lost(),
    getShaderInfoLog: () => lost() ? null : 'invalid shader',
  };
  return new Proxy(known, { get: (methods, key) => Reflect.get(methods, key) ?? (() => ({})) });
}

function surface(gl: object) {
  return Object.assign(new EventTarget(), { width: 1, height: 1, getContext: () => gl });
}

async function start(name: string, message: (canvas: object) => object, losesAt: number) {
  const gl = brokenContext(losesAt);
  const scope = { postMessage: vi.fn(), close: vi.fn(), onmessage: (_: { data: object }) => {} };
  vi.stubGlobal('self', scope);
  vi.stubGlobal('OffscreenCanvas', function () { return surface(gl); });
  if (name === 'ribbon') await import('../../landing/ribbon.worker');
  else await import('../liquid-lens.worker');
  return { send: () => scope.onmessage({ data: message(surface(gl)) }), postMessage: scope.postMessage };
}

const workers = [
  ['ribbon', 'unavailable', (canvas: object) => ({ type: 'init', canvas, animated: true })],
  ['lens', 'failed', (canvas: object) => ({ type: 'layout', generation: 1, canvas, layout: { mode: 'handle', width: 80, height: 80, dpr: 1 } })],
  ['surface', 'failed', (canvas: object) => ({ type: 'surface', id: 1, canvas, config: normalizeCrystalConfig({ width: 80, height: 40 }) })],
] as const;

beforeEach(() => { vi.resetModules(); });
afterEach(() => vi.unstubAllGlobals());

for (const [name, reply, message] of workers) {
  it.each([0, 2])(`hands the ${name} to its fallback when the context is lost after %i shaders`, async losesAt => {
    const { send, postMessage } = await start(name, message, losesAt);
    expect(send).not.toThrow();
    expect(postMessage.mock.calls).toEqual([[reply]]);
  });

  it(`still reports an invalid ${name} shader on a working context`, async () => {
    const { send, postMessage } = await start(name, message, Infinity);
    if (name === 'ribbon') {
      const report = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        expect(send).not.toThrow();
        expect(postMessage.mock.calls).toEqual([[reply]]);
        expect(report.mock.calls).toEqual([['Ribbon shader failed', 'ribbon', 'vertex']]);
      } finally {
        report.mockRestore();
      }
      return;
    }
    expect(send).toThrow('invalid shader');
    expect(postMessage).not.toHaveBeenCalled();
  });
}
