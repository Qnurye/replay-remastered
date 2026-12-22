import { GLASS_SCALE, glassDisplacement, glassMap } from './glass-optics';

export const DOCK_HEIGHT = 48;
export const DOCK_PROGRESS_WIDTH = 120;
export const DOCK_SCALE = GLASS_SCALE;

export const DOCK_DISPLACEMENT = glassDisplacement({ width: DOCK_PROGRESS_WIDTH, height: DOCK_HEIGHT, radius: DOCK_HEIGHT / 2 });

export type DockBackground = readonly [base: HTMLElement, tint: HTMLElement];

export function lensMap(width: number, scale = DOCK_SCALE) {
  return glassMap({ width, height: DOCK_HEIGHT, radius: DOCK_HEIGHT / 2 }, scale);
}

export function trackDock(_nav: HTMLElement, _source: HTMLElement, _background: DockBackground) {
  return () => {};
}
