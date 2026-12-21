export const LENS_BEZEL = 36;
export const LENS_FALLOFF = 8;
export const LENS_EDGE_SCALE = 0.68;
export const LENS_CHROMA = 0.44;
export const LENS_SPLIT = LENS_CHROMA * 6;

export function lensFit(width: number) {
  return Math.min(1, width / 382);
}
