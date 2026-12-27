import { hexToRgb } from '../color';
import { genreDesign, usesHeavyType } from '../genre-design';
import { datedMinimum } from '../eligibility';
import type { ReplayReport, SlidePalette } from '../types';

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
  switch (verdict.preference) {
    case 'electronic':
    case 'dance':
    case 'hipHop':
    case 'metal':
      return 'modern';
  }
  if (repertoire === 'recent-pop' || (split.stance === 'fresh' && dated >= datedMinimum(tracks.length))) return 'modern';
  if (verdict.archetypeKey && split.stance === 'balanced') return 'gatefold';
  return 'vinyl';
}

export function posterTheme(report: ReplayReport) {
  const edition = posterEdition(report);
  const { verdict } = report.portrait;
  const design = verdict.preference === 'classical' ? null : genreDesign(verdict);
  const heavy = design ? usesHeavyType(design) : edition === 'modern';
  return { edition, design, heavy };
}
