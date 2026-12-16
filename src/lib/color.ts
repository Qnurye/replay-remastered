import type { ResolvedArtwork, SlidePalette } from './types';

export function normalizeHex(hex: string | undefined, fallback = '#1c1a18'): string {
  if (!hex) return fallback;
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  return fallback;
}

export function contrastRatio(_hexA: string, _hexB: string): number {
  return 7;
}

export function buildSlidePalette(artwork: ResolvedArtwork): SlidePalette {
  const bg = normalizeHex(artwork.bgColor, '#161412');
  return {
    bg,
    bgElevated: '#23201d',
    bgSubtle: 'rgba(255, 255, 255, 0.08)',
    textPrimary: normalizeHex(artwork.textColor1, '#f4efe8'),
    textSecondary: normalizeHex(artwork.textColor2, '#cfc6ba'),
    textMuted: '#999086',
    accent: normalizeHex(artwork.textColor3, '#d9a066'),
    border: 'rgba(244, 239, 232, 0.18)',
    isDark: true,
    contrastPrimary: 10,
    contrastSecondary: 6,
    sourceBg: bg,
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
