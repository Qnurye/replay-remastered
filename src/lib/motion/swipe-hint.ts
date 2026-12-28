const delayMs = 2400;

const outward = 'cubic-bezier(0.22, 0.68, 0.36, 1)';
const inward = 'cubic-bezier(0.64, 0, 0.78, 0.32)';
const bounce: Keyframe[] = [
  { offset: 0, transform: 'translateX(0)', easing: outward },
  { offset: 0.2, transform: 'translateX(7px)', easing: inward },
  { offset: 0.4, transform: 'translateX(0)', easing: outward },
  { offset: 0.53, transform: 'translateX(3px)', easing: inward },
  { offset: 0.66, transform: 'translateX(0)' },
  { offset: 1, transform: 'translateX(0)' },
];

export function nudgeForward(node: Element) {
  return node.animate(bounce, { duration: 1000, iterations: 2 });
}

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
