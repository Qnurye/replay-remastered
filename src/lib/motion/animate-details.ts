import { prefersReducedMotion } from './reduced-motion';

export function animateDetails(summary: HTMLElement) {
  const details = summary.closest('details');
  if (!details || typeof details.animate !== 'function') return;

  let motions: Animation[] = [];
  let expanding = false;

  function stop() {
    for (const motion of motions) {
      motion.onfinish = null;
      motion.cancel();
    }
    motions = [];
    details?.removeAttribute('data-closing');
  }

  const toggle = (event: MouseEvent) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    expanding = motions.length ? !expanding : !details.open;
    const content = Array.from(details.children).filter(child => child !== summary);
    if (prefersReducedMotion() || !content.length) {
      stop();
      details.open = expanding;
      return;
    }
    details.open = true;
    details.toggleAttribute('data-closing', !expanding);
    if (motions.length) {
      for (const motion of motions) motion.reverse();
      return;
    }
    motions = content.map(child => child.animate(
      [{ transform: 'translateY(-8px) scaleY(0.96)', opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both', direction: expanding ? 'normal' : 'reverse' },
    ));
    motions[0].onfinish = () => {
      details.open = expanding;
      stop();
    };
  };

  summary.addEventListener('click', toggle);
  return () => {
    summary.removeEventListener('click', toggle);
    stop();
  };
}
