import type { ResolvedArtwork, SlidePalette } from './types';

export function normalizeHex(hex: string | undefined, fallback = '#1c1a18'): string {
  const value = hex?.trim().replace(/^#/, '').toLowerCase();
  if (!value) return fallback;
  if (/^[0-9a-f]{3}$/.test(value)) return '#' + value.replace(/./g, '$&$&');
  return /^[0-9a-f]{6}$/.test(value) ? '#' + value : fallback;
}

export function hexToRgb(hex: string) {
  const value = parseInt(normalizeHex(hex).slice(1), 16);
  return { r: value >> 16, g: (value >> 8) & 255, b: value & 255 };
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
  return Math.round(value).toString(16).padStart(2, '0');
}

export function hslToHex({ h, s, l }: ReturnType<typeof rgbToHsl>): string {
  const amplitude = s * Math.min(l, 1 - l);
  function channel(offset: number) {
    const k = (offset + h / 30) % 12;
    return byteHex(255 * (l - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  }
  return '#' + channel(0) + channel(8) + channel(4);
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  function linear(byte: number) {
    const value = byte / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const a = relativeLuminance(hexA);
  const b = relativeLuminance(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function adjustLightness(hex: string, lighter: boolean, against: string, target: number) {
  if (contrastRatio(hex, against) >= target) return hex;
  const hsl = rgbToHsl(hexToRgb(hex));
  let low = 0;
  let high = 1;
  let result = lighter ? '#ffffff' : '#000000';
  for (let i = 0; i < 10; i++) {
    const l = (low + high) / 2;
    const candidate = hslToHex({ ...hsl, l });
    const passes = contrastRatio(candidate, against) >= target;
    if (passes) result = candidate;
    if (passes === lighter) high = l;
    else low = l;
  }
  return result;
}

export function buildSlidePalette(artwork: ResolvedArtwork): SlidePalette {
  const sourceBg = normalizeHex(artwork.bgColor, '#161412');
  const isDark = contrastRatio(sourceBg, '#fff') >= contrastRatio(sourceBg, '#000');
  const ink = isDark ? '#ffffff' : '#000000';
  const bg = adjustLightness(sourceBg, !isDark, ink, 7);
  const foreground = (color: string, ratio = 4.5) =>
    adjustLightness(normalizeHex(color, ink), isDark, bg, ratio);
  const textPrimary = foreground(artwork.textColor1, 7);
  const textSecondary = foreground(artwork.textColor2);
  const base = hexToRgb(bg);
  const text = hexToRgb(textPrimary);
  function tint(strength: number) {
    return '#' + (['r', 'g', 'b'] as const)
      .map(key => byteHex(base[key] + strength * (text[key] - base[key]))).join('');
  }
  return {
    bg,
    bgElevated: tint(0.1),
    bgSubtle: tint(0.06),
    textPrimary,
    textSecondary,
    textMuted: foreground(tint(0.6)),
    accent: foreground(artwork.textColor3, 3),
    border: foreground(artwork.textColor4, 1.5),
    isDark,
    contrastPrimary: contrastRatio(bg, textPrimary),
    contrastSecondary: contrastRatio(bg, textSecondary),
    sourceBg,
  };
}

export function paletteToCssVars(palette: SlidePalette): string {
  return [
    `--bg: ${palette.bg}`,
    `--bg-elevated: ${palette.bgElevated}`,
    `--bg-subtle: ${palette.bgSubtle}`,
    `--text-primary: ${palette.textPrimary}`,
    `--text-secondary: ${palette.textSecondary}`,
    `--text-muted: ${palette.textMuted}`,
    `--accent: ${palette.accent}`,
    `--border: ${palette.border}`,
  ].join('; ');
}
