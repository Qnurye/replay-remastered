export interface FlapCell {
  index: number;
  char: string;
  flip: boolean;
  delay: number;
}

export interface FlapExit {
  index: number;
  char: string;
  delay: number;
}

export interface FlapPlan {
  cells: FlapCell[];
  exits: FlapExit[];
  changes: number;
  span: number;
}

export type FlapRun =
  | { kind: 'space'; index: number; char: string }
  | { kind: 'word'; index: number; wrap: boolean; cells: FlapCell[] };

export interface FlapOptions {
  locale?: string;
  step?: number;
  cascade?: number;
}

export const FLAP_STEP_MS = 16;
export const FLAP_CASCADE_MS = 380;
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
  return (isWide(left) || isWide(right)) && !OPENERS.has(left) && !CLOSERS.has(right);
}

function face(chars: readonly string[], index: number) {
  const char = chars[index] ?? '';
  return isBreakingSpace(char) ? '' : char;
}

export function flapStep(changed: number, step = FLAP_STEP_MS, cascade = FLAP_CASCADE_MS) {
  if (changed <= 1) return 0;
  return Math.min(step, cascade / (changed - 1));
}

export function splitFlap(previous: string, next: string, options: FlapOptions = {}): FlapPlan {
  const before = graphemes(previous, options.locale);
  const after = graphemes(next, options.locale);
  const slots = Math.max(before.length, after.length);
  const changed: number[] = [];
  for (let index = 0; index < slots; index += 1) {
    if (face(before, index) !== face(after, index)) changed.push(index);
  }
  const step = flapStep(changed.length, options.step, options.cascade);
  const delays = new Map(changed.map((slot, order) => [slot, Math.round(order * step)]));
  const cells = after.map((char, index) => {
    const delay = delays.get(index);
    const flip = delay !== undefined && face(after, index) !== '';
    return { index, char, flip, delay: flip ? delay : 0 };
  });
  const exits = changed
    .filter((index) => face(before, index) !== '')
    .map((index) => ({ index, char: before[index], delay: delays.get(index) ?? 0 }));
  const last = changed.at(-1);
  return { cells, exits, changes: changed.length, span: last === undefined ? 0 : (delays.get(last) ?? 0) };
}

export function settledFlap(text: string, locale?: string): FlapCell[] {
  return splitFlap(text, text, { locale }).cells;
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
