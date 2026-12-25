import type { ResolvedArtwork, SlidePalette } from './types';

const SRGB_LINEAR = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const v = i / 255;
  SRGB_LINEAR[i] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

const HEX_CHARS = '0123456789abcdef';
const paletteCache = new Map<string, SlidePalette>();
export const DEFAULT_ARTWORK_ACCENT = '#d9a066';

function hexNibble(code: number): number {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 97 && code <= 102) return code - 87;
  if (code >= 65 && code <= 70) return code - 55;
  return -1;
}

export function normalizeHex(hex: string | undefined, fallback = '#1c1a18'): string {
  if (!hex) return fallback;
  let start = 0;
  let end = hex.length;
  while (start < end && hex.charCodeAt(start) <= 32) start++;
  while (end > start && hex.charCodeAt(end - 1) <= 32) end--;
  if (start < end && hex.charCodeAt(start) === 35) start++;
  const len = end - start;
  if (len === 6) {
    let valid = true;
    for (let i = start; i < end; i++) {
      if (hexNibble(hex.charCodeAt(i)) < 0) {
        valid = false;
        break;
      }
    }
    if (valid) return `#${hex.slice(start, end).toLowerCase()}`;
    return fallback;
  }
  if (len === 3) {
    const c0 = hexNibble(hex.charCodeAt(start));
    const c1 = hexNibble(hex.charCodeAt(start + 1));
    const c2 = hexNibble(hex.charCodeAt(start + 2));
    if (c0 >= 0 && c1 >= 0 && c2 >= 0) {
      const a = HEX_CHARS[c0];
      const b = HEX_CHARS[c1];
      const c = HEX_CHARS[c2];
      return `#${a}${a}${b}${b}${c}${c}`;
    }
  }
  return fallback;
}

export function hexToRgb(hex: string) {
  const normalized = normalizeHex(hex);
  const r = (hexNibble(normalized.charCodeAt(1)) << 4) | hexNibble(normalized.charCodeAt(2));
  const g = (hexNibble(normalized.charCodeAt(3)) << 4) | hexNibble(normalized.charCodeAt(4));
  const b = (hexNibble(normalized.charCodeAt(5)) << 4) | hexNibble(normalized.charCodeAt(6));
  return { r, g, b };
}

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

function byteHex(value: number) {
  const n = Math.round(value);
  return HEX_CHARS[(n >> 4) & 15] + HEX_CHARS[n & 15];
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

export function luminanceRgb(r: number, g: number, b: number): number {
  return 0.2126 * SRGB_LINEAR[r] + 0.7152 * SRGB_LINEAR[g] + 0.0722 * SRGB_LINEAR[b];
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return luminanceRgb(r, g, b);
}

export function contrastFromLum(a: number, b: number): number {
  return a >= b ? (a + 0.05) / (b + 0.05) : (b + 0.05) / (a + 0.05);
}

export function contrastRatio(hexA: string, hexB: string): number {
  return contrastFromLum(relativeLuminance(hexA), relativeLuminance(hexB));
}

export function isDarkLuminance(luminance: number): boolean {
  return contrastFromLum(luminance, 1) >= contrastFromLum(luminance, 0);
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
