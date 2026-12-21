import type { RankedSong } from './types';

const canonicalCache = new Map<string, string>();
const WS_RE = /\s+/g;

function isAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) >= 128) return false;
  }
  return true;
}

export function canonical(text = ''): string {
  if (!text) return '';
  const cached = canonicalCache.get(text);
  if (cached !== undefined) return cached;
  const normalized = isAscii(text) ? text : text.normalize('NFKC');
  const result = normalized.replace(WS_RE, ' ').trim().toLowerCase();
  if (canonicalCache.size >= 4096) canonicalCache.clear();
  canonicalCache.set(text, result);
  return result;
}
export const validDuration = (song: RankedSong) => Number.isFinite(song.durationInMillis) && song.durationInMillis > 0;

export function nameKey(name?: string) {
  const key = canonical(name);
  return /^(?:unknown(?: composer| artist| album)?|n\/a|none|null|undefined|未知(?:作曲者|作曲家|艺人|艺术家|歌手|专辑)?|佚名|匿名|不详)$/u.test(key)
    || !/[\p{L}\p{N}]/u.test(key) ? '' : key;
}
