import type { PosterVariant, ReplayReport } from '../types';

export const POSTER_WIDTH = 1080;
export const POSTER_HEIGHT = 1920;

export async function renderSharePoster(
  canvas: HTMLCanvasElement,
  _report: ReplayReport,
  _variant: PosterVariant = 'ribbon',
): Promise<void> {
  canvas.width = POSTER_WIDTH;
  canvas.height = POSTER_HEIGHT;
}
