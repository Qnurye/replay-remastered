import { contrastRatio, hexToRgb, hslToHex, rgbToHsl } from '../color';

export interface BandTone {
  fill: string;
  ink: string;
}

const BACKDROP_CONTRAST = 1.6;
const NEIGHBOUR_DISTANCE = 80;
const STEP = 0.02;
const LIGHT_INK = '#ffffff';
const DARK_INK = '#141414';

function distance(left: string, right: string) {
  const a = hexToRgb(left);
  const b = hexToRgb(right);
  const redMean = (a.r + b.r) / 510;
  return Math.sqrt((2 + redMean) * (a.r - b.r) ** 2 + 4 * (a.g - b.g) ** 2 + (3 - redMean) * (a.b - b.b) ** 2);
}

function settle(color: string, backdrop: string, neighbour: string | null) {
  const { h, s, l } = rgbToHsl(hexToRgb(color));
  let best = color;
  let bestMargin = -Infinity;
  for (let offset = 0; offset <= 1; offset += STEP) {
    for (const lightness of [l + offset, l - offset]) {
      if (lightness < 0 || lightness > 1) continue;
      const candidate = offset ? hslToHex({ h, s, l: lightness }) : color;
      const margin = Math.min(
        contrastRatio(candidate, backdrop) / BACKDROP_CONTRAST,
        neighbour ? distance(candidate, neighbour) / NEIGHBOUR_DISTANCE : Infinity,
      );
      if (margin >= 1) return candidate;
      if (margin > bestMargin) {
        best = candidate;
        bestMargin = margin;
      }
    }
  }
  return best;
}

export function bandTones(colors: readonly (string | null)[], backdrop: string): (BandTone | null)[] {
  let neighbour: string | null = null;
  return colors.map(color => {
    if (!color) {
      neighbour = null;
      return null;
    }
    const fill = settle(color, backdrop, neighbour);
    neighbour = fill;
    return { fill, ink: contrastRatio(fill, LIGHT_INK) >= contrastRatio(fill, DARK_INK) ? LIGHT_INK : DARK_INK };
  });
}
