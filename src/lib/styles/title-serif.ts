import { displayFamily } from './font-stacks';

const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\u3001-\u303f\u30fb\u30fc\uff01-\uffef]/gu;
const coverage = new WeakMap<FontFace, Set<number>>();
const notoHanCenter = (880 - 120) / (2 * 1000);

interface TitleSerif {
  family: string;
  supplement?: string;
  alignHan?: boolean;
}

export function titleCharacters(text: string) {
  return text.match(cjk)?.join('') ?? '';
}

function glyphs(face: FontFace) {
  const cached = coverage.get(face);
  if (cached) return cached;
  const points = new Set<number>();
  for (const [, first, last] of face.unicodeRange.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi)) {
    const end = parseInt(last ?? first, 16);
    for (let point = parseInt(first, 16); point <= end; point++) points.add(point);
  }
  coverage.set(face, points);
  return points;
}

export function titleSerif(family: string, text: string): TitleSerif {
  const code = family.match(/Replay Display (SC|TC|JP|KR)/)?.[1];
  if (!code || typeof document === 'undefined' || !document.fonts) return { family };
  const missing = new Set(Array.from(titleCharacters(text), char => char.codePointAt(0)!));
  if (!missing.size) return { family };
  const count = missing.size;
  const display = 'Replay Display ' + code;
  const extended = 'Replay Extended Serif ' + code;
  for (const face of Array.from(document.fonts)) {
    if (face.status !== 'loaded') continue;
    const name = face.family.replace(/^["']|["']$/g, '');
    if (name !== display && name !== extended) continue;
    const points = glyphs(face);
    for (const point of missing) {
      if (points.has(point)) missing.delete(point);
    }
    if (!missing.size) return { family: displayFamily(code) };
  }
  return {
    family: family.split(',').filter(name => !/Replay (Display|Catalog Serif|Extended Serif) /.test(name)).join(','),
    supplement: missing.size < count ? displayFamily(code) : undefined,
    alignHan: /\p{Script=Han}/u.test(text) && !/[\p{Script=Latin}\p{Nd}]/u.test(text),
  };
}

export function titleOffset(ctx: CanvasRenderingContext2D, face: TitleSerif) {
  if (!face.alignHan) return 0;
  const { font, textBaseline } = ctx;
  try {
    ctx.font = '100px ' + face.family;
    ctx.textBaseline = 'alphabetic';
    const { actualBoundingBoxAscent, actualBoundingBoxDescent } = ctx.measureText('中文');
    const offset = (actualBoundingBoxAscent - actualBoundingBoxDescent) / 200 - notoHanCenter;
    return Math.abs(offset) < 0.15 ? offset : 0;
  } finally {
    ctx.font = font;
    ctx.textBaseline = textBaseline;
  }
}
