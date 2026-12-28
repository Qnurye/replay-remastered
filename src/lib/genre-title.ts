import { canonical } from './catalog-name';
import { genreDesign, type GenreDesign } from './genre-design';
import { classifyGenre } from './listening-preference';

const LATIN_LIMIT = 12;
const WIDE_LIMIT = 9;
const wideScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const latinOnly = /^[\p{Script=Latin}\p{M}\p{N}\p{P}\p{S}\s]+$/u;
const letters = (text: string) => canonical(text).replace(/[^\p{L}\p{N}&]/gu, '');

export interface GenreTitle {
  design: GenreDesign;
  glyphs: string[];
  wide: boolean;
}

export function genreTitle(name: string): GenreTitle | null {
  const whole = classifyGenre(canonical(name));
  if (!whole.family) return null;
  const first = name.split(/[/／]/u)[0];
  const alias = classifyGenre(canonical(first));
  const word = (alias.family === whole.family && alias.style === whole.style ? first : name).trim();
  const design = genreDesign({ preference: whole.family, subgenre: whole.style ?? null });
  const wide = wideScript.test(word);
  if (!design || (!wide && !latinOnly.test(word))) return null;
  const mark = wide || design.treatment === 'ambient' ? word
    : letters(word) === letters(design.name) ? design.name
    : /\p{Ll}/u.test(design.name) ? word
    : word.toLocaleUpperCase('en');
  const glyphs = [...mark];
  if (glyphs.length > (wide ? WIDE_LIMIT : LATIN_LIMIT)) return null;
  return { design: { ...design, name: mark }, glyphs, wide };
}
