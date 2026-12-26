import type { Locale } from './messages';
import { japaneseForms, traditionalForms } from './catalog-forms';

const regionalForms = /[佢哋冇啲喺嘅嚟嗰嘢咗㖿㗎𠵱𠵼𠺝𠹌𠽌𠮶𪜶𠢕𠲿𢓜𣍐𤞚𤺪𥰔𥴊𩟗]/u;

export function catalogScript(text: string) {
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja';
  if (/\p{Script=Hangul}/u.test(text)) return 'ko';
  if (japaneseForms.test(text)) return 'ja';
  if (traditionalForms.test(text) || regionalForms.test(text) || /\p{Script=Bopomofo}/u.test(text)) return 'zh-Hant';
}

export function catalogLang(locale: Locale, title: string, artist = '') {
  if (locale === 'ja' || locale === 'ko') return;
  const text = title + artist;
  const script = catalogScript(text);
  if (script) return script === 'zh-Hant' ? script : undefined;
  if (locale === 'zh-TW' && /\p{Script=Han}/u.test(text)) return 'zh-Hant';
}
