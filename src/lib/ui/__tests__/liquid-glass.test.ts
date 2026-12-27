import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lightingVars, RESTING_LIGHT } from '../glass-lighting';

type Listener = (event: object) => void;
type Records = { target: unknown; attributeName?: string }[];

interface Fake {
  bg?: string;
  backgroundColor?: string;
}

class Picture {
  complete = true;
  naturalWidth = 320;
  dataset: Record<string, string> = {};
  hasAttribute = () => false;
  constructor(public src: string, artworkColor: string, private rect: Box) {
    this.dataset.artworkColor = artworkColor;
  }
  getBoundingClientRect() {
    return edges(this.rect);
  }
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const edges = (box: Box) => ({ ...box, right: box.left + box.width, bottom: box.top + box.height });

function world() {
  const frames = new Map<number, FrameRequestCallback>();
  const listeners = new Map<string, Set<Listener>>();
  const reads = { rects: 0, hits: 0 };
  const watched: { kind: string; target: unknown; options?: MutationObserverInit }[] = [];
  const unwatched: unknown[] = [];
  const callbacks = new Map<string, (records: Records) => void>();
  const body = {};
  const scene = { dataset: { surface: 'light' } };
  const emitters: unknown[] = [];
  const pixels = new Map<string, Uint8ClampedArray>();
  let serial = 0;
  let behind: unknown[] = [];

  function observer(kind: string) {
    return class {
      constructor(callback: (records: Records) => void) {
        callbacks.set(kind, callback);
      }
      observe(target: unknown, options?: MutationObserverInit) {
        watched.push({ kind, target, options });
      }
      unobserve(target: unknown) {
        unwatched.push(target);
      }
      disconnect() {}
    };
  }

  const mutations = [observer('styles'), observer('scenes')];
  let assembled = 0;
  const listen = (name: string, callback: Listener) => {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name)!.add(callback);
  };
  const silence = (name: string, callback: Listener) => listeners.get(name)?.delete(callback);

  vi.stubGlobal('window', {
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    addEventListener: listen,
    removeEventListener: silence,
  });
  vi.stubGlobal('document', {
    body,
    visibilityState: 'visible',
    addEventListener: listen,
    removeEventListener: silence,
    elementsFromPoint: () => {
      reads.hits++;
      return behind;
    },
    querySelectorAll: () => emitters,
    createElement: () => {
      let source = '';
      return {
        getContext: () => ({
          drawImage: (image: Picture) => { source = image.src; },
          getImageData: () => {
            const data = pixels.get(source);
            if (!data) throw new Error('SecurityError');
            return { data };
          },
        }),
      };
    },
  });
  vi.stubGlobal('getComputedStyle', (element: Fake) => ({
    backgroundColor: element.backgroundColor ?? 'rgba(0, 0, 0, 0)',
    getPropertyValue: () => element.bg ?? '#e6c84f',
  }));
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++serial, callback);
    return serial;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  vi.stubGlobal('IntersectionObserver', observer('visibility'));
  vi.stubGlobal('ResizeObserver', observer('sizes'));
  vi.stubGlobal('MutationObserver', class {
    constructor(callback: (records: Records) => void) {
      return new mutations[assembled++ % 2](callback);
    }
  });
  vi.stubGlobal('HTMLImageElement', Picture);
  vi.stubGlobal('HTMLCanvasElement', class {});
  vi.stubGlobal('HTMLVideoElement', class {});

  function element(box: Box, classes: string[] = [], image?: Picture) {
    const style = new Map<string, string>();
    const names = new Set(classes);
    const flags = new Set<string>();
    const node = {
      isConnected: true,
      dataset: {} as Record<string, string>,
      flags,
      names,
      inline: style,
      style: {
        getPropertyValue: (name: string) => style.get(name) ?? '',
        setProperty: (name: string, value: string) => void style.set(name, value),
        removeProperty: (name: string) => void style.delete(name),
      },
      classList: {
        add: (...added: string[]) => added.forEach((name) => names.add(name)),
        remove: (...removed: string[]) => removed.forEach((name) => names.delete(name)),
      },
      matches: () => names.has('lg-surface') || names.has('cover-glass'),
      closest: (selector: string) => selector === '[data-surface]' ? scene : null,
      contains: (other: unknown) => other === node,
      parentElement: { querySelector: () => image ?? null },
      toggleAttribute: (name: string, on: boolean) => void (on ? flags.add(name) : flags.delete(name)),
      removeAttribute: (name: string) => void flags.delete(name),
      getBoundingClientRect: () => {
        reads.rects++;
        return edges(box);
      },
    };
    return node;
  }

  return {
    body,
    scene,
    frames,
    reads,
    watched,
    unwatched,
    callbacks,
    emitters,
    pixels,
    element,
    place: (...layers: unknown[]) => { behind = layers; },
    fire: (name: string, event: object = {}) => listeners.get(name)?.forEach((callback) => callback({ target: { closest: () => scene }, ...event })),
    paint() {
      for (let guard = 0; frames.size && guard < 200; guard++) {
        const [id, callback] = frames.entries().next().value!;
        frames.delete(id);
        callback(0);
      }
    },
    settle() {
      vi.advanceTimersByTime(200);
      this.paint();
    },
  };
}

const dock = { left: 20, top: 780, width: 148, height: 48 };
const card = { left: 20, top: 400, width: 350, height: 150 };
const flat = (value: number) => new Uint8ClampedArray(256).fill(value);

describe('glass lighting field', () => {
  let scene: ReturnType<typeof world>;
  let glass: typeof import('../liquid-glass');

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.resetModules();
    scene = world();
    glass = await import('../liquid-glass');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('mounts with the same neutral light as the unmeasured CSS surface', () => {
    const css = readFileSync(new URL('../../styles/tokens.css', import.meta.url), 'utf8');
    const { tl, tr, bl, br, x, y } = RESTING_LIGHT;
    expect([tl, tr, bl, br]).toEqual([tl, tl, tl, tl]);
    expect(tl).toBeLessThan(1);
    expect([x, y]).toEqual([50, 0]);
    for (const [name, value] of lightingVars(RESTING_LIGHT)) {
      const property = css.split(`@property ${name} {`)[1].split('}')[0];
      const initial = property.match(/initial-value:\s*([^;]+)/)?.[1];
      expect(initial).toBe(`${parseFloat(value)}${value.endsWith('%') ? '%' : ''}`);
    }
  });

  it('watches the page palette and its own surfaces, never the document body', () => {
    glass.glassLighting(scene.element(dock) as unknown as HTMLElement, 'floating');
    glass.liquidGlass(scene.element(card) as unknown as HTMLElement, { variant: 'card' });
    const mutations = scene.watched.filter(({ kind }) => kind === 'styles' || kind === 'scenes');
    expect(mutations.length).toBeGreaterThan(0);
    for (const { target, options } of mutations) {
      expect(target).not.toBe(scene.body);
      expect(options?.subtree).toBeFalsy();
      expect(options?.childList).toBeFalsy();
    }
    expect(scene.watched.filter(({ kind }) => kind === 'scenes').map(({ target, options }) => [target, options?.attributeFilter]))
      .toEqual([[scene.scene, ['data-surface', 'style']], [scene.scene, ['data-surface', 'style']]]);
  });

  it('parks a pending paint while hidden and releases the last surface during motion', () => {
    const release = glass.glassLighting(scene.element(dock) as unknown as HTMLElement, 'floating');
    vi.advanceTimersByTime(150);
    expect(scene.frames.size).toBe(1);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    scene.fire('visibilitychange');
    expect(scene.frames.size).toBe(0);
    Object.defineProperty(document, 'visibilityState', { value: 'visible' });
    scene.fire('visibilitychange');
    vi.advanceTimersByTime(150);
    expect(scene.frames.size).toBe(1);
    const finish = glass.prioritizeFloatingGlass();
    release?.();
    finish();
    expect(scene.frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves a control on the bare page to the page tone without writing one', () => {
    const node = scene.element(dock);
    glass.glassLighting(node as unknown as HTMLElement, 'floating');
    scene.settle();
    expect(node.dataset.glassTone).toBeUndefined();
    expect(node.flags.has('data-glass-mixed')).toBe(false);
  });

  it('does no layout work while a slide moves and measures once after it settles', () => {
    const floating = scene.element(dock);
    const panel = scene.element(card);
    const button = scene.element(dock);
    glass.glassLighting(floating as unknown as HTMLElement, 'floating');
    glass.liquidGlass(panel as unknown as HTMLElement, { variant: 'card' });
    glass.glassLighting(button as unknown as HTMLElement);
    scene.settle();
    expect(scene.reads.rects).toBe(2);
    scene.reads.rects = scene.reads.hits = 0;

    const release = glass.prioritizeFloatingGlass();
    for (let step = 0; step < 60; step++) {
      scene.fire('scroll', { target: document });
      scene.fire('transitionend', { propertyName: 'transform' });
      scene.callbacks.get('scenes')!([{ target: scene.scene, attributeName: 'style' }]);
      scene.paint();
      vi.advanceTimersByTime(16);
    }
    expect(scene.reads).toEqual({ rects: 0, hits: 0 });

    release();
    release();
    vi.advanceTimersByTime(100);
    expect(scene.reads.rects).toBe(0);
    scene.settle();
    expect(scene.reads.rects).toBe(2);
    scene.settle();
    expect(scene.reads.rects).toBe(2);
  });

  it('coalesces a burst of scroll and transition ends into one measurement', () => {
    glass.glassLighting(scene.element(dock) as unknown as HTMLElement, 'floating');
    scene.settle();
    scene.reads.rects = 0;
    for (let step = 0; step < 40; step++) {
      scene.fire('scroll', { target: document });
      scene.fire('transitionend', { propertyName: 'transform' });
      vi.advanceTimersByTime(30);
    }
    expect(scene.reads.rects).toBe(0);
    scene.settle();
    expect(scene.reads.rects).toBe(1);
  });

  it('measures after motion inside the page ends, and ignores everything outside every page', () => {
    glass.glassLighting(scene.element(dock) as unknown as HTMLElement, 'floating');
    scene.settle();
    scene.reads.rects = 0;
    const outside = { target: { closest: () => null } };
    for (let step = 0; step < 40; step++) {
      scene.fire('scroll', outside);
      scene.fire('load', outside);
      scene.fire('transitionend', { ...outside, propertyName: 'opacity' });
      scene.fire('animationend', outside);
      vi.advanceTimersByTime(250);
    }
    expect(scene.reads.rects).toBe(0);
    for (const [step, name] of ['scroll', 'load', 'transitionend', 'animationend'].entries()) {
      scene.fire(name);
      scene.settle();
      expect(scene.reads.rects).toBe(step + 1);
    }
  });

  it('ignores paint-only transitions and pseudo-element animations', () => {
    glass.glassLighting(scene.element(dock) as unknown as HTMLElement, 'floating');
    scene.settle();
    scene.reads.rects = 0;
    scene.fire('transitionend', { propertyName: 'background-color' });
    scene.fire('transitionend', { propertyName: 'color' });
    scene.fire('animationend', { pseudoElement: '::before' });
    scene.settle();
    expect(scene.reads.rects).toBe(0);
  });

  it('turns a floating control over readable dark content, then hands it back to the page when the slide turns', () => {
    const node = scene.element(dock);
    scene.place(node, { backgroundColor: '#0c0c0e', hasAttribute: () => false });
    glass.glassLighting(node as unknown as HTMLElement, 'floating');
    scene.settle();
    expect(node.dataset.glassTone).toBe('dark');
    const release = glass.prioritizeFloatingGlass();
    expect(node.dataset.glassTone).toBeUndefined();
    scene.place(node);
    release();
    scene.settle();
    expect(node.dataset.glassTone).toBeUndefined();
  });

  it('uses the local brightness until a slide moves and removes its override on release', () => {
    const node = scene.element(dock);
    const shadow = () => node.style.getPropertyValue('--glass-shadow-opacity');
    const stop = glass.glassLighting(node as unknown as HTMLElement, 'floating');
    scene.place(node, { backgroundColor: '#fff', hasAttribute: () => false });
    scene.settle();
    expect(Number(shadow())).toBe(1);
    expect(node.dataset.glassTone).toBeUndefined();
    const release = glass.prioritizeFloatingGlass();
    expect(shadow()).toBe('');
    scene.place(node, { backgroundColor: '#222', hasAttribute: () => false });
    release();
    scene.settle();
    expect(shadow()).not.toBe('');
    expect(Number(shadow())).toBe(0);
    stop();
    expect(shadow()).toBe('');
  });

  it('hands a floating control back to the page as soon as the palette flips', () => {
    const node = scene.element(dock);
    scene.place(node, { backgroundColor: '#0c0c0e', hasAttribute: () => false });
    glass.glassLighting(node as unknown as HTMLElement, 'floating');
    scene.settle();
    expect(node.dataset.glassTone).toBe('dark');
    scene.scene.dataset.surface = 'dark';
    scene.callbacks.get('scenes')!([{ target: scene.scene, attributeName: 'data-surface' }]);
    expect(node.dataset.glassTone).toBeUndefined();
  });

  it('gives a control on a cover the declared tone and a veil at once, then clears the veil when the pixels are read', () => {
    const cover = new Picture('readable-cover', '#0c0c0e', { left: 0, top: 0, width: 340, height: 340 });
    const node = scene.element({ left: 280, top: 280, width: 40, height: 40 }, [], cover);
    scene.pixels.set('readable-cover', flat(12));
    glass.glassLighting(node as unknown as HTMLElement, 'artwork');
    expect(scene.reads).toEqual({ rects: 0, hits: 0 });
    expect(node.dataset.glassTone).toBe('dark');
    expect(node.flags.has('data-glass-mixed')).toBe(true);
    scene.settle();
    expect(node.dataset.glassTone).toBe('dark');
    expect(node.flags.has('data-glass-mixed')).toBe(false);
  });

  it('keeps the veil on a cover whose pixels stay unreadable', () => {
    const cover = new Picture('https://is1-ssl.mzstatic.com/cover.jpg', '#e6c84f', { left: 0, top: 0, width: 340, height: 340 });
    const node = scene.element({ left: 280, top: 280, width: 40, height: 40 }, [], cover);
    glass.glassLighting(node as unknown as HTMLElement, 'artwork');
    scene.settle();
    expect(node.dataset.glassTone).toBeUndefined();
    expect(node.flags.has('data-glass-mixed')).toBe(true);
  });

  describe('with a light beside a card', () => {
    function lit() {
      const node = scene.element(card);
      scene.emitters.push({
        getAttribute: () => '1',
        closest: () => null,
        getBoundingClientRect: () => edges({ left: 20, top: 330, width: 120, height: 60 }),
      });
      return node;
    }

    it('waits for the new scene instead of resuming a pending highlight from the old one', () => {
      const node = lit();
      glass.liquidGlass(node as unknown as HTMLElement, { variant: 'card' });
      vi.advanceTimersByTime(150);
      expect(scene.frames.size).toBe(1);
      const release = glass.prioritizeFloatingGlass();
      scene.emitters.length = 0;
      release();
      scene.paint();
      expect(node.inline.size).toBe(0);
      scene.settle();
      expect(Number(node.inline.get('--lg-tl'))).toBe(RESTING_LIGHT.tl);
      expect(scene.reads.rects).toBe(2);
    });

    it('updates options in place and keeps the lighting', () => {
      const node = lit();
      const rims: Uint8Array[] = [];
      const action = glass.liquidGlass(node as unknown as HTMLElement, { variant: 'card' });
      scene.settle();
      const lighting = node.inline.get('--lg-tl');
      expect(Number(lighting)).toBeGreaterThan(1);

      action.update({ variant: 'card' });
      action.update({ variant: 'sheet', onRim: (rim) => rims.push(rim) });
      expect([...node.names].sort()).toEqual(['lg-sheet', 'lg-surface']);
      expect(node.inline.get('--lg-tl')).toBe(lighting);
      expect(scene.unwatched).toEqual([]);
      scene.settle();
      expect(rims).toHaveLength(1);
      expect(node.inline.get('--lg-tl')).toBe(lighting);

      action.update({ variant: 'sheet', backdrop: 'floating' });
      expect(node.inline.get('--lg-tl')).toBe(lighting);
      expect(scene.unwatched).toEqual([]);

      action.update({ variant: 'sheet', disabled: true });
      expect([...node.names]).toEqual([]);
      expect(node.inline.has('--lg-tl')).toBe(false);
      expect(scene.unwatched).toEqual([node, node]);

      action.update({ variant: 'card' });
      scene.settle();
      expect([...node.names].sort()).toEqual(['lg-card', 'lg-surface']);
      expect(node.inline.get('--lg-tl')).toBe(lighting);
      action.destroy();
      expect([...node.names]).toEqual([]);
      expect(node.inline.size).toBe(0);
    });

    it('eases toward the light with style writes only', () => {
      const node = lit();
      glass.liquidGlass(node as unknown as HTMLElement, { variant: 'card' });
      vi.advanceTimersByTime(200);
      const measured = { ...scene.reads };
      scene.paint();
      expect(Number(node.inline.get('--lg-tl'))).toBeGreaterThan(1);
      expect(scene.reads).toEqual(measured);
    });

    it('puts the lighting back when the host rewrites its inline style', () => {
      const node = lit();
      glass.liquidGlass(node as unknown as HTMLElement, { variant: 'card' });
      scene.settle();
      const lighting = node.inline.get('--lg-tl');
      node.inline.clear();
      scene.callbacks.get('styles')!([{ target: node, attributeName: 'style' }]);
      expect(node.inline.get('--lg-tl')).toBe(lighting);
    });
  });
});
