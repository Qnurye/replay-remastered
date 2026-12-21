const delayMs = 2400;

export function watchSwipeHint(page: Document, ready: () => void) {
  let timer: ReturnType<typeof setTimeout>;

  function stop() {
    clearTimeout(timer);
    page.removeEventListener('visibilitychange', schedule);
  }

  function schedule() {
    clearTimeout(timer);
    if (page.hidden) return;
    timer = setTimeout(() => {
      stop();
      ready();
    }, delayMs);
  }

  page.addEventListener('visibilitychange', schedule);
  schedule();
  return stop;
}
