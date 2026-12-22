import type { LandingCover } from './covers';

export const HEADLINE_BLEED = 48;

export type RibbonRect = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom' | 'width' | 'height'>;

export interface RibbonLayout {
  width: number;
  height: number;
  ratio: number;
  anchor?: RibbonRect;
  headline: RibbonRect;
  lenses: { count: number; boxes: Float32Array; shapes: Float32Array };
}

export type RibbonMessage =
  | { type: 'layout'; layout: RibbonLayout }
  | { type: 'headline'; bitmap: ImageBitmap }
  | { type: 'awake'; value: boolean }
  | { type: 'down' | 'move' | 'up' | 'cancel'; x: number; y: number; id: number; time: number; touch: boolean };

export type RibbonInit = { type: 'init'; canvas: OffscreenCanvas; covers: readonly LandingCover[]; animated: boolean };
