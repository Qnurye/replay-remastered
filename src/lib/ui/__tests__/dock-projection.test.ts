import { afterEach, describe, expect, it, vi } from 'vitest';
import { projectDock } from '../dock-projection';
import { DOCK_HEIGHT, DOCK_SCALE } from '../dock-optics';

function surface(left: number, width: number) {
  const context = {
    globalAlpha: 1,
    fillStyle: '',
    clearRect: vi.fn(),
    fillRect: vi.fn(() => [context.fillStyle, context.globalAlpha]),
    resetTransform: vi.fn(),
    setTransform: vi.fn(),
    roundRect: vi.fn(),
    drawImage: vi.fn((...args: unknown[]) => ({ alpha: context.globalAlpha, args })),
  };
  return Object.assign(context, {
    canvas: {
      width: width * DOCK_SCALE,
      height: DOCK_HEIGHT * DOCK_SCALE,
      getContext: () => context,
      getBoundingClientRect: () => ({ left, top: 680, bottom: 680 + DOCK_HEIGHT }),
    },
  });
}

function setup() {
  const queue = new Map<number, FrameRequestCallback>();
  let serial = 0;
  let notify: (records: { target: unknown; attributeName?: string }[]) => void;
  const viewport = Object.assign(new EventTarget(), { scrollY: 0 });
  const buffers: ReturnType<typeof surface>[] = [];
  const buttons = [surface(16, 148), surface(326, 48)];
  const nav = { querySelectorAll: () => buttons.map(button => button.canvas) };
  const initial = { x: 0, width: 390, opacity: 1, running: false };
  const source = Object.assign(new EventTarget(), { parentElement: {} });
  const base = { style: { backgroundColor: '#172836' } };
  const tint = {
    style: { backgroundColor: '#fff' },
    opacity: 0,
    running: false,
    getAnimations: () => tint.running ? [{ playState: 'running' }] : [],
  };
  const nodes = [makeNode(initial)];
  Object.assign(source, { children: nodes });
  function makeNode(slide: typeof initial) {
    return {
      parentElement: source,
      children: [],
      hasAttribute: () => false,
      contains: (target: unknown) => target === slide,
      getAnimations: () => slide.running ? [{ playState: 'running' }] : [],
      getBoundingClientRect: () => ({
        left: slide.x, right: slide.x + slide.width, width: slide.width,
        top: 40 - viewport.scrollY, bottom: 1140 - viewport.scrollY, height: 1100,
      }),
      get opacity() { return String(slide.opacity); },
    };
  }
  vi.stubGlobal('window', viewport);
  vi.stubGlobal('document', {
    fonts: new EventTarget(),
    createElement() {
      const buffer = surface(0, 0);
      buffers.push(buffer);
      return buffer.canvas;
    },
  });
  vi.stubGlobal('MutationObserver', class {
    constructor(fn: typeof notify) { notify = fn; }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('getComputedStyle', (node: unknown) => node);
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    queue.set(++serial, fn);
    return serial;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => queue.delete(id));

  function frame() {
    const tasks = [...queue.values()];
    queue.clear();
    expect(tasks).toHaveLength(1);
    for (const task of tasks) task(serial * 16);
  }
  const dispose = projectDock(
    nav as unknown as HTMLElement,
    source as unknown as HTMLElement,
    [base as unknown as HTMLElement, tint as unknown as HTMLElement],
  )!;
  frame();
  return {
    buttons, buffers, viewport, tint, slide: initial, frame, dispose, queue,
    drag: () => notify([{ target: nodes[0], attributeName: 'style' }]),
    add(x: number, opacity: number) {
      const slide = { x, width: 390, opacity, running: true };
      nodes.push(makeNode(slide));
      notify([{ target: source }]);
      return slide;
    },
    removeFirst() {
      Object.assign(nodes.shift()!, { parentElement: null });
      notify([{ target: source }]);
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('dock projection', () => {
  it('shares one cached strip across both lenses while dragging and scrolling', () => {
    const { slide, viewport, buffers, buttons, frame, drag, queue, dispose } = setup();
    slide.x = -30;
    slide.width = 390.00003;
    slide.opacity = 0.8;
    drag();
    drag();
    frame();
    const [chapters, menu] = buttons;
    expect(chapters.drawImage).toHaveLastReturnedWith({ alpha: 0.8, args: [buffers[0].canvas, 92, 0, 296, 96, 0, 0, 296, 96] });
    expect(menu.drawImage).toHaveLastReturnedWith({ alpha: 0.8, args: [buffers[0].canvas, 712, 0, 68, 96, 0, 0, 68, 96] });
    slide.width = 389.99997;
    viewport.scrollY = 60;
    viewport.dispatchEvent(new Event('scroll'));
    frame();
    expect(chapters.drawImage.mock.lastCall?.[2]).toBe(120);
    expect(buffers).toHaveLength(1);
    expect(buffers[0].clearRect).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
    dispose();
  });

  it('composites the outgoing and incoming slides at their current offsets until settled', () => {
    const { slide, buttons, buffers, add, removeFirst, frame, queue, dispose } = setup();
    slide.x = -40;
    slide.opacity = 0.7;
    const incoming = add(54, 0.3);
    frame();
    const [chapters, menu] = buttons;
    expect(chapters.drawImage.mock.results.slice(-2).map(result => result.value.alpha)).toEqual([0.7, 0.3]);
    expect(chapters.drawImage.mock.lastCall).toEqual([buffers[1].canvas, 0, 0, 220, 96, 76, 0, 220, 96]);
    expect(menu.clearRect).not.toHaveBeenCalled();
    incoming.x = 12;
    incoming.opacity = 0.85;
    frame();
    expect(chapters.drawImage.mock.lastCall?.[1]).toBe(8);
    removeFirst();
    incoming.running = false;
    incoming.x = 0;
    incoming.opacity = 1;
    frame();
    expect(buffers[0].canvas.width).toBe(0);
    expect(chapters.drawImage.mock.lastCall?.[0]).toBe(buffers[1].canvas);
    expect(queue.size).toBe(0);
    dispose();
  });

  it('drops obsolete layers on a rapid reversal and cancels unfinished work on teardown', () => {
    const { add, frame, removeFirst, dispose, queue, buffers, buttons, viewport } = setup();
    add(-15, 0.5);
    add(30, 0.25);
    frame();
    expect(buffers).toHaveLength(3);
    removeFirst();
    frame();
    expect(buttons[0].drawImage.mock.lastCall?.[0]).toBe(buffers[2].canvas);
    expect(queue.size).toBe(1);
    dispose();
    viewport.dispatchEvent(new Event('scroll'));
    expect(queue.size).toBe(0);
    expect(buffers.every(buffer => buffer.canvas.width === 0)).toBe(true);
  });

  it('follows the background fade after the slide settles without repainting the slide', () => {
    const { tint, buttons, buffers, frame, drag, dispose, queue } = setup();
    tint.running = true;
    tint.opacity = 0.25;
    drag();
    frame();
    for (const ctx of buttons) {
      expect(ctx.fillRect).toHaveNthReturnedWith(2, ['#172836', 1]);
      expect(ctx.fillRect).toHaveNthReturnedWith(3, ['#fff', 0.25]);
    }
    tint.opacity = 1;
    tint.running = false;
    frame();
    expect(buttons[0].fillRect).toHaveLastReturnedWith(['#fff', 1]);
    expect(buffers[0].clearRect).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
    dispose();
  });
});
