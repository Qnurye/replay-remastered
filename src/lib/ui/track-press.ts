export function trackPress(node: HTMLElement) {
  const onPointerDown = (event: PointerEvent) => {
    const surface = event.target instanceof Element ? event.target.closest<HTMLElement>('.lg-surface') : null;
    if (!surface || !node.contains(surface)) return;
    const bounds = surface.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    surface.style.setProperty('--press-x', `${(((event.clientX - bounds.left) / bounds.width) * 100).toFixed(1)}%`);
    surface.style.setProperty('--press-y', `${(((event.clientY - bounds.top) / bounds.height) * 100).toFixed(1)}%`);
  };
  node.addEventListener('pointerdown', onPointerDown, { passive: true });
  return () => node.removeEventListener('pointerdown', onPointerDown);
}
