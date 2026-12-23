export type LensSample = Pick<PointerEvent, 'clientX' | 'clientY' | 'timeStamp'>;

interface LensHandlers {
  down: (event: PointerEvent) => void;
  move: (sample: LensSample) => void;
  finish: (event: Event, sample: LensSample) => void;
}

export function attachLensInput(track: HTMLElement, handlers: LensHandlers) {
  const events = new AbortController();
  const passive = { passive: true, signal: events.signal };
  let pointer: PointerEvent | undefined;
  let touchId: number | undefined;
  let lastTouch: LensSample | undefined;

  track.addEventListener('pointerdown', event => {
    event.stopImmediatePropagation();
    if (pointer || !event.isPrimary || event.button !== 0) return;
    pointer = event;
    track.setPointerCapture(event.pointerId);
    handlers.down(event);
  }, passive);

  track.addEventListener('pointermove', event => {
    if (pointer?.pointerId !== event.pointerId) return;
    event.stopPropagation();
    if (lastTouch) return;
    pointer = event;
    handlers.move(event);
  }, passive);

  function finish(event: Event, sample: LensSample) {
    pointer = undefined;
    touchId = undefined;
    lastTouch = undefined;
    handlers.finish(event, sample);
  }

  track.ownerDocument.defaultView?.addEventListener('blur', event => {
    if (!pointer) return;
    const { pointerId } = pointer;
    finish(event, lastTouch ?? pointer);
    if (track.hasPointerCapture(pointerId)) track.releasePointerCapture(pointerId);
  }, passive);

  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    track.addEventListener(name, event => {
      if (pointer?.pointerId !== event.pointerId) return;
      event.stopPropagation();
      finish(event, event);
    }, passive);
  }

  function touch(event: TouchEvent) {
    event.stopPropagation();
    if (event.type === 'touchstart') {
      if (event.touches.length === 1) touchId = event.touches[0].identifier;
      return;
    }
    if (pointer?.pointerType !== 'touch' || touchId === undefined) return;
    for (let i = 0; i < event.changedTouches.length; i++) {
      const point = event.changedTouches[i];
      if (point.identifier !== touchId) continue;
      const { clientX, clientY } = point;
      const sample = { clientX, clientY, timeStamp: event.timeStamp };
      if (event.type !== 'touchmove') return finish(event, sample);
      const previous = lastTouch ?? pointer;
      if (sample.timeStamp < previous.timeStamp) return;
      lastTouch = sample;
      if (clientX === previous.clientX && clientY === previous.clientY) return;
      return handlers.move(sample);
    }
  }

  for (const name of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
    track.addEventListener(name, touch, passive);
  }
  return () => events.abort();
}
