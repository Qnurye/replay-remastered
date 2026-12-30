import type { Locale } from './i18n';
import type { CatalogTitle, RankedSong } from './types';

export function isCatalogId(id?: string): id is string {
  return !!id && /^[1-9]\d{0,10}$/.test(id);
}

const catalogNames = new WeakMap<CatalogTitle, Partial<Record<Locale, string>>>();

export function rememberTitle(source: CatalogTitle, locale: Locale, name: string) {
  if (typeof name !== 'string' || !name.trim()) return;
  const titles = catalogNames.get(source) ?? {};
  titles[locale] = name;
  catalogNames.set(source, titles);
}

export function cachedTitle(source: CatalogTitle, locale: Locale) {
  return catalogNames.get(source)?.[locale];
}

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

export const hasSongTitle = (song: Pick<RankedSong, 'name'>) => Boolean(song.name?.trim());
export const validDuration = (song: RankedSong) => Number.isFinite(song.durationInMillis) && song.durationInMillis > 0;

export function nameKey(name?: string) {
  const key = canonical(name);
  return /^(?:unknown(?: composer| artist| album)?|n\/a|none|null|undefined|未知(?:作曲者|作曲家|艺人|艺术家|歌手|专辑)?|佚名|匿名|不详)$/u.test(key)
    || !/[\p{L}\p{N}]/u.test(key) ? '' : key;
}

const creditSeparator = /(, | & )/;

export function creditAliases(songs: RankedSong[]) {
  const evidence = new Map<string, Map<string, Set<string>>>();
  for (const song of songs) {
    if (!song.importedArtistName || song.catalogMatch) continue;
    const before = canonical(song.importedArtistName).split(creditSeparator);
    const after = canonical(song.artistName).split(creditSeparator);
    if (before.length !== after.length) continue;
    const index = before.findIndex((part, i) => part !== after[i]);
    if (index < 0 || index % 2 || before.some((part, i) => i !== index && part !== after[i])) continue;
    const from = before[index];
    const to = after[index];
    if (!nameKey(from) || !nameKey(to)) continue;
    const translations = evidence.get(from) ?? new Map<string, Set<string>>();
    const ids = translations.get(to) ?? new Set<string>();
    ids.add(song.id);
    translations.set(to, ids);
    evidence.set(from, translations);
  }
  const aliases = new Map<string, string>();
  for (const [from, translations] of evidence) {
    const verified = [...translations].filter(([, ids]) => ids.size >= 2);
    if (verified.length === 1) aliases.set(from, verified[0][0]);
  }
  return (artist: string) => artist.split(creditSeparator).map(part => aliases.get(part) ?? part).join('');
}
