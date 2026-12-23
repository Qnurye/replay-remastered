export const LENS_BEZEL = 36;
export const LENS_FALLOFF = 8;
export const LENS_EDGE_SCALE = 0.68;
export const LENS_INNER_SCALE = 0.903;
export const LENS_CHROMA = 0.44;
export const LENS_SPLIT = LENS_CHROMA * 6;

export function lensFit(width: number) {
  return Math.min(1, width / 382);
}

export interface RoundedRectSample {
  distance: number;
  nx: number;
  ny: number;
}

export function roundedRectSdf(px: number, py: number, halfW: number, halfH: number, corner: number): RoundedRectSample {
  const radius = Math.min(Math.min(halfW, halfH), Math.max(0, corner));
  const qx = Math.abs(px) - (halfW - radius);
  const qy = Math.abs(py) - (halfH - radius);
  const sx = Math.max(qx, 0);
  const sy = Math.max(qy, 0);
  const spineLen = Math.hypot(sx, sy);
  let nx = 0;
  let ny = 1;
  if (spineLen > 0.0001) {
    nx = (sx / spineLen) * Math.sign(px + 0.00001);
    ny = (sy / spineLen) * Math.sign(py + 0.00001);
  } else if (qx > qy) {
    nx = Math.sign(px + 0.00001);
    ny = 0;
  } else {
    nx = 0;
    ny = Math.sign(py + 0.00001);
  }
  const distance = spineLen + Math.min(Math.max(qx, qy), 0) - radius;
  return { distance, nx, ny };
}
