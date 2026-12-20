export function readingUnits(text: string): string {
  return text
    .replace(/(\d) (?=[年月日天次首岁歲张張位]|分[钟鐘])/gu, '$1\u00a0')
    .replace(/([AB]) (?=面)/gu, '$1\u00a0')
    .replace(/\bApple Music\b/g, 'Apple\u00a0Music');
}

let words: Intl.Segmenter | undefined;

export function paragraphTail(text: string) {
  const closing = text.match(/\p{Script=Han}{3,}[。！？]$/u)?.[0];
  if (!closing) return '';
  if (typeof Intl.Segmenter !== 'function') return Array.from(closing).slice(-4).join('');
  words ??= new Intl.Segmenter('zh', { granularity: 'word' });
  const segments = Array.from(words.segment(closing));
  let end = '';
  for (const { segment } of segments.reverse()) {
    end = segment + end;
    if (end.length >= 4) break;
  }
  return end.length <= 7 ? end : '';
}
