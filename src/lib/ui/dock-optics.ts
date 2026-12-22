import { FLAT_GLASS, GLASS_SCALE, glassDisplacement, glassMap, nativeGlassOptics } from './glass-optics';

export const DOCK_HEIGHT = 48;
export const DOCK_PROGRESS_WIDTH = 120;
export const DOCK_SCALE = GLASS_SCALE;

export const DOCK_DISPLACEMENT = glassDisplacement({ width: DOCK_PROGRESS_WIDTH, height: DOCK_HEIGHT, radius: DOCK_HEIGHT / 2 });

export type DockBackground = readonly [base: HTMLElement, tint: HTMLElement];

export function lensMap(width: number, scale = DOCK_SCALE) {
  return glassMap({ width, height: DOCK_HEIGHT, radius: DOCK_HEIGHT / 2 }, scale);
}

export function trackDock(nav: HTMLElement, source: HTMLElement, background: DockBackground) {
  const flat = matchMedia(FLAT_GLASS);
  const native = nativeGlassOptics();
  let dispose: (() => void) | undefined;
  let mounted = true;

  function update() {
    dispose?.();
    dispose = undefined;
    delete nav.dataset.optics;
    if (flat.matches) return;
    if (native) {
      nav.dataset.optics = 'backdrop';
      return;
    }
    void import('./dock-projection').then(({ projectDock }) => {
      if (!mounted || flat.matches || dispose) return;
      dispose = projectDock(nav, source, background);
      if (dispose) nav.dataset.optics = 'projection';
    }).catch(() => {
      if (mounted && !dispose) delete nav.dataset.optics;
    });
  }

  flat.addEventListener('change', update);
  update();
  return () => {
    mounted = false;
    flat.removeEventListener('change', update);
    dispose?.();
    delete nav.dataset.optics;
  };
}
