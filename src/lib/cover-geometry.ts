export const COVER_RADIUS_PERCENT = 4.5;
export const RAIL_CELL_RADIUS = 4;
export const SLEEVE_REFERENCE_PX = 212;
export const CRATE_RADIUS = 6;

export interface CrateSlot {
  offset: number;
  shift: number;
  depth: number;
  rotateY: number;
  scale: number;
  zIndex: number;
  shade: number;
  peek: number;
  lit: number;
  opacity: number;
}

export function coverRadius(width: number, height = width) {
  return Math.min(width, height) * COVER_RADIUS_PERCENT / 100;
}

export function squareScaleAtAngle(degrees: number) {
  const radians = degrees * Math.PI / 180;
  return 1 / (Math.abs(Math.cos(radians)) + Math.abs(Math.sin(radians)));
}

export function sleeveSize(viewportWidth: number, viewportHeight: number, crateWidth: number) {
  if (viewportWidth >= 720) {
    return Math.max(128, Math.min(272, Math.round(crateWidth * 0.66), viewportHeight - 230));
  }
  return Math.max(128, Math.min(SLEEVE_REFERENCE_PX, Math.round(crateWidth * 0.55), viewportHeight - 450));
}

export function crateSlot(offset: number): CrateSlot {
  const abs = Math.abs(offset);
  const side = Math.sign(offset);
  const near = Math.min(1, abs);
  const far = Math.max(0, abs - 1);
  const spread = near * 148 + far * 46 + Math.sin(near * Math.PI) * 18;
  return {
    offset,
    shift: (side * spread) / SLEEVE_REFERENCE_PX,
    depth: abs === 0 ? 0 : -near * 64 - far * 18,
    rotateY: side === 0 ? 0 : -side * near * 52,
    scale: abs < 1 ? 1 - abs * 0.14 : Math.max(0.72, 0.86 - far * 0.04),
    zIndex: 100 - Math.round(abs * 12),
    shade: Math.min(0.68, near * 0.36 + far * 0.06),
    peek: Math.max(0, 1 - abs * 1.6),
    lit: Math.max(0, 1 - abs * 1.15),
    opacity: Math.min(1, Math.max(0, CRATE_RADIUS + 0.5 - abs)),
  };
}

export function crateSlotStyle(offset: number) {
  const slot = crateSlot(offset);
  return [
    `transform: translate3d(calc(var(--sleeve) * ${slot.shift.toFixed(5)}), 0, ${slot.depth.toFixed(2)}px) rotateY(${slot.rotateY.toFixed(2)}deg) scale(${slot.scale.toFixed(4)})`,
    `z-index: ${slot.zIndex}`,
    `opacity: ${slot.opacity.toFixed(3)}`,
    `--shade: ${slot.shade.toFixed(3)}`,
    `--peek: ${slot.peek.toFixed(3)}`,
    `--lit: ${slot.lit.toFixed(3)}`,
  ].join('; ');
}
