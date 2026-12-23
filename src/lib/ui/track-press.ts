export function trackPress(node: HTMLElement) {
  const onPointerDown = (event: PointerEvent) => {
    const surface = event.target instanceof Element ? event.target.closest<HTMLElement>('.lg-surface') : null;
    if (!surface || !node.contains(surface) || surface.querySelector(':scope > .glass-material.is-live')) return;
    const bounds = surface.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    surface.style.setProperty('--press-x', `${(((event.clientX - bounds.left) / bounds.width) * 100).toFixed(1)}%`);
    surface.style.setProperty('--press-y', `${(((event.clientY - bounds.top) / bounds.height) * 100).toFixed(1)}%`);
  };
  node.addEventListener('pointerdown', onPointerDown, { passive: true });
  return () => node.removeEventListener('pointerdown', onPointerDown);
}

export function trackGlassPress(node: HTMLElement, glow: (x: number | null) => void) {
  if (!node.matches('button, a[href], [role="button"]')) return;
  const events = new AbortController();
  const options = { signal: events.signal, passive: true };
  let contact: AbortController | undefined;

  function end() {
    if (!contact) return;
    contact.abort();
    contact = undefined;
    glow(null);
  }

  function begin(x: number) {
    contact = new AbortController();
    const active = { signal: contact.signal, passive: true };
    window.addEventListener('blur', end, active);
    node.addEventListener('blur', end, active);
    glow(x);
    return { ...active, capture: true };
  }

  node.addEventListener('pointerdown', event => {
    if (contact || !event.isPrimary || event.button !== 0 || node.matches(':disabled')) return;
    const { left, width } = node.getBoundingClientRect();
    if (!width) return;
    const position = (x: number) => Math.min(1, Math.max(0, (x - left) / width));
    const active = begin(position(event.clientX));
    const release = (next: PointerEvent) => {
      if (next.pointerId === event.pointerId) end();
    };
    window.addEventListener('pointermove', next => {
      if (next.pointerId === event.pointerId) glow(position(next.clientX));
    }, active);
    window.addEventListener('pointerup', release, active);
    window.addEventListener('pointercancel', release, active);
    node.addEventListener('lostpointercapture', release, active);
  }, options);

  node.addEventListener('keydown', event => {
    if (contact || event.repeat || (event.key !== ' ' && event.key !== 'Enter')) return;
    const active = begin(0.5);
    window.addEventListener('keyup', next => {
      if (next.key === event.key) end();
    }, active);
  }, options);

  return () => {
    contact?.abort();
    events.abort();
  };
}
