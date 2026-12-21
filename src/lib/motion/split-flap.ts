export interface FlapCell {
  index: number;
  char: string;
  flip: boolean;
  delay: number;
}

export type FlapRun =
  | { kind: 'space'; index: number; char: string }
  | { kind: 'word'; index: number; wrap: boolean; cells: FlapCell[] };

export interface FlapOptions {
  locale?: string;
  step?: number;
  cascade?: number;
}

export const FLAP_STEP_MS = 12;
export const FLAP_CASCADE_MS = 220;
export const FLAP_RUN_LIMIT = 32;

const GLUE = /[   ⁠﻿]/;
const SPACE = /^\s+$/u;
const WIDE = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}　-〿ー！-｠￠-￦]/u;
const OPENERS = new Set(Array.from('（《「『【〈〔｛［‘“«‹([{¿¡'));
const CLOSERS = new Set(
  Array.from('，。、；：！？）》」』】〉〕｝］’”»›…‥・ー々ゝゞヽヾぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ,.;:!?)]}%'),
);
const segmenters = new Map<string, Intl.Segmenter>();

function segmenter(locale: string | undefined) {
  const key = locale ?? '';
  let found = segmenters.get(key);
  if (!found) {
    found = new Intl.Segmenter(locale, { granularity: 'grapheme' });
    segmenters.set(key, found);
  }
  return found;
}

export function graphemes(text: string, locale?: string): string[] {
  if (!text) return [];
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return Array.from(text);
  return Array.from(segmenter(locale).segment(text), (part) => part.segment);
}

export function isBreakingSpace(char: string) {
  return SPACE.test(char) && !GLUE.test(char);
}

function isWide(char: string) {
  return WIDE.test(char);
}

function breaksBetween(left: string, right: string) {
  if (GLUE.test(left) || GLUE.test(right)) return false;
  return (isWide(left) || isWide(right)) && !OPENERS.has(left) && !CLOSERS.has(right);
}

export function flapStep(changed: number, step = FLAP_STEP_MS, cascade = FLAP_CASCADE_MS) {
  if (changed <= 1) return 0;
  return Math.min(step, cascade / (changed - 1));
}

export function splitFlap(previous: string, next: string, options: FlapOptions = {}): FlapCell[] {
  const before = graphemes(previous, options.locale);
  const cells = settledFlap(next, options.locale);
  let changes = 0;
  for (const cell of cells) {
    if (cell.char === before[cell.index] || isBreakingSpace(cell.char)) continue;
    cell.flip = true;
    cell.delay = changes++;
  }
  const step = flapStep(changes, options.step, options.cascade);
  for (const cell of cells) cell.delay = Math.round(cell.delay * step);
  return cells;
}

export function settledFlap(text: string, locale?: string): FlapCell[] {
  return graphemes(text, locale).map((char, index) => ({ index, char, flip: false, delay: 0 }));
}

export function flapRuns(cells: readonly FlapCell[], limit = FLAP_RUN_LIMIT): FlapRun[] {
  const runs: FlapRun[] = [];
  let word: Extract<FlapRun, { kind: 'word' }> | null = null;
  for (const cell of cells) {
    if (isBreakingSpace(cell.char)) {
      runs.push({ kind: 'space', index: cell.index, char: cell.char });
      word = null;
      continue;
    }
    const last = word?.cells.at(-1);
    if (word && last && word.cells.length < limit && !breaksBetween(last.char, cell.char)) {
      word.cells.push(cell);
      continue;
    }
    word = { kind: 'word', index: cell.index, wrap: runs.at(-1)?.kind === 'word', cells: [cell] };
    runs.push(word);
  }
  return runs;
}
