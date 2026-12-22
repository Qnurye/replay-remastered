import { sanitizeDisplayText as posterText } from '../copy/display-text';
import type { GenreDesign } from '../genre-design';
import type { Sleeve } from '../pressing';
import type { SlidePalette } from '../types';
import type { PosterEdition } from './edition';
import type { PageCover } from './page';

export const POSTER_WIDTH = 1080;
export const POSTER_HEIGHT = 1920;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TextStyle {
  size: number;
  minSize: number;
  tracking?: number;
  family: string;
  weight: string;
}

export type PosterBlock = Box & (
  | { kind: 'text'; text: string; fittedSize?: number; maxLines?: number; style: TextStyle; color: string; align: CanvasTextAlign; brand?: boolean }
  | { kind: 'cover'; url: string; sleeve: Sleeve; tucked: boolean; rotation?: number }
  | { kind: 'album'; url: string }
  | { kind: 'art'; url: string; sleeve: Sleeve; options: PageCover }
  | { kind: 'drawing'; paint: (ctx: CanvasRenderingContext2D) => void }
  | { kind: 'lettering'; design: GenreDesign }
);

export type TextBlock = Extract<PosterBlock, { kind: 'text' }>;

export interface PosterLayout {
  edition: PosterEdition;
  width: number;
  height: number;
  palette: SlidePalette;
  blocks: PosterBlock[];
}

export function posterTextWriter(blocks: PosterBlock[], body: string, textPrimary: string, modern: boolean) {
  return function text(
    value: string,
    x: number,
    y: number,
    boxWidth: number,
    size: number,
    family = body,
    color = textPrimary,
    align: CanvasTextAlign = 'left',
    lines = 1,
    weight = '',
    minSize = size,
  ) {
    const block: TextBlock = {
      kind: 'text',
      text: posterText(value),
      x,
      y,
      width: boxWidth,
      height: Math.ceil(size * 1.2) * lines,
      style: { size, minSize, family, weight, tracking: modern && weight === '900' ? -size * 0.035 : 0 },
      color,
      align,
    };
    blocks.push(block);
    return block;
  };
}
