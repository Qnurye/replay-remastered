import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchSwipeHint } from '../swipe-hint';

function setup() {
  const page = Object.assign(new EventTarget(), { hidden: false, querySelector: vi.fn(() => null as Element | null) });
  const show = vi.fn();
  const stop = watchSwipeHint(page as unknown as Document, show);
  const send = (type: string, pointerId = 1) => page.dispatchEvent(Object.assign(new Event(type), { pointerId }));
  return { page, show, stop, send };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('first page guidance', () => {
  it('waits for a quiet interval after the last interaction and dismisses permanently', () => {
    const { show, send } = setup();
    for (const type of ['scroll', 'pointermove', 'keydown', 'wheel']) {
      vi.advanceTimersByTime(4000);
      send(type);
    }
    expect(show).not.toHaveBeenCalled();
    vi.advanceTimersByTime(4200);
    expect(show).toHaveBeenLastCalledWith(true);
    send('pointerdown');
    expect(show).toHaveBeenLastCalledWith(false);
    send('pointerup');
    vi.advanceTimersByTime(10000);
    expect(show).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('never appears under a held finger or while the app is hidden', () => {
    const { page, send, show, stop } = setup();
    send('pointerdown');
    send('pointerdown', 2);
    send('pointercancel', 2);
    vi.advanceTimersByTime(6400);
    page.hidden = true;
    send('visibilitychange');
    vi.advanceTimersByTime(6400);
    page.hidden = false;
    send('visibilitychange');
    page.querySelector.mockReturnValueOnce({} as Element);
    vi.advanceTimersByTime(8400 - 1);
    expect(show).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(show).toHaveBeenCalledWith(true);
    vi.advanceTimersByTime(5000);
    expect(show).toHaveBeenLastCalledWith(false);
    stop();
    expect(show).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels both the timer and its listeners when the chapter changes', () => {
    const { send, show, stop } = setup();
    vi.advanceTimersByTime(4000);
    stop();
    send('scroll');
    vi.advanceTimersByTime(6000);
    expect(show).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
