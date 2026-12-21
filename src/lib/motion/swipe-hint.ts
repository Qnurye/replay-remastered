const waitMs = 4200;
const durationMs = 5000;

export function watchSwipeHint(page: Document, show: (visible: boolean) => void) {
  const held = new Set<number>();
  const events = new AbortController();
  const options = { capture: true, passive: true, signal: events.signal };
  let timer: ReturnType<typeof setTimeout>;
  let visible = false;

  function stop() {
    events.abort();
    clearTimeout(timer);
    if (visible) show(false);
    visible = false;
  }

  function schedule() {
    clearTimeout(timer);
    if (visible) return stop();
    if (held.size || page.hidden) return;
    timer = setTimeout(() => {
      if (page.querySelector('[aria-modal="true"],dialog[open]')) return schedule();
      visible = true;
      show(true);
      timer = setTimeout(stop, durationMs);
    }, waitMs);
  }

  function pointer(event: PointerEvent) {
    if (event.type === 'pointerdown') held.add(event.pointerId);
    else held.delete(event.pointerId);
    schedule();
  }

  for (const type of ['pointerdown', 'pointerup', 'pointercancel'] as const) {
    page.addEventListener(type, pointer, options);
  }
  for (const type of ['keydown', 'wheel', 'scroll', 'pointermove']) {
    page.addEventListener(type, schedule, options);
  }
  page.addEventListener('visibilitychange', () => {
    held.clear();
    schedule();
  }, options);
  schedule();
  return stop;
}
