import { afterEach, describe, expect, it, vi } from 'vitest';
import { attachStageGestures } from '../transition';

class Surface extends EventTarget {
  scrollHeight = 100;
  clientHeight = 100;
  overflowY = 'visible';
  selector = '';
  matches = (selectors: string) => selectors.split(', ').includes(this.selector);
  closest = (selectors: string) => this.matches(selectors) ? this : null;
  contains = () => true;
  getBoundingClientRect = () => ({ width: 400, left: 0 });
  setPointerCapture = vi.fn();
  hasPointerCapture = () => true;
  releasePointerCapture = vi.fn();
}

function setup(scrollable?: boolean, startX = 200) {
  const stage = new Surface();
  const inner = new Surface();
  const viewport = Object.assign(new EventTarget(), { innerWidth: 400, innerHeight: 800, getSelection: () => null });
  const documentElement = { scrollHeight: 802 };
  vi.stubGlobal('window', viewport);
  vi.stubGlobal('document', { documentElement });
  vi.stubGlobal('Element', Surface);
  vi.stubGlobal('getComputedStyle', (element: Surface) => element);
  const handlers = {
    canStep: vi.fn(() => true),
    onSwipe: vi.fn(),
    isVerticallyScrollable: scrollable === undefined ? undefined : () => scrollable,
    onCommit: vi.fn(),
    onProgress: vi.fn(),
    onCancel: vi.fn(),
    onTapEdge: vi.fn(),
  };
  const listen = vi.spyOn(stage, 'addEventListener');
  const gesture = attachStageGestures(stage as unknown as HTMLElement, handlers);
  const send = (type: string, dx = 0, dy = 0, count = 1) => {
    const point = { identifier: 3, clientX: startX + dx, clientY: 300 + dy };
    const event = Object.assign(new Event(type, { cancelable: !type.startsWith('touch') }), point, {
      composedPath: () => [inner, stage],
      touches: type === 'touchend' ? [] : Array(count).fill(point),
      changedTouches: [point],
      pointerId: 7,
      pointerType: 'touch',
      isPrimary: true,
    });
    stage.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { ...handlers, listen, stage, inner, viewport, documentElement, send, gesture };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('stage gestures', () => {
  it('uses passive touch input even when the page scrolls', () => {
    const { listen } = setup(true);
    for (const name of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      expect(listen).toHaveBeenCalledWith(name, expect.any(Function), { passive: true });
    }
  });

  it('claims a diagonal on a single screen and commits once across both event streams', () => {
    const { send, stage, onProgress, onCommit, onSwipe } = setup(false);
    send('pointerdown');
    send('touchstart');
    send('pointermove', -70, -60);
    expect(send('touchmove', -70, -60)).toBe(false);
    expect(stage.setPointerCapture).toHaveBeenCalledWith(7);
    expect(onProgress).toHaveBeenCalledTimes(1);
    send('pointerup', -70, -60);
    send('touchend', -70, -60);
    expect(onSwipe).toHaveBeenCalledOnce();
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(1, expect.any(Number));
    expect(send('click')).toBe(true);
  });

  it('recognises a deliberate swipe at the first-page boundary without navigating', () => {
    const { send, canStep, onSwipe, onCommit, onCancel } = setup(false);
    canStep.mockReturnValue(false);
    send('touchstart');
    send('touchmove', 72);
    expect(onSwipe).not.toHaveBeenCalled();
    send('touchend', 72);
    expect(onSwipe).toHaveBeenCalledOnce();
    expect(onCommit).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('does not count taps, vertical scrolling, small movements or interrupted swipes', () => {
    const { send, onSwipe } = setup(true);
    for (const [dx, dy] of [[0, 0], [-9, 0], [8, 90]]) {
      send('touchstart');
      send('touchmove', dx, dy);
      send('touchend', dx, dy);
    }
    send('touchstart');
    send('touchmove', -90);
    send('touchcancel', -90);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('leaves vertical bounce control to touch-action', () => {
    const { send, onProgress, onCommit } = setup(false);
    send('touchstart');
    expect(send('touchmove', 2, -60)).toBe(false);
    send('touchend', 2, -60);
    expect(onProgress).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('waits through slop and holds horizontal lock through later vertical movement', () => {
    const { send, onProgress, onCommit } = setup(true);
    send('touchstart');
    expect(send('touchmove', 1, -9)).toBe(false);
    expect(onProgress).not.toHaveBeenCalled();
    expect(send('touchmove', -80, -12)).toBe(false);
    expect(send('touchmove', -80, -150)).toBe(false);
    send('touchend', -80, -150);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(1, expect.any(Number));
  });

  it.each(['page', 'inner'] as const)('keeps vertical scrolling in the %s despite horizontal drift', (source) => {
    const { send, inner, onProgress, onCommit } = setup(source === 'page');
    if (source === 'inner') Object.assign(inner, { overflowY: 'auto', scrollHeight: 102 });
    send('touchstart');
    expect(send('touchmove', -18, -45)).toBe(false);
    expect(send('touchmove', -140, -50)).toBe(false);
    send('touchend', -140, -50);
    expect(onProgress).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('raises the bias only during the 140ms momentum window', () => {
    const { send, viewport, onProgress, onCommit } = setup(true);
    const now = vi.spyOn(performance, 'now').mockReturnValue(100);
    viewport.dispatchEvent(new Event('scroll'));
    now.mockReturnValue(239);
    send('touchstart');
    expect(send('touchmove', -30, -20)).toBe(false);
    send('touchend', -80, -20);
    expect(onProgress).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
    now.mockReturnValue(240);
    send('touchstart');
    expect(send('touchmove', -30, -20)).toBe(false);
    send('touchend', -80, -20);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(1, expect.any(Number));
  });

  it.each(['[data-gesture]', '[data-local-drag]', '[role="slider"]', 'input', 'dialog'])('leaves %s alone', (selector) => {
    const { send, inner, onProgress, onCommit, onSwipe } = setup(false);
    inner.selector = selector;
    send('pointerdown');
    send('touchstart');
    expect(send('touchmove', 80, 0)).toBe(false);
    send('touchend', 80, 0);
    send('pointerup', 80, 0);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(onProgress).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it.each(['[data-interactive]', 'button', 'summary', 'a'])('accepts horizontal swipes on %s without stealing taps', (selector) => {
    const { send, inner, onCommit, onTapEdge } = setup(true, 46);
    inner.selector = selector;
    send('touchstart');
    send('touchend');
    expect(onTapEdge).not.toHaveBeenCalled();
    expect(send('click')).toBe(false);
    send('touchstart');
    expect(send('touchmove', 38, 28)).toBe(false);
    expect(send('touchend', 38, 28)).toBe(false);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(-1, expect.any(Number));
    expect(send('click')).toBe(true);
    send('touchstart');
    send('touchend');
    expect(send('click')).toBe(false);
  });

  it('keeps the next intentional tap responsive after a swipe with no synthetic click', () => {
    const { send, inner } = setup(false);
    inner.selector = 'button';
    send('touchstart');
    send('touchmove', -40, 0);
    send('touchend', -40, 0);
    send('pointerdown');
    send('pointerup');
    expect(send('click')).toBe(false);
  });

  it('distinguishes rounding from actual overflow at both boundaries', () => {
    const { send, inner, documentElement, onCommit } = setup();
    Object.assign(inner, { overflowY: 'scroll', scrollHeight: 101 });
    send('touchstart');
    expect(send('touchmove', 2, 60)).toBe(false);
    expect(send('touchmove', 70, 80)).toBe(false);
    send('touchend', 70, 80);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(-1, expect.any(Number));
    documentElement.scrollHeight++;
    send('touchstart');
    expect(send('touchmove', 2, 60)).toBe(false);
  });

  it('abandons a scrub when another finger lands', () => {
    const { send, onCancel, onCommit } = setup(false);
    send('touchstart');
    send('touchmove', 80);
    send('touchstart', 0, 0, 2);
    expect(send('touchmove', 120)).toBe(false);
    send('touchend', 120);
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('preserves pointer navigation and releases listeners on teardown', () => {
    const { send, onTapEdge, onCommit, gesture } = setup(false, 40);
    send('pointerdown');
    send('pointerup');
    expect(onTapEdge).toHaveBeenCalledExactlyOnceWith(-1);
    send('pointerdown');
    send('pointermove', 70, 90);
    send('pointerup', 70, 90);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(-1, expect.any(Number));
    gesture.destroy();
    send('touchstart');
    expect(send('touchmove', 60)).toBe(false);
  });

  it('reserves the system edge', () => {
    const { send, onTapEdge, onCommit } = setup(false, 15);
    send('touchstart');
    expect(send('touchmove', 70)).toBe(false);
    send('touchend', 70);
    expect(onTapEdge).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });
});
