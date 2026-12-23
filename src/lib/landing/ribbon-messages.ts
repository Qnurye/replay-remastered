import type { LandingCover } from './covers';

export type RibbonRect = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom' | 'width' | 'height'>;

export interface RibbonLayout {
  left: number;
  top: number;
  width: number;
  height: number;
  ratio: number;
  anchor?: RibbonRect;
  headline: RibbonRect;
  lenses: { count: number; boxes: Float32Array; shapes: Float32Array };
}

export type RibbonMessage =
  | { type: 'layout'; layout: RibbonLayout }
  | { type: 'awake'; value: boolean; cruise: boolean }
  | { type: 'down' | 'move' | 'up' | 'cancel'; x: number; y: number; id: number; time: number; touch: boolean };

export type RibbonInit = { type: 'init'; canvas: OffscreenCanvas; covers: readonly LandingCover[]; animated: boolean };
