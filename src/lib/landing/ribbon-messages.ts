import type { RibbonCover } from './ribbon-artwork';

export const MAX_LENSES = 8;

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
  | { type: 'artwork'; index: number; bitmap: ImageBitmap }
  | { type: 'layout'; layout: RibbonLayout }
  | { type: 'awake'; value: boolean }
  | { type: 'lights'; value: boolean }
  | { type: 'down' | 'move' | 'up' | 'cancel'; x: number; y: number; id: number; time: number; touch: boolean };

export interface RibbonSettings {
  animated: boolean;
  covers?: readonly RibbonCover[];
}

export type RibbonInit = RibbonSettings & { type: 'init'; canvas: OffscreenCanvas };
export type RibbonReply = 'unavailable' | 'painted' | { type: 'rasterize'; side: number };
