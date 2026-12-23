import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  acquireProMotionBoost, attachScrollController, createHighRatePoller, isProMotionCapable,
} from '../promotion';

class ElementStub extends EventTarget {
  children: ElementStub[] = [];
  parent?: ElementStub;
  style: Record<string, string> = {};
  scrollLeft = 0;
  scrollTop = 0;
  setAttribute = vi.fn();
  scrollTo = vi.fn(({ left = 0, top = 0 }: ScrollToOptions) => {
    this.scrollLeft = left;
    this.scrollTop = top;
  });

  append(child: ElementStub) {
    this.children.push(child);
    child.parent = this;
  }

  replaceChildren(child: ElementStub) {
    this.children = [];
    this.append(child);
  }

  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this);
  }
}

function browser(reduced = false) {
  const body = new ElementStub();
  const host = new ElementStub();
  const win = Object.assign(new EventTarget(), {
    devicePixelRatio: 4,
    navigator: { maxTouchPoints: 1, userAgent: 'iPhone' },
    getComputedStyle: () => ({ position: 'static' }),
    matchMedia: (query: string) => ({ matches: reduced && query.includes('reduce') }),
    requestAnimationFrame: (callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 17),
    cancelAnimationFrame: clearTimeout,
    setTimeout, clearTimeout, setInterval, clearInterval,
  });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { body, createElement: () => new ElementStub() }));
  vi.stubGlobal('MessageChannel', undefined);
  const touch = (type: string, clientX: number, clientY = 0) => {
    host.dispatchEvent(Object.assign(new Event(type), {
      changedTouches: [{ identifier: 1, clientX, clientY }],
    }));
  };
  return { body, host, node: host as unknown as HTMLElement, touch, win };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.advanceTimersByTime(1010);
  const pending = vi.getTimerCount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  expect(pending).toBe(0);
});

it('works without a browser and skips boosting with reduced motion', () => {
  expect(isProMotionCapable()).toBe(false);
  acquireProMotionBoost()();
  const controller = attachScrollController(null as unknown as HTMLElement, { mode: 'dial', itemCount: 3 });
  controller.scrollToIndex(2);
  expect(controller.getSample().index).toBe(2);
  controller.destroy();
  const { body } = browser(true);
  expect(isProMotionCapable()).toBe(false);
  acquireProMotionBoost()();
  expect(body.children).toHaveLength(0);
});

it('skips desktop and non-Apple touch devices', () => {
  const { win, body } = browser();
  win.navigator.maxTouchPoints = 0;
  acquireProMotionBoost()();
  win.navigator.maxTouchPoints = 5;
  win.navigator.userAgent = 'Android';
  acquireProMotionBoost()();
  expect(body.children).toHaveLength(0);
});

it('shares a heartbeat and oscillation across leases and cancels pending shutdown on reuse', () => {
  const { body } = browser();
  expect(isProMotionCapable()).toBe(true);
  const first = acquireProMotionBoost();
  const second = acquireProMotionBoost();
  const box = body.children[0];
  first();
  first();
  vi.advanceTimersByTime(500);
  expect(body.children).toEqual([box]);
  expect(box.scrollTo.mock.calls.map(([call]) => call.top)).toEqual([64, 0, 64]);
  second();
  vi.advanceTimersByTime(999);
  const third = acquireProMotionBoost();
  vi.advanceTimersByTime(420);
  expect(body.children[0]).toBe(box);
  third();
  vi.advanceTimersByTime(999);
  expect(body.children).toHaveLength(1);
  vi.advanceTimersByTime(1);
  expect(body.children).toHaveLength(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('locks to frame timestamps with rounded clocks and closes both ports on stop', () => {
  browser();
  const port1 = { onmessage: null as null | (() => void), close: vi.fn() };
  const port2 = { postMessage: () => port1.onmessage?.(), close: vi.fn() };
  vi.stubGlobal('MessageChannel', class {
    port1 = port1;
    port2 = port2;
  });
  const ticks: number[] = [];
  const poller = createHighRatePoller(now => ticks.push(now));
  poller.start();
  poller.start();
  expect(poller.isRunning()).toBe(true);
  vi.advanceTimersByTime(100);
  expect(ticks.length).toBeGreaterThanOrEqual(11);
  expect(ticks.length).toBeLessThanOrEqual(12);
  expect(ticks.slice(0, 4)).toEqual([8, 17, 25, 34]);
  expect(ticks.every((time, index) => time - (ticks[index - 1] ?? 0) >= 8)).toBe(true);
  poller.stop();
  poller.stop();
  expect(poller.isRunning()).toBe(false);
  expect(port1.close).toHaveBeenCalledOnce();
  expect(port2.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('falls back to timers and can stop inside the tick', () => {
  browser();
  const tick = vi.fn(() => poller.stop());
  const poller = createHighRatePoller(tick, 50);
  poller.start();
  vi.advanceTimersByTime(19);
  expect(tick).not.toHaveBeenCalled();
  vi.advanceTimersByTime(100);
  expect(tick).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('tracks passive finger deltas, velocity, drag distance and cancelled taps', () => {
  const { host, node, touch } = browser();
  const listen = vi.spyOn(host, 'addEventListener');
  const onTap = vi.fn();
  const handle = attachScrollController(node, { mode: 'trackpad', onTap });
  expect(listen).toHaveBeenCalledWith('touchmove', expect.any(Function), { passive: true });
  touch('touchstart', 20, 10);
  vi.advanceTimersByTime(10);
  touch('touchmove', 26, 10);
  expect(handle.getSample()).toMatchObject({ dx: 6, vx: 0.6, pressed: true });
  vi.advanceTimersByTime(10);
  touch('touchmove', 24, 6);
  expect(handle.getSample()).toMatchObject({ dx: -2, dy: -4, vx: 0.2, vy: -0.2 });
  touch('touchend', 24, 6);
  expect(handle.getSample()).toMatchObject({ pressed: false, coasting: false });
  touch('touchstart', 0);
  touch('touchcancel', 0);
  touch('touchstart', 1);
  touch('touchend', 6);
  expect(onTap).toHaveBeenCalledExactlyOnceWith(6, 0);
  handle.destroy();
  touch('touchstart', 0);
  expect(handle.getSample().pressed).toBe(false);
});

it('distinguishes an interrupted drag from a release and ignores the late finger lift', () => {
  const { node, touch, win } = browser();
  const onSample = vi.fn();
  const onTap = vi.fn();
  const control = attachScrollController(node, { mode: 'trackpad', onSample, onTap });
  touch('touchstart', 10);
  touch('touchmove', 55);
  win.dispatchEvent(new Event('blur'));
  expect(control.getSample()).toMatchObject({ pressed: false, cancelled: true });
  onSample.mockClear();
  touch('touchend', 75);
  expect(onSample).not.toHaveBeenCalled();
  expect(onTap).not.toHaveBeenCalled();
  touch('touchstart', 20);
  touch('touchend', 20);
  expect(control.getSample().cancelled).toBe(false);
  expect(onTap).toHaveBeenCalledOnce();
  control.destroy();
});

it('returns the dial to its starting record after a canceled drag', () => {
  const { host, node, touch } = browser();
  const settle = vi.fn();
  const dial = attachScrollController(node, { mode: 'dial', itemCount: 5, itemExtent: 20, onSettle: settle });
  dial.scrollToIndex(1, false);
  touch('touchstart', 65);
  host.children[0].children[0].scrollLeft = 180;
  vi.advanceTimersByTime(40);
  expect(dial.getSample().index).toBe(3);
  touch('touchcancel', 5);
  vi.advanceTimersByTime(200);
  expect(settle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ index: 1, pressed: false }));
  dial.destroy();
});

it('scales dial geometry, reads fractional motion and settles only after release and rest', () => {
  const { host, node, touch } = browser();
  const onSample = vi.fn();
  const onSettle = vi.fn();
  const dial = attachScrollController(node, { mode: 'dial', itemCount: 5, itemExtent: 20, onSettle });
  const scroll = host.children[0].children[0];
  expect(scroll.style.width).toBe('calc(100% * 3)');
  expect(scroll.style.transform).toBe('scale(0.3333333333333333)');
  expect(scroll.style.scrollSnapType).toBe('x mandatory');
  expect(scroll.children[0].style.width).toBe('calc(100% + 240px)');
  expect(scroll.children[0].children[2].style.left).toBe('120px');
  dial.scrollToIndex(2);
  expect(scroll.scrollTo).toHaveBeenCalledWith({ left: 120, top: 0, behavior: 'smooth' });
  touch('touchstart', 40);
  dial.update({ itemCount: 6, itemExtent: 10, onSample });
  vi.advanceTimersByTime(200);
  expect(onSettle).not.toHaveBeenCalled();
  scroll.scrollLeft = 61;
  vi.advanceTimersByTime(10);
  expect(dial.getSample().x).toBeCloseTo(61 / 3);
  expect(dial.getSample().index).toBeCloseTo(61 / 30);
  expect(onSample).toHaveBeenLastCalledWith(expect.objectContaining({ pressed: true }));
  touch('touchend', 20);
  vi.advanceTimersByTime(100);
  scroll.scrollLeft = 90;
  vi.advanceTimersByTime(139);
  expect(onSettle).not.toHaveBeenCalled();
  vi.advanceTimersByTime(20);
  expect(onSettle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ index: 3, coasting: false }));
  dial.update({ axis: 'y', dprScale: false });
  dial.scrollToIndex(4, false);
  expect(scroll.scrollTop).toBe(40);
  expect(scroll.style.scrollSnapType).toBe('y mandatory');
  dial.destroy();
  expect(host.children).toHaveLength(0);
  vi.advanceTimersByTime(500);
  expect(onSettle).toHaveBeenCalledOnce();
});

it('settles a dial only once it rests on the stop it was sent to', () => {
  const { host, node, touch } = browser();
  const onSettle = vi.fn();
  const dial = attachScrollController(node, { mode: 'dial', itemCount: 5, itemExtent: 20, onSettle });
  const scroll = host.children[0].children[0];
  vi.advanceTimersByTime(200);
  onSettle.mockClear();
  const stalled = vi.fn();
  scroll.scrollTo = stalled;
  dial.scrollToIndex(3);
  vi.advanceTimersByTime(400);
  expect(onSettle).not.toHaveBeenCalled();
  expect(stalled.mock.calls.length).toBeGreaterThan(1);
  expect(stalled).toHaveBeenLastCalledWith({ left: 180, top: 0, behavior: 'smooth' });
  scroll.scrollLeft = 90;
  vi.advanceTimersByTime(400);
  expect(onSettle).not.toHaveBeenCalled();
  scroll.scrollLeft = 180;
  vi.advanceTimersByTime(200);
  expect(onSettle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ index: 3 }));
  onSettle.mockClear();
  stalled.mockClear();
  touch('touchstart', 40);
  touch('touchend', 40);
  scroll.scrollLeft = 75;
  vi.advanceTimersByTime(400);
  expect(onSettle).not.toHaveBeenCalled();
  expect(stalled).not.toHaveBeenCalled();
  scroll.scrollLeft = 60;
  vi.advanceTimersByTime(200);
  expect(onSettle).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ index: 1 }));
  dial.destroy();
});

it('supports trackball mouse drags, taps and wheel movement on both axes', () => {
  const { host, node, win } = browser();
  const onTap = vi.fn();
  const handle = attachScrollController(node, { mode: 'trackball', onTap });
  function mouse(type: string, clientX: number) {
    const target = type === 'mousedown' ? host : win;
    target.dispatchEvent(Object.assign(new Event(type), { button: 0, clientX, clientY: 0 }));
  }
  mouse('mousedown', 10);
  mouse('mousemove', 30);
  mouse('mouseup', 30);
  expect(handle.getSample().x).toBe(-20);
  mouse('mousedown', 10);
  mouse('mouseup', 11);
  expect(onTap).toHaveBeenCalledExactlyOnceWith(11, 0);
  host.children[0].children[0].dispatchEvent(Object.assign(new Event('wheel'), { deltaX: 4, deltaY: 9 }));
  expect(handle.getSample()).toMatchObject({ x: -16, y: 9 });
  handle.destroy();
});
