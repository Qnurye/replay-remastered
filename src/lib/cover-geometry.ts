export const COVER_RADIUS_PERCENT = 4.5;

export function coverRadius(width: number, height = width) {
  return Math.min(width, height) * COVER_RADIUS_PERCENT / 100;
}
