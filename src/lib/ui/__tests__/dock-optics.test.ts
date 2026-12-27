import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flyFrame, framePose, holdFrame, isFlying, RESTING_POSE } from '../../motion/stage-flight';
import { DOCK_HEIGHT, DOCK_PROGRESS_WIDTH } from '../dock-optics';
import { projectDock } from '../dock-projection';
import { GLASS_SCALE, glassBand, glassDisplacement } from '../glass-optics';
import { glassMap } from '../glass-map';
import { LENS_EDGE_SCALE, LENS_FALLOFF, LENS_SPLIT } from '../lens-optics';

vi.mock('../dock-refraction', () => ({ refractDock: vi.fn() }));

describe.each([DOCK_PROGRESS_WIDTH, DOCK_HEIGHT])('floating glass at %i CSS pixels', (width) => {
  const shape = { width, height: DOCK_HEIGHT, radius: DOCK_HEIGHT / 2 };
  const map = glassMap(shape);
  const displacement = glassDisplacement(shape);
  const w = GLASS_SCALE * width;
  const h = GLASS_SCALE * DOCK_HEIGHT;
  const pixel = (x: number, y: number) => {
    const offset = (y * w + x) * 4;
    return [...map.subarray(offset, offset + 4)];
  };

  it('keeps the central labels free of dispersion', () => {
    expect(map).toHaveLength(w * h * 4);
    expect(pixel(w / 2, h / 2)).toEqual([128, 128, 255, 255]);
  });

  it('bends each edge inward with symmetric displacement', () => {
    const top = pixel(w / 2, 0);
    const bottom = pixel(w / 2, h - 1);
    const left = pixel(0, h / 2);
    const right = pixel(w - 1, h / 2);
    expect(top[1]).toBeGreaterThan(128);
    expect(left[0] + right[0]).toBe(255);
    expect(top[1] + bottom[1]).toBe(255);
    expect(left[0]).toBe(top[1]);
    expect(top[2]).toBe(0);
  });

  it('follows the pressed tab lens at the same distance from both rims', () => {
    const band = glassBand({ width, height: DOCK_HEIGHT, radius: DOCK_HEIGHT / 2 });
    const pull = band * (1 - LENS_EDGE_SCALE);
    for (let y = 0; y < h / 2; y++) {
      const depth = (y + 0.5) / GLASS_SCALE;
      const curve = Math.max(0, 1 - depth / band) ** LENS_FALLOFF;
      const amount = pixel(w / 2, y)[1] / 255 - 0.5;
      expect(amount * displacement.red).toBeCloseTo((pull + LENS_SPLIT) * curve, 1);
      expect(amount * displacement.green).toBeCloseTo(pull * curve, 1);
      expect(amount * displacement.blue).toBeCloseTo((pull - LENS_SPLIT) * curve, 1);
    }
  });

  it('confines dispersion to the rim while defocus grows gradually around the rounded ends', () => {
    for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
      const sample = (depth: number) => {
        const radius = h / 2 - depth * GLASS_SCALE;
        const x = Math.floor(h / 2 - Math.cos(angle) * radius);
        const y = Math.floor(h / 2 - Math.sin(angle) * radius);
        const [r, g, mask] = pixel(x, y);
        const bend = Math.hypot(r / 255 - 0.5, g / 255 - 0.5);
        return { split: bend * (displacement.red - displacement.blue), defocus: mask / 255 };
      };
      expect(sample(0.5).split).toBeGreaterThan(2);
      expect(sample(3.5).split).toBeLessThan(0.7);
      expect(sample(6.5).split).toBeLessThan(0.1);
      expect(sample(0.5).defocus).toBeCloseTo(0, 2);
      expect(sample(6).defocus).toBeCloseTo(0.16, 1);
      expect(sample(12).defocus).toBeCloseTo(0.5, 1);
      expect(sample(18).defocus).toBeCloseTo(0.84, 1);
    }
  });
});

describe('projection across slide turns', () => {
  const WIDTH = 390;
  const LEFT = 20;
  const exit = { x: -40, opacity: 0 };
  const entry = { x: 14, opacity: 0 };
  const box = (left: number, top: number, width: number, height: number) =>
    ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

  class Surface {
    canvas = { width: 0, height: 0, dataset: {} as DOMStringMap, getBoundingClientRect: () => box(LEFT, 700, 200, 56), getContext: () => this };
    globalAlpha = 1;
    fillStyle = '';
    snapshots = 0;
    frames: { source: unknown; x: number; y: number; alpha: number }[][] = [];
    fills: { color: string; alpha: number }[] = [];
    roundRect() {}
    resetTransform() {}
    setTransform() {}
    clearRect() { this.snapshots += 1; }
    fillRect() {
      if (this.globalAlpha === 1) {
        this.frames.push([]);
        this.fills = [];
      }
      this.fills.push({ color: this.fillStyle, alpha: this.globalAlpha });
    }
    drawImage(source: unknown, x: number, y: number) {
      this.frames.at(-1)!.push({ source, x, y, alpha: this.globalAlpha });
    }
  }

  let observers: { notify: MutationCallback; watched: Map<unknown, MutationObserverInit> }[];
  let caches: Surface[];
  let slides: HTMLElement[];
  let output: Surface;
  let view: Window & { scrollY: number };
  let source: HTMLElement;
  let stop: () => void;

  function slide(background: string) {
    const attributes = new Set<string>();
    const node = Object.assign(new EventTarget(), {
      background,
      firstElementChild: null,
      children: [],
      bottom: 900,
      style: { removeProperty: vi.fn() },
      hasAttribute: (name: string) => attributes.has(name),
      toggleAttribute: (name: string, on: boolean) => on ? attributes.add(name) : attributes.delete(name),
      getBoundingClientRect: () => box(WIDTH * framePose(node).x / 100, -view.scrollY, WIDTH, node.bottom),
      animate: (_: Keyframe[], { duration }: { duration: number }) => {
        const start = performance.now();
        const animation = {
          onfinish: null as (() => void) | null,
          cancel: vi.fn(),
          get currentTime() { return Math.min(duration, performance.now() - start); },
        };
        setTimeout(() => animation.onfinish?.(), duration);
        return animation;
      },
    }) as unknown as HTMLElement & { bottom: number };
    return node;
  }

  function mutate(target: unknown, attributeName: string | null) {
    for (const { notify, watched } of observers) {
      const options = watched.get(target) ?? (slides.includes(target as HTMLElement) ? watched.get(source) : undefined);
      if (!options || attributeName && !options.attributeFilter?.includes(attributeName)) continue;
      notify([{ target, attributeName } as MutationRecord], {} as MutationObserver);
    }
  }

  function turn(leaving: HTMLElement, arriving: HTMLElement) {
    leaving.toggleAttribute('inert', true);
    arriving.toggleAttribute('inert', false);
    flyFrame(leaving, exit, {
      onSettle: () => {
        slides = slides.filter(candidate => candidate !== leaving);
        mutate(source, null);
      },
    });
    const mounted = !slides.includes(arriving);
    if (mounted) slides = [...slides, arriving];
    flyFrame(arriving, RESTING_POSE, mounted ? { from: entry } : {});
    mutate(source, null);
  }

  const layerOf = (color: string) => output.fills.find(fill => fill.color === color);
  const snapshots = () => caches.reduce((total, cache) => total + cache.snapshots, 0);

  beforeEach(() => {
    vi.useFakeTimers();
    observers = [];
    caches = [];
    output = new Surface();
    output.canvas.width = 400;
    output.canvas.height = 112;
    slides = [slide('red')];
    view = Object.assign(new EventTarget(), { scrollY: 0, matchMedia: () => ({ matches: false }) }) as never;
    vi.stubGlobal('window', view);
    vi.stubGlobal('document', Object.assign(new EventTarget(), {
      hidden: false,
      createElement: () => {
        const cache = new Surface();
        caches.push(cache);
        return cache.canvas;
      },
    }));
    vi.stubGlobal('getComputedStyle', (node: { background: string }) => ({ getPropertyValue: () => node.background }));
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => setTimeout(run, 16));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('MutationObserver', class {
      watched = new Map<unknown, MutationObserverInit>();
      constructor(public notify: MutationCallback) { observers.push(this); }
      observe(node: unknown, options: MutationObserverInit) { this.watched.set(node, options); }
      disconnect() { this.watched.clear(); }
    });
    source = Object.assign(new EventTarget(), { querySelectorAll: () => slides }) as never;
    const nav = Object.assign(new EventTarget(), { querySelectorAll: () => [output.canvas] }) as never;
    stop = projectDock(nav, source);
    vi.advanceTimersByTime(200);
  });

  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('stays painted from the first frame of a turn until well after it settles', () => {
    const [leaving] = slides;
    const arriving = slide('blue');
    expect(output.canvas.dataset.painted).toBe('');
    turn(leaving, arriving);
    let overlaps = 0;
    for (let elapsed = 0; elapsed < 1200; elapsed += 8) {
      vi.advanceTimersByTime(8);
      expect(output.canvas.dataset.painted).toBe('');
      expect(output.frames.at(-1)!.length).toBeGreaterThan(0);
      if (output.frames.at(-1)!.length === 2) overlaps += 1;
    }
    expect(overlaps).toBeGreaterThan(10);
    expect(slides).toEqual([arriving]);
    expect(output.fills).toEqual([{ color: 'blue', alpha: 1 }]);
    expect(output.frames.at(-1)).toMatchObject([{ x: -LEFT * GLASS_SCALE, alpha: 1 }]);
  });

  it('draws both cached slides at their live poses without a snapshot per frame', () => {
    const [leaving] = slides;
    const arriving = slide('blue');
    turn(leaving, arriving);
    vi.advanceTimersByTime(48);
    const before = snapshots();
    const frames = output.frames.length;
    vi.advanceTimersByTime(48);
    expect(output.frames.length).toBeGreaterThan(frames + 1);
    expect(snapshots()).toBe(before);
    mutate(arriving, 'style');
    const poses = [framePose(leaving), framePose(arriving)];
    const drawn = output.frames.at(-1)!;
    expect(drawn).toHaveLength(2);
    for (const [index, pose] of poses.entries()) {
      expect(drawn[index].alpha).toBeCloseTo(pose.opacity);
      expect(drawn[index].x).toBe(Math.round((WIDTH * pose.x / 100 - LEFT) * GLASS_SCALE));
    }
    expect(layerOf('blue')!.alpha).toBeCloseTo(poses[1].opacity / (poses[0].opacity + poses[1].opacity));
  });

  it('reverses from the visible blend and keeps the returning layer', () => {
    const [first] = slides;
    const second = slide('blue');
    turn(first, second);
    vi.advanceTimersByTime(96);
    mutate(first, 'style');
    const before = output.frames.at(-1)!;
    const fills = output.fills;
    turn(second, first);
    expect(output.frames.at(-1)).toEqual(before);
    expect(output.fills).toEqual(fills);
    vi.advanceTimersByTime(1200);
    expect(isFlying(first)).toBe(false);
    expect(slides).toEqual([first]);
    expect(output.canvas.dataset.painted).toBe('');
    expect(output.fills).toEqual([{ color: 'red', alpha: 1 }]);
  });

  it('follows a dragged slide without capturing it again', () => {
    const [held] = slides;
    const before = snapshots();
    holdFrame(held, { x: -10, opacity: 0.8 });
    mutate(held, 'style');
    expect(output.frames.at(-1)).toMatchObject([{ x: (-39 - LEFT) * GLASS_SCALE, alpha: 0.8 }]);
    vi.advanceTimersByTime(400);
    expect(snapshots()).toBe(before);
    holdFrame(held, RESTING_POSE);
  });

  it('holds the last image while an instant turn waits for its first capture', () => {
    const arriving = slide('blue');
    slides = [arriving];
    mutate(source, null);
    expect(output.canvas.dataset.painted).toBe('');
    vi.advanceTimersByTime(32);
    expect(output.canvas.dataset.painted).toBe('');
    expect(output.fills).toEqual([{ color: 'blue', alpha: 1 }]);
  });

  it('keeps capturing through continuous updates and scrolling', () => {
    const before = snapshots();
    for (let elapsed = 0; elapsed < 700; elapsed += 20) {
      source.dispatchEvent(new Event('transitionend'));
      vi.advanceTimersByTime(20);
    }
    expect(snapshots()).toBeGreaterThanOrEqual(before + 2);
    const settled = snapshots();
    for (let y = 0; y <= 140; y += 20) {
      view.scrollY = y;
      view.dispatchEvent(new Event('scroll'));
    }
    vi.advanceTimersByTime(48);
    expect(snapshots()).toBe(settled + 1);
    expect(output.canvas.dataset.painted).toBe('');
  });

  it('releases the output when nothing lies beneath the lens', () => {
    (slides[0] as HTMLElement & { bottom: number }).bottom = 300;
    source.dispatchEvent(new Event('load'));
    vi.advanceTimersByTime(400);
    expect(output.canvas.dataset.painted).toBeUndefined();
  });
});
