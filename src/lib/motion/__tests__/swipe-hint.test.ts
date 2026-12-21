import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchSwipeHint } from '../swipe-hint';

function setup() {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const ready = vi.fn();
  const stop = watchSwipeHint(page as unknown as Document, ready);
  const send = (type: string) => page.dispatchEvent(new Event(type));
  return { page, ready, stop, send };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('first page guidance', () => {
  it('appears after 2.4 seconds even while exploring and does not expire', () => {
    const { ready, send } = setup();
    vi.advanceTimersByTime(1600);
    send('pointerdown');
    send('pointermove');
    vi.advanceTimersByTime(799);
    expect(ready).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(ready).toHaveBeenCalledOnce();
    for (const type of ['pointerup', 'pointermove', 'pointercancel', 'keydown', 'wheel', 'scroll', 'visibilitychange']) {
      send(type);
    }
    vi.advanceTimersByTime(20000);
    expect(ready).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts a fresh visible interval when returning to the app', () => {
    const { page, send, ready } = setup();
    vi.advanceTimersByTime(1600);
    page.hidden = true;
    send('visibilitychange');
    vi.advanceTimersByTime(6000);
    page.hidden = false;
    send('visibilitychange');
    vi.advanceTimersByTime(2399);
    expect(ready).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(ready).toHaveBeenCalledOnce();
  });

  it('cancels pending guidance when the chapter changes or the user swipes early', () => {
    const { send, ready, stop } = setup();
    vi.advanceTimersByTime(1200);
    stop();
    send('visibilitychange');
    vi.advanceTimersByTime(6000);
    expect(ready).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
