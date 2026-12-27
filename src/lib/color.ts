import type { ResolvedArtwork, SlidePalette } from './types';
import { byteHex, contrastFromLum, hexToRgb, isDarkLuminance, luminanceRgb, normalizeHex, relativeLuminance } from './color-rgb';

export { contrastFromLum, contrastRatio, hexToRgb, isDarkLuminance, luminanceRgb, normalizeHex, relativeLuminance } from './color-rgb';

const paletteCache = new Map<string, SlidePalette>();
export const DEFAULT_ARTWORK_ACCENT = '#d9a066';

export function rgbToHsl({ r, g, b }: ReturnType<typeof hexToRgb>) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const range = max - min;
  if (!range) return { h: 0, s: 0, l };
  const sector = max === r ? (g - b) / range
    : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return { h: (sector * 60 + 360) % 360, s: range / (1 - Math.abs(2 * l - 1)), l };
}

function hslChannelByte(h: number, l: number, amplitude: number, offset: number): number {
  const k = (offset + h / 30) % 12;
  return Math.round(255 * (l - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
}

export function hslToHex({ h, s, l }: ReturnType<typeof rgbToHsl>): string {
  const amplitude = s * Math.min(l, 1 - l);
  return '#' +
    byteHex(hslChannelByte(h, l, amplitude, 0)) +
    byteHex(hslChannelByte(h, l, amplitude, 8)) +
    byteHex(hslChannelByte(h, l, amplitude, 4));
}

function adjustLightness(hex: string, lighter: boolean, againstLum: number, target: number) {
  const rgb = hexToRgb(hex);
  if (contrastFromLum(luminanceRgb(rgb.r, rgb.g, rgb.b), againstLum) >= target) return hex;
  const { h, s } = rgbToHsl(rgb);
  let low = 0;
  let high = 1;
  let bestR = lighter ? 255 : 0;
  let bestG = bestR;
  let bestB = bestR;
  for (let i = 0; i < 10; i++) {
    const l = (low + high) * 0.5;
    const amplitude = s * (l < 0.5 ? l : 1 - l);
    const r = hslChannelByte(h, l, amplitude, 0);
    const g = hslChannelByte(h, l, amplitude, 8);
    const b = hslChannelByte(h, l, amplitude, 4);
    const passes = contrastFromLum(luminanceRgb(r, g, b), againstLum) >= target;
    if (passes) {
      bestR = r;
      bestG = g;
      bestB = b;
    }
    if (passes === lighter) high = l;
    else low = l;
  }
  return '#' + byteHex(bestR) + byteHex(bestG) + byteHex(bestB);
}

export function sheetBackground({ bg, isDark }: Pick<SlidePalette, 'bg' | 'isDark'>): string {
  return adjustLightness(bg, !isDark, isDark ? 1 : 0, isDark ? 15 : 9);
}

function chroma(hex: string) {
  const { r, g, b } = hexToRgb(hex);
  return Math.max(r, g, b) - Math.min(r, g, b);
}

export function coverSwatch(artwork: ResolvedArtwork) {
  const source = normalizeHex(artwork.bgColor, '');
  if (!source || artwork.hasSourceBg === false || artwork.isPlaceholder || chroma(source) > 32) return source;
  let best = source;
  let strongest = artwork.hasSourceBg ? 64 : 100;
  for (const color of [artwork.textColor1, artwork.textColor2, artwork.textColor3, artwork.textColor4]) {
    const hex = normalizeHex(color, '');
    if (!hex || hex === DEFAULT_ARTWORK_ACCENT) continue;
    const strength = chroma(hex);
    if (strength > strongest) {
      best = hex;
      strongest = strength;
    }
  }
  return best;
}

function tintedPaper(swatch: string, dark: boolean) {
  const { h, s, l } = rgbToHsl(hexToRgb(swatch));
  return hslToHex({ h, s: Math.min(0.72, s), l: dark ? 0.14 + l * 0.2 : 0.7 + l * 0.2 });
}

export function buildSlidePalette(artwork: ResolvedArtwork): SlidePalette {
  const original = artwork.isPlaceholder ? false : artwork.hasSourceBg;
  const cacheKey = `${original}|${artwork.bgColor}|${artwork.textColor1}|${artwork.textColor2}|${artwork.textColor3}|${artwork.textColor4}`;
  const cached = paletteCache.get(cacheKey);
  if (cached) return cached;

  const sourceBg = normalizeHex(artwork.bgColor, '#161412');
  const sourceLum = relativeLuminance(sourceBg);
  const isDark = isDarkLuminance(sourceLum);
  const ink = isDark ? '#ffffff' : '#000000';
  const inkLum = isDark ? 1 : 0;
  const swatch = coverSwatch(artwork) || sourceBg;
  const paper = swatch === sourceBg ? sourceBg : tintedPaper(swatch, isDark);
  const bg = adjustLightness(paper, !isDark, inkLum, 7);
  const bgRgb = hexToRgb(bg);
  const bgLum = luminanceRgb(bgRgb.r, bgRgb.g, bgRgb.b);
  const foreground = (color: string, ratio = 4.5) =>
    adjustLightness(normalizeHex(color, ink), isDark, bgLum, ratio);
  const textPrimary = foreground(artwork.textColor1, 7);
  const textSecondary = foreground(artwork.textColor2);
  const textRgb = hexToRgb(textPrimary);
  function tint(strength: number) {
    return '#' +
      byteHex(bgRgb.r + strength * (textRgb.r - bgRgb.r)) +
      byteHex(bgRgb.g + strength * (textRgb.g - bgRgb.g)) +
      byteHex(bgRgb.b + strength * (textRgb.b - bgRgb.b));
  }
  const palette: SlidePalette = {
    bg,
    bgElevated: tint(0.1),
    bgSubtle: tint(0.06),
    textPrimary,
    textSecondary,
    textMuted: foreground(tint(0.6)),
    accent: foreground(swatch === sourceBg ? artwork.textColor3 : swatch, 3),
    border: foreground(artwork.textColor4, 1.5),
    isDark,
    contrastPrimary: contrastFromLum(bgLum, luminanceRgb(textRgb.r, textRgb.g, textRgb.b)),
    contrastSecondary: contrastFromLum(bgLum, relativeLuminance(textSecondary)),
    sourceBg,
  };
  if (paletteCache.size >= 512) paletteCache.clear();
  paletteCache.set(cacheKey, palette);
  return palette;
}

export function plainSleeve(background: string): string {
  const color = normalizeHex(background);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <path fill="${color}" d="M0 0h256v256H0z"/>
    <circle cx="128" cy="128" r="109" fill="#181716" fill-opacity=".86"/>
    <g fill="none" stroke="#fff" opacity=".15">
      <circle cx="128" cy="128" r="101"/>
      <circle cx="128" cy="128" r="86"/>
      <circle cx="128" cy="128" r="65"/>
      <circle cx="128" cy="128" r="49"/>
    </g>
    <circle cx="128" cy="128" r="40" fill="#f1e6cb"/>
    <circle cx="128" cy="128" r="5" fill="${color}"/>
  </svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function paletteToCssVars(palette: SlidePalette): string {
  return `--bg: ${palette.bg}; --bg-elevated: ${palette.bgElevated}; --bg-subtle: ${palette.bgSubtle}; --text-primary: ${palette.textPrimary}; --text-secondary: ${palette.textSecondary}; --text-muted: ${palette.textMuted}; --accent: ${palette.accent}; --border: ${palette.border}`;
}
