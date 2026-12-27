import { posterTheme } from './edition';
import type { PageText, PosterPage } from './page';

interface StackedText extends Pick<PageText, 'catalogContext' | 'family' | 'weight' | 'color' | 'minSize'> {
  value: string;
  size: number;
  wrappedSize?: number;
  gap?: number;
}

const LEFT = 72;
const WIDTH = 936;
const LINE_HEIGHT = 1.2;
const SINGLE_LINE_STRETCH = 1.22;
const CONDENSED_SERIF = 0.72;
const FULL_WIDTH = /[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\u{20000}-\u{323af}]/u;
const NARROW = /[iljtfI.,'’!:|()]/;
const CAPITAL = /\p{Lu}/u;

function advance(character: string, condensed: boolean) {
  if (FULL_WIDTH.test(character)) return 1;
  const width = character === ' ' ? 0.26 : NARROW.test(character) ? 0.3 : CAPITAL.test(character) ? 0.68 : 0.54;
  return condensed ? width * CONDENSED_SERIF : width;
}

function needsTwoLines(value: string, size: number, condensed: boolean) {
  if (value.includes('\n')) return true;
  const ems = Array.from(value).reduce((sum, character) => sum + advance(character, condensed), 0);
  return ems * size > WIDTH * SINGLE_LINE_STRETCH;
}

export function stackText(page: PosterPage, top: number, texts: StackedText[]) {
  const serif = !posterTheme(page.report).heavy;
  let y = top;
  for (const { value, size, wrappedSize, gap = 0, ...style } of texts) {
    if (!value) continue;
    const wrapped = wrappedSize !== undefined && needsTwoLines(value, wrappedSize, serif && style.family === 'display');
    const lines = wrapped ? 2 : 1;
    const fitted = wrapped ? wrappedSize : size;
    const height = Math.ceil(fitted * LINE_HEIGHT) * lines;
    y += gap;
    page.text(value, LEFT, y, WIDTH, fitted, { ...style, align: 'center', lines, height });
    y += height;
  }
  return y;
}
