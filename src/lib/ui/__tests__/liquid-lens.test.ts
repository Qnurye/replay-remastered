import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HDR_PEAK,
  RESTING_LIGHT,
  computeCornerLighting,
  createEmitterSampler,
  easeLighting,
  lumaOfColor,
  lumaOfHex,
  seamLighting,
  type GlassEmitter,
} from '../glass-lighting';
import { LENS_CONTEXT, createLensMachine, stepLensMachine } from '../liquid-lens.worker';
import { connectLens, segmentPress, settleOn, type LensMessage, type LensSettings } from '../liquid-lens-client';

import { createSpring, retargetSpring, stepSpring } from '../../motion/spring';
import {
  advanceDockSimulation, createDockSimulation, createFlex, createLift, fitDockSimulation, pressDock, pullDock,
  releaseDock, rubberBand, setLift, stepDockSimulation, stepFlex,
  stepLift, stretchBar, targetDock,
} from '../rida-physics';

const tick = { type: 'tick', seconds: 1 / 120 } as const;
const press = () => stepLensMachine(createLensMachine(4, 1), { type: 'down', x: 1.2, time: 0 });

describe('liquid lens', () => {
  it('uses the pressed button and its actual width when both options are in the first half of the track', () => {
    const options = [{ value: 'a' }, { value: 'b' }];
    const press = segmentPress(options, { value: 'b', offsetWidth: 92 }, 351, 130);
    expect(press).toEqual({ index: 1, extent: 92 });
    expect(segmentPress(options, { value: 'a', offsetWidth: 82 }, 351, 45)).toEqual({ index: 0, extent: 82 });
  });

  it('clamps presses on track padding and uses the equal-width slots without a button', () => {
    const options = [{ value: 'a' }, { value: 'b' }];
    expect(segmentPress(options, null, 206, -10)).toEqual({ index: 0, extent: 100 });
    expect(segmentPress(options, null, 206, 220)).toEqual({ index: 1, extent: 100 });
    expect(segmentPress(options, null, 206, 140)).toEqual({ index: 1, extent: 100 });
  });

  it('lifts on press without moving from the selected segment', () => {
    const start = press();
    const next = stepLensMachine(start, tick);
    expect(next.targetLift).toBe(1);
    expect(next.lift).toBeGreaterThan(start.lift);
    expect(next.lift).toBeLessThan(1);
    expect(next.position).toBe(1);
    expect(next.pressed).toBe(true);
  });

  it('preserves the grab offset and stretches in the direction of travel', () => {
    const right = stepLensMachine(press(), { type: 'move', x: 2, time: 100 });
    expect(right.position).toBeCloseTo(1.8);
    expect(right.velocity).toBeCloseTo(8);
    expect(right.stretch).toBeGreaterThan(0);
    const left = stepLensMachine(right, { type: 'move', x: 1.5, time: 150 });
    expect(left.position).toBeCloseTo(1.3);
    expect(left.stretch).toBeLessThan(0);
  });

  it.each([[-0.8, -0.28, 0], [4.2, 3.28, 3]])('rubber-bands at %s and keeps elastic tension', (x, position, index) => {
    let state = stepLensMachine(press(), { type: 'move', x, time: 20 });
    expect(state.position).toBeCloseTo(position);
    for (let i = 0; i < 120; i++) state = stepLensMachine(state, tick);
    expect(state.stretch).toBeCloseTo(Math.sign(position) * 0.25);
    expect(stepLensMachine(state, { type: 'up', time: 1100 }).target).toBe(index);
  });

  it('projects a quick fling but ignores stale velocity', () => {
    const drag = stepLensMachine(press(), { type: 'move', x: 1.55, time: 35 });
    expect(stepLensMachine(drag, { type: 'up', time: 40 }).target).toBe(2);
    expect(stepLensMachine(drag, { type: 'up', time: 300 }).target).toBe(1);
  });

  it('overshoots, snaps and emits exactly once before sleeping', () => {
    const lifted = stepLensMachine(press(), tick);
    const drag = stepLensMachine(lifted, { type: 'move', x: 1.9, time: 300 });
    let state = stepLensMachine(drag, { type: 'up', time: 450 });
    expect(state.targetLift).toBe(0);
    expect(state.target).toBe(2);
    let peak = state.position;
    for (let i = 0; i < 240 && !state.settled; i++) {
      state = stepLensMachine(state, tick);
      peak = Math.max(peak, state.position);
    }
    expect(peak).toBeGreaterThan(2);
    expect(state).toMatchObject({ position: 2, velocity: 0, lift: 0, settled: true, settledIndex: 2 });
    expect(stepLensMachine(state, tick).settledIndex).toBeUndefined();
  });

  it('settles immediately with reduced motion', () => {
    const state = stepLensMachine(press(), { type: 'select', index: 3 }, true);
    expect(state).toMatchObject({ position: 3, velocity: 0, lift: 0, stretch: 0, settled: true, settledIndex: 3 });
  });
});

describe('dock motion', () => {
  const dt = 1 / 120;

  it('catches up a passive selection after a delayed paint without skipping a new press', () => {
    const dock = createDockSimulation(140, 42, 2, 0);
    settleOn(dock, 1);
    const interrupted = advanceDockSimulation(dock, 0.1);
    expect(interrupted.pill.x).toBeGreaterThan(dock.start);
    expect(interrupted.pill.x).toBeLessThan(dock.start + dock.extent);
    const caughtUp = advanceDockSimulation(dock, 0.4);
    const reference = createDockSimulation(140, 42, 2, 0);
    settleOn(reference, 1);
    for (let i = 1; i < 60; i++) stepDockSimulation(reference, dt);
    expect(caughtUp.pill).toEqual(stepDockSimulation(reference, dt).pill);
    expect(Math.abs(dock.x.value - dock.x.target)).toBeLessThan(0.5);
    pressDock(dock, 0);
    const held = advanceDockSimulation(dock, 0.5);
    expect(held.lift).toBeGreaterThan(0);
    expect(held.lift).toBeLessThan(1);
    expect(dock.x.value).toBeGreaterThan(dock.width / 2);
  });

  it.each([0.75, 1, 1.4])('integrates damping ratio %s independently of frame rate', dampingRatio => {
    const spring = createSpring(0);
    retargetSpring(spring, 1, { dampingRatio, response: 0.42 });
    const single = { ...spring };
    stepSpring(single, 12 * dt);
    for (let i = 0; i < 12; i++) stepSpring(spring, dt);
    expect(spring.value).toBeCloseTo(single.value, 10);
    expect(spring.velocity).toBeCloseTo(single.velocity, 10);
    for (let i = 0; i < 300; i++) stepSpring(spring, dt);
    expect(spring).toMatchObject({ value: 1, velocity: 0, active: false });
  });

  it('waits for peak lift after a 40 ms tap', () => {
    const lift = createLift();
    setLift(lift, true);
    stepLift(lift, 0.04);
    setLift(lift, false);
    expect(lift.phase).toBe('waiting');
    for (let i = 0; i < 60 && lift.phase === 'waiting'; i++) stepLift(lift, dt);
    expect(lift.phase).toBe('falling');
    expect(lift.value.value).toBeGreaterThanOrEqual(0.972);
    for (let i = 0; i < 120; i++) stepLift(lift, dt);
    expect(lift.phase).toBe('resting');
    expect(lift.value.value).toBe(0);
  });

  it.each([[5, 32], [48, 11]])('keeps the lens lifted on a re-press after %i held and %i released frames', (held, gap) => {
    const dock = createDockSimulation(166, 42, 2, 0);
    const advance = (steps: number) => {
      let frame = stepDockSimulation(dock, dt);
      for (let i = 1; i < steps; i++) frame = stepDockSimulation(dock, dt);
      return frame;
    };
    pressDock(dock, 0);
    advance(held);
    releaseDock(dock, 0);
    const falling = advance(gap);
    expect(dock.lift.phase).toBe('falling');
    pressDock(dock, 1);
    const grabbed = advance(1);
    expect(grabbed.lift).toBeLessThan(falling.lift);
    expect(grabbed.pillAlpha).toBeLessThanOrEqual(falling.pillAlpha);
    expect(advance(240)).toMatchObject({ moving: false, lift: 1, lensAlpha: 1, pillAlpha: 0 });
    releaseDock(dock, 1);
    expect(advance(240)).toMatchObject({ moving: false, lift: 0, lensAlpha: 0, pillAlpha: 1 });
  });

  it('lags acceleration, deforms, trails and returns to neutral', () => {
    const f = createFlex(0);
    stepFlex(f, dt, 6, 120, 32, 1);
    expect(f.scaleX.value).toBe(1);
    for (let i = 2; i <= 12; i++) stepFlex(f, dt, i * 6, 120, 32, 1);
    expect(f.scaleX.value).toBeGreaterThan(1);
    expect(f.scaleY.value).toBeLessThan(1);
    expect(f.drift.value).toBeLessThan(0);
    for (let i = 0; i < 240; i++) stepFlex(f, dt, 72, 120, 32, 1);
    expect([f.scaleX.value, f.scaleY.value, f.drift.value]).toEqual([1, 1, 0]);
  });

  it('limits pull on both axes and squeezes across the pull', () => {
    expect(rubberBand(1e6)).toBeLessThan(5);
    expect(rubberBand(1e6)).toBeGreaterThan(4.99);
    expect(rubberBand(-50)).toBeCloseTo(-rubberBand(50));
    const bar = stretchBar(300, 40, 0, 0, rubberBand(-50));
    expect(bar.width).toBeLessThan(300);
    expect(bar.height).toBeGreaterThan(40);
    expect(bar.y).toBeCloseTo(20 - rubberBand(50) / 2);
  });

  it('keeps the light on the track even when dragging far outside it', () => {
    const dock = createDockSimulation(168, 40, 2, 0);
    pressDock(dock, 0);
    for (const x of [80, 900, -700, 28]) {
      pullDock(dock, x, 20);
      const frame = stepDockSimulation(dock, dt);
      expect(frame.touchX).toBe(Math.max(0, Math.min(168, x)));
    }
  });

  it('crossfades the pill, carries the lens with the bar and sleeps after release', () => {
    const d = createDockSimulation(300, 40, 3, 0);
    pressDock(d, 1);
    pullDock(d, 380, -60);
    let frame = stepDockSimulation(d, dt);
    expect(frame.lensAlpha).toBeCloseTo(0.2);
    for (let i = 0; i < 240; i++) {
      frame = stepDockSimulation(d, dt);
      if (frame.lift >= 0.5) expect(frame.pillAlpha).toBe(0);
    }
    expect(frame.moving).toBe(false);
    expect(frame.bar.width).toBeGreaterThan(300 * 1.047);
    expect(frame.lens.y).toBeLessThan(20);
    expect(frame.lensAlpha).toBe(1);
    releaseDock(d, 2, true);
    let overlap = false;
    for (let i = 0; i < 300; i++) {
      frame = stepDockSimulation(d, dt);
      overlap ||= frame.lensAlpha > 0 && frame.pillAlpha > 0;
      if (!frame.moving) break;
    }
    expect(overlap).toBe(true);
    expect(frame).toMatchObject({ moving: false, lift: 0, lensAlpha: 0, pillAlpha: 1,
      bar: { width: 300, height: 40 }, pill: { x: 248 } });
  });
});

describe('glass lighting', () => {
  afterEach(() => vi.unstubAllGlobals());

  const glass = { left: 0, top: 0, width: 240, height: 64 };
  const corners = ['tl', 'tr', 'bl', 'br'] as const;

  it('shares light probes across surfaces only until the next sample', () => {
    const box = { ...glass, right: 240, bottom: 64 } as DOMRectReadOnly;
    const surface = { contains: () => false } as unknown as HTMLElement;
    const transparent = { getAttribute: () => null, getBoundingClientRect: vi.fn() };
    const emitter = { getAttribute: () => '1', getBoundingClientRect: vi.fn(() => box) };
    const style = vi.fn(() => ({ backgroundColor: 'rgba(0, 0, 0, 0)' }));
    const select = vi.fn(() => [emitter]);
    vi.stubGlobal('document', { elementsFromPoint: () => [transparent, emitter], querySelectorAll: select });
    vi.stubGlobal('HTMLImageElement', class {});
    vi.stubGlobal('getComputedStyle', style);
    const sample = createEmitterSampler();
    expect(sample(surface, box)).toEqual([{ rect: box, luma: 1 }]);
    expect(sample(surface, box)).toHaveLength(1);
    expect(transparent.getBoundingClientRect).not.toHaveBeenCalled();
    expect(emitter.getBoundingClientRect).toHaveBeenCalledTimes(1);
    expect(style).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledTimes(1);
    const moved = { ...box, left: 40 };
    emitter.getBoundingClientRect.mockReturnValue(moved);
    expect(createEmitterSampler()(surface, box)).toEqual([{ rect: moved, luma: 1 }]);
  });

  it('reads luma from hex and opaque rgb colors only', () => {
    expect(lumaOfHex('#fff')).toBeCloseTo(1);
    expect(lumaOfHex('#000000')).toBe(0);
    expect(lumaOfHex('nope')).toBeUndefined();
    expect(lumaOfColor('rgba(255, 255, 255, 0.2)')).toBeUndefined();
    expect(lumaOfColor('rgb(255 255 255 / 80%)')).toBeCloseTo(1);
    expect(lumaOfColor('color(srgb 0 0 0)')).toBe(0);
  });

  it('rests at the editorial light without neighbors', () => {
    expect(computeCornerLighting(glass, [])).toEqual(RESTING_LIGHT);
  });

  it('lets a bright top-right emitter raise the top-right corner and pull the caustic toward it', () => {
    const emitter: GlassEmitter = { rect: { left: 230, top: -50, width: 90, height: 60 }, luma: 1 };
    const lit = computeCornerLighting(glass, [emitter], 0.08);
    expect(lit.tr).toBeGreaterThan(RESTING_LIGHT.tr * 4);
    expect(lit.tr).toBeLessThanOrEqual(HDR_PEAK);
    expect(lit.tr).toBeGreaterThan(lit.tl);
    expect(lit.x).toBeGreaterThan(80);
    expect(lit.y).toBeLessThan(20);
  });

  it('lets a dark top-left neighbor recede the top-left corner on a light page', () => {
    const emitter: GlassEmitter = { rect: { left: -70, top: -50, width: 80, height: 60 }, luma: 0 };
    const lit = computeCornerLighting(glass, [emitter], 0.92);
    expect(lit.tl).toBeLessThan(RESTING_LIGHT.tl * 0.3);
    expect(lit.br).toBeCloseTo(RESTING_LIGHT.br, 2);
    expect(lit.x).toBe(RESTING_LIGHT.x);
  });

  it('glides the highlight leftward as a bright surface intrudes across the glass', () => {
    const intrusions = [220, 180, 140, 100, 60, 20];
    const xs = intrusions.map((left) =>
      computeCornerLighting(glass, [{ rect: { left, top: -12, width: 400, height: 88 }, luma: 1 }], 0.08).x,
    );
    const tls = intrusions.map((left) =>
      computeCornerLighting(glass, [{ rect: { left, top: -12, width: 400, height: 88 }, luma: 1 }], 0.08).tl,
    );
    for (let step = 1; step < xs.length; step++) {
      expect(xs[step]).toBeLessThan(xs[step - 1]);
      expect(xs[step - 1] - xs[step]).toBeLessThan(25);
      expect(tls[step]).toBeGreaterThan(tls[step - 1]);
    }
    expect(xs[0]).toBeGreaterThan(95);
    expect(xs.at(-1)).toBeLessThan(70);
  });

  it('keeps every corner inside the HDR range', () => {
    const emitters: GlassEmitter[] = [
      { rect: { left: -20, top: -20, width: 300, height: 120 }, luma: 1 },
      { rect: { left: 0, top: 0, width: 60, height: 60 }, luma: 1 },
    ];
    const lit = computeCornerLighting(glass, emitters, 0);
    for (const corner of corners) {
      expect(lit[corner]).toBeGreaterThanOrEqual(0);
      expect(lit[corner]).toBeLessThanOrEqual(HDR_PEAK);
    }
  });

  it('eases toward the target and lands on it exactly', () => {
    const target = { ...RESTING_LIGHT, tr: 1.4, x: 90 };
    let current = { ...RESTING_LIGHT };
    const first = easeLighting(current, target, 0.3);
    expect(first.tr).toBeGreaterThan(current.tr);
    expect(first.tr).toBeLessThan(target.tr);
    for (let frame = 0; frame < 60 && current !== target; frame++) current = easeLighting(current, target, 0.3);
    expect(current).toBe(target);
  });

  it('tilts the seam light toward the brighter cover and follows the dragged seam', () => {
    const centered = seamLighting(0.04, 0.96, 50);
    expect(centered.axis[0]).toBeGreaterThan(0);
    expect(centered.axis[1]).toBeLessThan(0);
    expect(centered.right).toBeGreaterThan(1);
    expect(centered.left).toBeLessThan(centered.right);
    expect(centered.corners.tr).toBeGreaterThan(centered.corners.tl);
    const towardLeft = seamLighting(0.04, 0.96, 15);
    const towardRight = seamLighting(0.04, 0.96, 85);
    expect(towardLeft.axis[0]).toBeGreaterThan(centered.axis[0]);
    expect(towardRight.axis[0]).toBeLessThan(centered.axis[0]);
    expect(towardLeft.corners.x).toBeGreaterThan(towardRight.corners.x);
    expect(seamLighting(0.5, 0.5, 20).axis[0]).toBeCloseTo(0);
  });
});

describe('lens connection', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubBrowser() {
    const query = { matches: false, addEventListener() {}, removeEventListener() {} };
    const watched: { target: unknown; options: MutationObserverInit }[] = [];
    let measure: (entries: { target: unknown; contentRect: { width: number; height: number } }[]) => void = () => {};
    vi.stubGlobal('matchMedia', () => query);
    vi.stubGlobal('devicePixelRatio', 2);
    vi.stubGlobal('OffscreenCanvas', class {});
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: typeof measure) {
        measure = callback;
      }
      observe() {}
      disconnect() {}
    });
    vi.stubGlobal('MutationObserver', class {
      observe(target: unknown, options: MutationObserverInit) {
        watched.push({ target, options });
      }
      disconnect() {}
    });
    return { watched, measure: (...entries: Parameters<typeof measure>[0]) => measure(entries) };
  }

  function harness(reuse?: Parameters<typeof connectLens>[5]) {
    const { watched, measure } = stubBrowser();
    const posted: LensMessage[] = [];
    const worker = {
      postMessage: (message: LensMessage) => posted.push(message),
      terminate() {},
      onerror: null,
      onmessage: null,
    };
    const transfer = vi.fn(() => ({}));
    const stage = {};
    const track = { clientWidth: 252, clientHeight: 42, closest: () => stage };
    const canvas = {
      clientWidth: 300,
      clientHeight: 90,
      parentElement: track,
      transferControlToOffscreen: transfer,
    };
    const resize = (width: number) => measure({ target: canvas, contentRect: { width, height: 90 } });
    const state = { index: 0, highlight: 0, bgColor: '#11100f' };
    const rasterize = vi.fn(() => ({ close() {} }) as unknown as ImageBitmap);
    const settings = (): LensSettings => ({
      mode: 'segmented',
      count: 3,
      index: state.index,
      labels: `labels-${state.highlight}`,
      bgColor: state.bgColor,
      inkColor: '#f4efe8',
      accentColor: '#d9a066',
      isDark: true,
    });
    const show = vi.fn();
    const lens = connectLens(
      canvas as unknown as HTMLCanvasElement,
      () => worker as unknown as Worker,
      settings,
      show,
      rasterize,
      reuse,
    );
    return { show, lens, posted, transfer, canvas, track, stage, state, rasterize, resize, measure, watched };
  }

  it('transfers the canvas once and sends the first full layout', () => {
    const { posted, transfer } = harness();
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ type: 'layout', layout: { index: 0, width: 300, height: 90, dpr: 2 } });
  });

  it('ignores delayed readiness from the previous control on a reused canvas', () => {
    const postMessage = vi.fn();
    const worker = { postMessage } as unknown as Worker;
    const release = vi.fn();
    const first = harness({ worker, release });
    const oldFrame = postMessage.mock.calls[0][0];
    first.lens.destroy();
    expect(release).toHaveBeenCalledWith(worker);
    const second = harness({ worker, release });
    const nextFrame = postMessage.mock.calls[1][0];
    expect(second.transfer).not.toHaveBeenCalled();
    const ready = (generation: number) => worker.onmessage?.call(worker, { data: { type: 'ready', generation } } as MessageEvent);
    ready(oldFrame.generation);
    expect(second.show).not.toHaveBeenCalled();
    ready(nextFrame.generation);
    expect(second.show).toHaveBeenCalledWith(true);
    second.lens.destroy();
  });

  it('sends the highlighted labels with their new selection in a single frame', () => {
    const { lens, posted, state, rasterize } = harness();
    posted.length = 0;
    state.highlight = state.index = 1;
    lens.update();
    lens.update();
    expect(posted).toEqual([{ type: 'select', index: 1, labelBitmap: rasterize.mock.results.at(-1)?.value }]);
    expect(rasterize).toHaveBeenCalledTimes(2);
  });

  it('reuses preview labels when their tab is selected without resizing the canvas', () => {
    const { lens, posted, transfer, state, rasterize } = harness();
    posted.length = 0;
    state.highlight = 2;
    lens.update();
    expect(posted.map((message) => message.type)).toEqual(['labels']);
    state.index = 2;
    lens.update();
    expect(posted.map((message) => message.type)).toEqual(['labels', 'select']);
    expect(posted[1]).toEqual({ type: 'select', index: 2 });
    lens.update();
    expect(posted).toHaveLength(2);
    expect(posted.some((message) => message.type === 'layout')).toBe(false);
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(rasterize).toHaveBeenCalledTimes(2);
  });

  it('keeps preview labels live during drag and flushes the latest geometry and palette once after release', () => {
    const { lens, posted, state, transfer, resize } = harness();
    posted.length = 0;
    lens.setInteracting(true);
    lens.input({ type: 'down', x: 40, index: 0, time: 0 });
    resize(301);
    state.bgColor = '#223344';
    state.highlight = 1;
    lens.update();
    state.index = 1;
    resize(302);
    expect(posted.map(({ type }) => type)).toEqual(['down', 'labels']);
    lens.input({ type: 'up', index: 1, time: 100 });
    lens.setInteracting(false);
    lens.setInteracting(false);
    lens.update();
    expect(posted.map(({ type }) => type)).toEqual(['down', 'labels', 'up', 'layout']);
    expect(posted.at(-1)).toMatchObject({ layout: { width: 302, bgColor: '#223344', index: 1 } });
    expect(transfer).toHaveBeenCalledTimes(1);
  });

  it('drops transient resize changes when the original size returns before cancellation', () => {
    const { lens, posted, resize } = harness();
    lens.setInteracting(true);
    resize(301);
    resize(300);
    lens.setInteracting(false);
    expect(posted).toHaveLength(1);
  });

  it('only resends the layout when the canvas geometry changes', () => {
    const { lens, posted, transfer, resize } = harness();
    posted.length = 0;
    resize(320);
    lens.update();
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ type: 'layout', canvas: undefined, layout: { width: 320 } });
    expect(transfer).toHaveBeenCalledTimes(1);
  });

  it('reads its size from resize observations instead of measuring on every update', () => {
    const { lens, posted, canvas } = harness();
    posted.length = 0;
    canvas.clientWidth = 320;
    lens.update();
    lens.update();
    expect(posted).toHaveLength(0);
  });

  it('waits while its track is collapsed and draws once it has room', () => {
    const { posted, track, measure, resize } = harness();
    posted.length = 0;
    measure({ target: track, contentRect: { width: 0, height: 0 } });
    resize(320);
    expect(posted).toHaveLength(0);
    measure({ target: track, contentRect: { width: 252, height: 42 } });
    expect(posted.map(({ type }) => type)).toEqual(['layout']);
  });

  it('follows the page palette and its own tone without watching every ancestor', () => {
    const { watched, track, stage } = harness();
    expect(watched).toEqual([
      { target: track, options: { attributes: true, attributeFilter: ['data-glass-tone'] } },
      { target: stage, options: { attributes: true, attributeFilter: ['data-surface', 'style'] } },
    ]);
  });

  it('forwards taps straight to the worker', () => {
    const { lens, posted } = harness();
    posted.length = 0;
    lens.input({ type: 'down', x: 150, index: 1, time: 0 });
    lens.input({ type: 'up', x: 150, index: 1, dragged: false, time: 40 });
    expect(posted).toEqual([
      { type: 'down', x: 150, index: 1, time: 0 },
      { type: 'up', x: 150, index: 1, dragged: false, time: 40 },
    ]);
  });
});

describe('tab retargeting', () => {
  it('keeps a drag across the midpoint through a resize and fits the released selection', () => {
    const dock = createDockSimulation(184, 40, 2, 0);
    pressDock(dock, 0);
    targetDock(dock, 0.6, true);
    const target = dock.x.target;
    const held = fitDockSimulation(dock, 186, 42, 2, 0);
    expect(held).toBe(dock);
    expect(held.pressed).toBe(true);
    expect(held.x.target).toBe(target);
    releaseDock(held, 1, true);
    const resized = fitDockSimulation(held, 186, 42, 2, 1);
    expect(resized).toMatchObject({ pressed: false, width: 186, height: 42 });
    expect(resized.x.value).toBe(resized.start + resized.extent);
  });

  it('preserves release momentum at the same size and lets a pressed handle resize', () => {
    const dock = createDockSimulation(184, 40, 2, 0);
    pressDock(dock, 0);
    releaseDock(dock, 1, true);
    expect(fitDockSimulation(dock, 184, 40, 2, 1)).toBe(dock);
    const handle = createDockSimulation(24, 100, 1, 0, true);
    pressDock(handle, 0);
    expect(fitDockSimulation(handle, 24, 140, 1, 0, true).height).toBe(140);
  });

  it('leaves a released glide untouched when the committed tab arrives', () => {
    const dock = createDockSimulation(300, 40, 3, 0);
    pressDock(dock, 2);
    releaseDock(dock, 2, true);
    const tuning = dock.x.tuning;
    stepDockSimulation(dock, 1 / 120);
    const velocity = dock.x.velocity;
    expect(settleOn(dock, 2)).toBe(false);
    expect(dock.x.tuning).toBe(tuning);
    expect(dock.x.velocity).toBe(velocity);
  });

  it('retargets external selections but never while pressed', () => {
    const dock = createDockSimulation(300, 40, 3, 0);
    expect(settleOn(dock, 1)).toBe(true);
    expect(dock.x.target).toBe(dock.start + dock.extent);
    pressDock(dock, 1);
    expect(settleOn(dock, 2)).toBe(false);
    expect(dock.x.target).toBe(dock.start + dock.extent);
  });

  it('resolves a pure tap to the pressed segment', () => {
    const options = [{ value: 'a' }, { value: 'b' }, { value: 'c' }];
    expect(segmentPress(options, { value: 'c', offsetWidth: 96 }, 300, 12)).toEqual({ index: 2, extent: 96 });
    expect(segmentPress(options, null, 300, 151)).toEqual({ index: 1, extent: 98 });
  });
});

describe('lens surface on WebKit', () => {
  const css = readFileSync('src/lib/styles/liquid-lens-segmented.css', 'utf8');
  const rule = (selector: string) => {
    const start = css.indexOf(`${selector} {`);
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
  };

  it('keeps the drawing buffer so the offscreen canvas never flashes an opaque frame', () => {
    expect(LENS_CONTEXT).toMatchObject({ alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  });

  it('paints the lens canvas over a transparent backdrop', () => {
    expect(rule('.lens-seg .lens-canvas')).toContain('background: transparent');
  });

  it('keeps label metrics fixed when the preview crosses a segment boundary', () => {
    expect(rule('.lens-seg .lens-opt')).toContain('font-weight: 500');
    expect(rule('.lens-seg .lens-opt.highlight')).not.toContain('font-weight');
  });

  it('never draws a rectangular outline around the pill or its options', () => {
    expect(css).not.toMatch(/outline:\s*\d/);
    expect(rule('.lens-seg')).toContain('outline: none');
    expect(rule('.lens-seg .lens-opt')).toContain('outline: none');
    expect(rule('.lens-seg .lens-opt')).toContain('-webkit-tap-highlight-color: transparent');
  });

  it('shows a rounded accent ring only for keyboard focus outside a press', () => {
    const ring = rule('.lens-seg::after');
    expect(ring).toContain('border-radius: inherit');
    expect(ring).toContain('box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 70%, transparent)');
    expect(ring).toContain('opacity: 0');
    expect(rule('.lens-seg:not(.is-pressed):has(.lens-opt:focus-visible)::after')).toContain('opacity: 1');
  });
});
