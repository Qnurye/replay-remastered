import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const stages = [
  ['ribbon', 'vertex'], ['ribbon', 'fragment'], ['ribbon', 'link'],
  ['composite', 'vertex'], ['composite', 'fragment'], ['composite', 'link'],
] as const;

function context(failing?: number, lost = false, allocationFailure?: number) {
  const live = new Set<object>();
  let checks = 0;
  let allocations = 0;
  const create = () => {
    if (allocations++ === allocationFailure) return null;
    const item = {};
    live.add(item);
    return item;
  };
  const release = (item: object) => live.delete(item);
  const ready = () => checks++ !== failing;
  const known = {
    createShader: create, createProgram: create, deleteShader: release, deleteProgram: release,
    getShaderParameter: ready, getProgramParameter: ready, isContextLost: () => lost,
    getShaderInfoLog: () => 'invalid shader on a private driver',
    getProgramInfoLog: () => 'invalid shader on a private driver',
    getParameter: () => { throw new Error('unrelated failure'); },
  };
  const gl = new Proxy(known, { get: (methods, key) => Reflect.get(methods, key) ?? (() => ({})) });
  return { live, canvas: { width: 1, height: 1, getContext: () => gl as unknown as WebGL2RenderingContext } };
}

async function startWorker(canvas: object) {
  const scope = { postMessage: vi.fn(), onmessage: (_: { data: object }) => {} };
  vi.stubGlobal('self', scope);
  await import('../landing/ribbon.worker');
  return { postMessage: scope.postMessage, init: () => scope.onmessage({ data: { type: 'init', canvas, animated: true } }) };
}

const report = vi.fn();

beforeEach(() => {
  vi.resetModules();
  report.mockReset();
  vi.spyOn(console, 'error').mockImplementation(report);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(stages.map((stage, index) => [...stage, index] as const))('moves a worker ribbon to the page when its %s %s step fails', async (program, stage, index) => {
  const { canvas, live } = context(index);
  const { init, postMessage } = await startWorker(canvas);
  expect(init).not.toThrow();
  expect(postMessage.mock.calls).toEqual([['unavailable']]);
  expect(report.mock.calls).toEqual([['Ribbon shader failed', program, stage]]);
  expect(live.size).toBe(0);
});

it.each(stages.map((stage, index) => [...stage, index] as const))('throws the %s %s failure to a direct caller', async (program, stage, index) => {
  const { canvas, live } = context(index);
  const { createRibbonRenderer, RibbonShaderError } = await import('../landing/cover-ribbon');
  let failure: unknown;
  try {
    createRibbonRenderer(canvas, { animated: true }, vi.fn());
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeInstanceOf(RibbonShaderError);
  expect(failure).toMatchObject({ program, stage, message: expect.stringContaining('invalid shader') });
  expect(report).not.toHaveBeenCalled();
  expect(live.size).toBe(0);
});

it.each([0, 1, 2, 3, 4, 5])('handles a GPU allocation failure at resource %i', async index => {
  const { canvas, live } = context(undefined, false, index);
  const { init, postMessage } = await startWorker(canvas);
  expect(init).not.toThrow();
  expect(postMessage.mock.calls).toEqual([['unavailable']]);
  expect(report).toHaveBeenCalledOnce();
  expect(live.size).toBe(0);
});

it('leaves unrelated worker failures uncaught', async () => {
  const { init, postMessage } = await startWorker(context().canvas);
  expect(init).toThrow('unrelated failure');
  expect(postMessage).not.toHaveBeenCalled();
  expect(report).not.toHaveBeenCalled();
});

it('creates the lights on first use and reuses them until the ribbon is destroyed', async () => {
  const { canvas, live } = context();
  const gl = canvas.getContext();
  vi.spyOn(gl, 'getParameter').mockReturnValue(4);
  const programs = vi.spyOn(gl, 'createProgram');
  const { createRibbonRenderer } = await import('../landing/cover-ribbon');
  const renderer = createRibbonRenderer(canvas, { animated: false }, vi.fn());
  expect(programs).toHaveBeenCalledTimes(2);
  renderer?.receive({ type: 'lights', value: true });
  expect(live.size).toBe(3);
  renderer?.receive({ type: 'lights', value: false });
  renderer?.receive({ type: 'lights', value: true });
  expect(programs).toHaveBeenCalledTimes(3);
  renderer?.destroy();
  expect(live.size).toBe(0);
});

it.each([6, 7, 8])('keeps the covers when the optional lights fail at shader check %i', async index => {
  const { canvas, live } = context(index);
  vi.spyOn(canvas.getContext(), 'getParameter').mockReturnValue(4);
  const { createRibbonRenderer } = await import('../landing/cover-ribbon');
  const renderer = createRibbonRenderer(canvas, { animated: false }, vi.fn());
  expect(renderer).toBeDefined();
  renderer?.receive({ type: 'lights', value: true });
  expect(live.size).toBe(2);
  renderer?.destroy();
  expect(live.size).toBe(0);
});

it('does not blame the shader when the context is lost', async () => {
  const { init, postMessage } = await startWorker(context(1, true).canvas);
  expect(init).not.toThrow();
  expect(postMessage.mock.calls).toEqual([['unavailable']]);
  expect(report).not.toHaveBeenCalled();
});
