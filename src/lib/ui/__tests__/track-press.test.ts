import { afterEach, expect, it, vi } from 'vitest';
import { trackGlassPress } from '../track-press';

afterEach(() => vi.unstubAllGlobals());

function control(interactive = true) {
  const window = new EventTarget();
  vi.stubGlobal('window', window);
  const node = Object.assign(new EventTarget(), {
    matches: (selector: string) => interactive && selector.includes('button'),
    getBoundingClientRect: () => ({ left: 40, width: 120 }),
  }) as unknown as HTMLElement;
  const glow = vi.fn();
  const stop = trackGlassPress(node, glow);
  const pointer = (type: string, clientX: number, pointerId = 7) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerId, clientX, button: 0, isPrimary: true });
    return (type === 'pointerdown' ? node : window).dispatchEvent(event);
  };
  return { node, window, glow, pointer, stop };
}

it('follows only the held pointer without consuming input, then releases outside the button', () => {
  const { pointer, glow, stop } = control();
  expect(pointer('pointerdown', 70)).toBe(true);
  pointer('pointermove', 100);
  pointer('pointerup', 100, 9);
  pointer('pointermove', 201);
  pointer('pointercancel', 201);
  pointer('pointermove', 50);
  expect(glow.mock.calls).toEqual([[0.25], [0.5], [1], [null]]);
  stop?.();
});

it('centers keyboard light, clears it on blur and detaches an active press on unmount', () => {
  const { node, window, glow, pointer, stop } = control();
  node.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Enter' }));
  window.dispatchEvent(Object.assign(new Event('keyup'), { key: 'Shift' }));
  node.dispatchEvent(new Event('blur'));
  pointer('pointerdown', 40);
  stop?.();
  pointer('pointerup', 130);
  pointer('pointerdown', 140);
  expect(glow.mock.calls).toEqual([[0.5], [null], [0]]);
});

it('leaves static panels and artwork out of touch tracking', () => {
  const { pointer, glow, stop } = control(false);
  pointer('pointerdown', 80);
  expect(stop).toBeUndefined();
  expect(glow).not.toHaveBeenCalled();
});
