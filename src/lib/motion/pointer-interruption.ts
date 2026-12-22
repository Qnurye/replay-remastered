export function interruptDrag(cancel: (pointerId: number) => void) {
  return (node: HTMLElement) => {
    const doc = node.ownerDocument;
    const view = doc.defaultView!;
    let active: AbortController | undefined;

    function begin(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0 || active) return;
      const { pointerId } = event;
      active = new AbortController();
      const options = { signal: active.signal, capture: true };

      function finish(interrupted: boolean) {
        active?.abort();
        active = undefined;
        if (!interrupted) return;
        cancel(pointerId);
        if (node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
      }

      function end(next: PointerEvent) {
        if (next.pointerId !== pointerId) return;
        if (next.type === 'lostpointercapture' && next.target !== node) return;
        finish(next.type !== 'pointerup' || !next.composedPath().includes(node));
      }

      view.addEventListener('pointerup', end, options);
      view.addEventListener('pointercancel', end, options);
      node.addEventListener('lostpointercapture', end, options);
      view.addEventListener('blur', () => finish(true), { signal: active.signal });
      doc.addEventListener('visibilitychange', () => {
        if (doc.hidden) finish(true);
      }, options);
    }

    node.addEventListener('pointerdown', begin, true);
    return () => {
      active?.abort();
      node.removeEventListener('pointerdown', begin, true);
    };
  };
}
