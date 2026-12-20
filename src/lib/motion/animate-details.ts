import { prefersReducedMotion } from './reduced-motion';

export function animateDetails(summary: HTMLElement) {
  const details = summary.closest('details');
  if (!details || typeof details.animate !== 'function') return;

  let motion: Animation | undefined;
  let expanding = false;

  const toggle = (event: MouseEvent) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    expanding = motion ? !expanding : !details.open;
    const start = details.offsetHeight;
    motion?.cancel();
    motion = undefined;
    details.removeAttribute('data-closing');

    if (prefersReducedMotion()) {
      details.open = expanding;
      return;
    }

    details.open = true;
    details.toggleAttribute('data-closing', !expanding);
    const end = expanding ? details.offsetHeight : summary.offsetHeight;
    const animation = details.animate(
      { height: [`${start}px`, `${end}px`] },
      { duration: expanding ? 360 : 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' },
    );
    motion = animation;
    animation.onfinish = () => {
      if (motion !== animation) return;
      details.open = expanding;
      details.removeAttribute('data-closing');
      motion = undefined;
      animation.cancel();
    };
  };

  summary.addEventListener('click', toggle);
  return () => {
    summary.removeEventListener('click', toggle);
    motion?.cancel();
    motion = undefined;
    details.removeAttribute('data-closing');
  };
}
