import { buildSlidePalette, hexToRgb, rgbToHsl } from '../color';
import { datedMinimum } from '../eligibility';
import type { ReplayReport, ResolvedArtwork, SlidePalette } from '../types';

export type PosterEdition = 'vinyl' | 'gatefold' | 'modern' | 'programme';

export function footerInk({ bg, textPrimary }: SlidePalette) {
  const paper = hexToRgb(bg);
  const ink = hexToRgb(textPrimary);
  function tint(strength: number) {
    const channel = (key: keyof typeof ink) =>
      Math.round(paper[key] + (ink[key] - paper[key]) * strength).toString(16).padStart(2, '0');
    return '#' + channel('r') + channel('g') + channel('b');
  }
  return { protocol: tint(0.32), address: tint(0.56) };
}

export function posterEdition({ portrait }: ReplayReport): PosterEdition {
  const { repertoire, split, tracks, verdict } = portrait;
  if (repertoire === 'classical') return 'programme';
  const dated = split.current.length + split.earlier.length;
  if (repertoire === 'recent-pop' || (split.stance === 'fresh' && dated >= datedMinimum(tracks.length))) return 'modern';
  if (verdict.archetypeKey && split.stance === 'balanced') return 'gatefold';
  return 'vinyl';
}

export function posterPalette(edition: PosterEdition, artwork: ResolvedArtwork) {
  if (edition === 'vinyl' || edition === 'gatefold') return buildSlidePalette(artwork);
  const { h, s, l } = rgbToHsl(hexToRgb(artwork.bgColor));
  if (edition === 'programme') {
    const ink = l < 0.25 ? '#1c3144' : '#68221e';
    return buildSlidePalette({ ...artwork, bgColor: '#f6f0df', textColor1: ink, textColor2: '#554c3e' });
  }
  const bgColor = s < 0.08 ? '#d5ff36' : h < 35 || h >= 339 ? '#ff7458'
    : h < 90 ? '#ffda31' : h < 185 ? '#59ffb5' : h < 256 ? '#183ce9' : '#ff9dd9';
  const ink = bgColor === '#183ce9' ? '#fafff1' : '#101011';
  return buildSlidePalette({ ...artwork, bgColor, textColor1: ink, textColor2: ink });
}
