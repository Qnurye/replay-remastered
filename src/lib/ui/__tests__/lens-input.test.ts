import { describe, expect, it, vi } from 'vitest';
import { attachLensInput, type LensSample } from '../lens-input';

function setup() {
  const track = new EventTarget() as HTMLElement;
  const view = new EventTarget();
  Object.defineProperty(track, 'ownerDocument', { value: { defaultView: view } });
  track.setPointerCapture = vi.fn();
  track.hasPointerCapture = vi.fn(() => true);
  track.releasePointerCapture = vi.fn();
  const listen = vi.spyOn(track, 'addEventListener');
  const down = vi.fn();
  const finish = vi.fn();
  const move = vi.fn<(sample: LensSample) => void>();
  const detach = attachLensInput(track, { down, move, finish });
  function send(type: string, x = 0, time = 0, fields = {}) {
    const point = { clientX: x, clientY: 10, identifier: 0 };
    const event = Object.assign(new Event(type, { cancelable: true }), point, {
      pointerId: 8, pointerType: 'touch', isPrimary: true, button: 0,
      touches: [point], changedTouches: [point],
    }, fields);
    Object.defineProperty(event, 'timeStamp', { value: time });
    track.dispatchEvent(event);
    return event;
  }
  const xs = () => move.mock.calls.map(([sample]) => sample.clientX);
  return { track, view, listen, down, move, finish, send, xs, detach };
}

describe('lens input', () => {
  it('keeps early pointer movement, then follows only passive touch moves through reversals', () => {
    const { listen, send, move, xs } = setup();
    expect(listen).toHaveBeenCalledWith('touchmove', expect.any(Function), expect.objectContaining({ passive: true }));
    send('pointerdown');
    send('touchstart');
    send('pointermove', 4, 8);
    send('pointermove', 20, 16);
    send('touchmove', 20, 17);
    send('touchmove', 42.5, 24);
    send('pointermove', 80, 32);
    send('touchmove', 20, 32);
    send('touchmove', -5, 40);
    expect(xs()).toEqual([4, 20, 42.5, 20, -5]);
    expect(move).toHaveBeenNthCalledWith(3, { clientX: 42.5, clientY: 10, timeStamp: 24 });
  });

  it('accepts touch first, ignores other fingers and finishes once', () => {
    const { send, down, finish, xs } = setup();
    const other = { identifier: 1, clientX: 72, clientY: 42 };
    const first = { identifier: 0, clientX: 12, clientY: 17 };
    send('touchstart');
    send('pointerdown');
    send('pointerdown', 72, 1, { isPrimary: false, pointerId: 9 });
    send('touchstart', 72, 1, { touches: [first, other], changedTouches: [other] });
    send('touchmove', 72, 2, { changedTouches: [other] });
    send('touchmove', 12, 8, { changedTouches: [other, first] });
    send('pointermove', 12, 8);
    send('touchend', 72, 9, { changedTouches: [other] });
    send('pointerup', 72, 10, { pointerId: 9 });
    send('touchmove', 30, 16);
    const up = send('pointerup', 30, 20);
    send('lostpointercapture');
    send('touchend', 30, 21);
    expect(down).toHaveBeenCalledOnce();
    expect(xs()).toEqual([12, 30]);
    expect(finish).toHaveBeenCalledExactlyOnceWith(up, up);
  });

  it('drops a delayed first touch sample without replaying an old position', () => {
    const { send, xs } = setup();
    send('pointerdown');
    send('touchstart');
    send('pointermove', 36, 16);
    send('touchmove', 18, 8);
    send('touchmove', 36, 16);
    send('touchmove', 36, 20);
    send('touchmove', 28, 24);
    expect(xs()).toEqual([36, 28]);
  });

  it('keeps both axes at touch cadence without waiting for pointer updates', () => {
    const { send, move } = setup();
    send('pointerdown');
    send('touchstart');
    for (let i = 1; i <= 120; i++) {
      const time = i * 1000 / 120;
      const point = { identifier: 0, clientX: 20, clientY: i };
      send('touchmove', 20, time, { changedTouches: [point] });
      if (i % 2 === 0) send('pointermove', 20, time, point);
    }
    expect(move).toHaveBeenCalledTimes(120);
    expect(move).toHaveBeenLastCalledWith({ clientX: 20, clientY: 120, timeStamp: 1000 });
  });

  it.each(['touchcancel', 'pointercancel', 'lostpointercapture', 'touchend'])('resets on %s', type => {
    const { send, finish, xs } = setup();
    send('pointerdown');
    send('touchstart');
    send('touchmove', 24, 8);
    const end = send(type, 26, 12);
    send('touchmove', 90, 16);
    send('pointerup', 90, 20);
    expect(finish).toHaveBeenCalledExactlyOnceWith(end, expect.objectContaining({ clientX: 26, timeStamp: 12 }));
    send('pointerdown');
    send('pointermove', 4, 24);
    expect(xs()).toEqual([24, 4]);
  });

  it.each(['mouse', 'touch'])('cancels a %s drag on window blur and ignores a late release', pointerType => {
    const { view, track, send, finish, xs, detach } = setup();
    send('pointerdown', 0, 0, { pointerType });
    if (pointerType === 'touch') send('touchstart');
    send(pointerType === 'touch' ? 'touchmove' : 'pointermove', 60, 8);
    const blur = new Event('blur');
    view.dispatchEvent(blur);
    send('lostpointercapture');
    send('pointermove', 80, 10);
    send('pointerup', 80, 12);
    send('touchend', 80, 12);
    expect(track.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(8);
    expect(finish).toHaveBeenCalledExactlyOnceWith(blur, expect.objectContaining({ clientX: 60 }));
    send('pointerdown', 0, 16, { pointerType });
    send('pointermove', 10, 24);
    expect(xs()).toEqual([60, 10]);
    detach();
    view.dispatchEvent(blur);
    expect(finish).toHaveBeenCalledOnce();
  });

  it.each(['mouse', 'pen', 'touch'])('supports a %s pointer without touch moves and detaches cleanly', pointerType => {
    const { track, down, send, xs, detach, finish } = setup();
    send('pointerdown', 0, 0, { pointerType, button: 2 });
    send('pointerdown', 0, 0, { pointerType, isPrimary: false });
    send('pointerdown', 0, 0, { pointerType });
    send('pointermove', 10, 8, { pointerType });
    send('pointermove', 20, 16, { pointerType, pointerId: 9 });
    send('pointerup', 10, 24, { pointerType });
    detach();
    send('pointerdown');
    send('touchstart');
    send('touchmove', 30);
    expect(track.setPointerCapture).toHaveBeenCalledExactlyOnceWith(8);
    expect(down).toHaveBeenCalledOnce();
    expect(xs()).toEqual([10]);
    expect(finish).toHaveBeenCalledOnce();
  });
});
