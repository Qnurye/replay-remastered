import type { ListeningGenre, Portrait, PortraitFocusPole, PortraitFormatPole } from './types';

const genres: [ListeningGenre, RegExp][] = [
  ['classical', /classical|古典|クラシック|클래식|classique|clásica/u],
  ['soundtrack', /soundtrack|\bost\b|film score|原声|原聲|配乐|配樂|サウンドトラック|사운드트랙|bande originale|banda sonora/u],
  ['jazz', /jazz|爵士|ジャズ|재즈/u],
  ['metal', /\bmetal\b|金属|金屬|メタル|메탈|métal/u],
  ['hipHop', /\bhip[ -]?hop\b|\brap\b|说唱|說唱|嘻哈|饒舌|ヒップホップ|힙합/u],
  ['rnb', /\br\s*(?:&|and|n)\s*b\b|节奏布鲁斯|節奏藍調|알앤비/u],
  ['ambient', /\bambient\b|氛围|氛圍|アンビエント|앰비언트/u],
  ['electronic', /\belectronic(?:a)?\b|\bedm\b|\btechno\b|电子|電子|エレクトロニック|일렉트로닉|électro|electrónica/u],
  ['dance', /\bdance\b|舞曲|ダンス|댄스/u],
  ['rock', /\brock\b|摇滚|搖滾|ロック|^(?:인디 )?록(?: 음악)?$/u],
  ['folk', /\bfolk\b|民谣|民謠|フォーク|포크/u],
  ['country', /\bcountry\b|乡村|鄉村|カントリー|컨트리/u],
  ['pop', /(?:^|[^a-z])(?:[jkc][ -]?|mando|canto|synth|electro)?pop(?:$|[^a-z])|流行|ポップ|팝/u],
];

export function genreFamily(key: string) {
  return genres.find(([, pattern]) => pattern.test(key))?.[0];
}

interface ListeningSignals {
  tracks: Portrait['tracks'];
  split: Portrait['split'];
  repertoire: Portrait['repertoire'];
  families: ReadonlyMap<string, number>;
  medium: PortraitFormatPole;
  spread: PortraitFocusPole;
  eligible: number;
  year: number;
}

type Preference =
  | { key: ListeningGenre | 'older' | 'mixed'; count: number }
  | { key: 'albums' | 'favorites' | 'artists' | 'fresh' };

export const olderReleaseAge = 10;

export function listeningPreference({
  families, tracks, split, repertoire, medium, spread, eligible, year,
}: ListeningSignals): Preference {
  const total = tracks.length;
  const [first, second] = [...families.entries()].sort((a, b) => b[1] - a[1]);
  const winner = first && first[1] !== second?.[1] ? genres.find(([key]) => key === first[0])?.[0] : null;
  if (winner && first[1] * 2 >= total) return { key: winner, count: first[1] };
  if (split.stance === 'fresh') return { key: 'fresh' };
  if (repertoire === 'recent-pop' && winner === 'pop') return { key: 'pop', count: first[1] };

  const older = tracks.filter(track => track.releaseYear > 1900 && track.releaseYear <= year - olderReleaseAge).length;
  if (older * 2 >= total) return { key: 'older', count: older };

  const known = [...families.values()].reduce((sum, n) => sum + n, 0);
  if (known >= total * 0.8 && families.size >= 6 && first[1] <= known / 4) return { key: 'mixed', count: first[1] };
  if (medium === 'album' && eligible >= 10) return { key: 'albums' };
  return { key: spread === 'loyal' ? 'favorites' : 'artists' };
}
