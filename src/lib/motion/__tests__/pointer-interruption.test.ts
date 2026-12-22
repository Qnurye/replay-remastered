import { expect, it, vi } from 'vitest';
import { interruptDrag } from '../pointer-interruption';

function surface() {
  const view = new EventTarget();
  const doc = Object.assign(new EventTarget(), { defaultView: view, hidden: false });
  const node = Object.assign(new EventTarget(), {
    ownerDocument: doc,
    hasPointerCapture: () => true,
    releasePointerCapture: vi.fn(),
  });
  const cancel = vi.fn();
  const destroy = interruptDrag(cancel)(node as unknown as HTMLElement);
  function send(name: string, pointerId = 7) {
    const event = Object.assign(new Event(name), { pointerId, isPrimary: true, button: 0, composedPath: () => [node, view] });
    (name === 'pointerdown' || name === 'lostpointercapture' ? node : view).dispatchEvent(event);
  }
  return { doc, node, send, cancel, destroy };
}

it.each(['blur', 'pointercancel', 'lostpointercapture', 'visibilitychange'])('cancels exactly once on %s', event => {
  const { doc, node, send, cancel, destroy } = surface();
  send('pointerdown');
  send('pointerup', 8);
  if (event === 'visibilitychange') {
    doc.hidden = true;
    doc.dispatchEvent(new Event(event));
  } else send(event);
  expect(cancel).toHaveBeenCalledExactlyOnceWith(7);
  expect(node.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(7);
  send('lostpointercapture');
  send('pointerup');
  send('blur');
  expect(cancel).toHaveBeenCalledOnce();
  destroy();
});

it('leaves a completed pointer alone and drops pending listeners on unmount', () => {
  const { send, cancel, destroy } = surface();
  send('pointerdown');
  send('pointerup');
  send('lostpointercapture');
  send('blur');
  send('pointerdown');
  destroy();
  send('blur');
  expect(cancel).not.toHaveBeenCalled();
});
