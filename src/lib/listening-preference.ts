import { canonical, nameKey } from './catalog-name';
import type { ListeningGenre, Portrait, PortraitFocusPole, PortraitFormatPole, Subgenre } from './types';

const genres: [ListeningGenre, RegExp][] = [
  ['classical', /classical|古典|クラシック|클래식|classique|clásica/u],
  ['soundtrack', /soundtrack|\bost\b|film score|原声|原聲|配乐|配樂|サウンドトラック|사운드트랙|bande originale|banda sonora/u],
  ['blues', /^(?:electric |chicago |delta )?blues$|^蓝调$|^藍調$|^布鲁斯$|^布魯斯$|^ブルース$|^블루스$/u],
  ['reggae', /\breggae\b|雷鬼|レゲエ|레게/u],
  ['latin', /\blatin(?:o|a)?\b|拉丁|ラテン|라틴/u],
  ['jazz', /jazz|爵士|ジャズ|재즈/u],
  ['metal', /\bmetal\b|金属|金屬|メタル|메탈|métal/u],
  ['hipHop', /\bhip[ -]?hop\b|\brap\b|说唱|說唱|嘻哈|饒舌|ヒップホップ|힙합/u],
  ['rnb', /\br\s*(?:&|and|n)\s*b\b|节奏布鲁斯|節奏藍調|알앤비/u],
  ['soul', /\bsoul\b|灵魂乐|靈魂樂|ソウル|소울/u],
  ['ambient', /\bambient\b|氛围|氛圍|アンビエント|앰비언트/u],
  ['electronic', /\belectronic(?:a)?\b|\bedm\b|\btechno\b|电子|電子|エレクトロニック|일렉트로닉|électro|electrónica/u],
  ['dance', /\bdance\b|舞曲|ダンス|댄스/u],
  ['rock', /\brock\b|摇滚|搖滾|ロック|^(?:인디 )?록(?: 음악)?$/u],
  ['folk', /\bfolk\b|民谣|民謠|フォーク|포크/u],
  ['country', /\bcountry\b|乡村|鄉村|カントリー|컨트리/u],
  ['pop', /(?:^|[^a-z])(?:[jkc][ -]?|mando|canto|synth|electro)?pop(?:$|[^a-z])|流行|ポップ|팝/u],
  ['alternative', /\balternative\b|另类|另類|オルタナティブ|얼터너티브/u],
];

const subgenres: [Subgenre, ListeningGenre, RegExp][] = [
  ['K-Pop', 'pop', /\bk[ -]?pop\b|韩国流行|韓國流行|韓語流行|韩语流行|케이팝/u],
  ['J-Pop', 'pop', /\bj[ -]?pop\b|日本流行|日语流行|日語流行/u],
  ['Mandopop', 'pop', /\bmandopop\b|华语流行|華語流行|國語流行|国语流行/u],
  ['Cantopop', 'pop', /\bcantopop\b|粵語流行|粤语流行|广东歌|廣東歌/u],
  ['Indie Pop', 'pop', /\bindie[ -]?pop\b|独立流行|獨立流行/u],
  ['Synth Pop', 'pop', /\bsynth[ -]?pop\b|合成器流行/u],
  ['Post-Rock', 'rock', /\bpost[ -]?rock\b|后摇|後搖|ポストロック/u],
  ['Indie Rock', 'rock', /\bindie[ -]?rock\b|独立摇滚|獨立搖滾|インディーロック/u],
  ['Britpop', 'rock', /\bbrit[ -]?pop\b|英伦摇滚|英倫搖滾/u],
  ['Punk', 'rock', /\bpunk\b|朋克|龐克|パンク/u],
  ['Grunge', 'rock', /\bgrunge\b|油渍摇滚|油漬搖滾/u],
  ['Shoegaze', 'rock', /\bshoegaz(?:e|ing)\b|盯鞋/u],
  ['Heavy Metal', 'metal', /\bheavy metal\b|重金属|重金屬/u],
  ['Trap', 'hipHop', /\btrap\b/u],
  ['Techno', 'electronic', /\btechno\b|テクノ|테크노/u],
  ['House', 'electronic', /\bhouse\b|浩室|ハウス|하우스/u],
  ['Trance', 'electronic', /\btrance\b|出神音乐|出神音樂/u],
  ['Disco', 'dance', /\bdisco\b|迪斯科|的士高|ディスコ/u],
  ['Bebop', 'jazz', /\bbe[ -]?bop\b|咆哮爵士/u],
  ['Bossa Nova', 'jazz', /\bbossa nova\b|巴萨诺瓦|巴薩諾瓦/u],
  ['Reggaeton', 'latin', /\breggaet[oó]n\b|雷鬼顿|雷鬼頓/u],
];

const genericGenre = /^(music|音乐|音樂|其他|其它|other|ミュージック|음악|musique|música|その他|기타|autre|otro)$/u;

export function primaryGenre(genreNames: readonly string[]) {
  return genreNames.find(value => nameKey(value) && !genericGenre.test(canonical(value)));
}

export interface GenreGroup {
  ranks: number[];
  styles: Map<Subgenre, number[]>;
}

export function classifyGenre(key: string) {
  const style = subgenres.find(([, , pattern]) => pattern.test(key));
  return { family: style?.[1] ?? genres.find(([, pattern]) => pattern.test(key))?.[0], style: style?.[0] };
}

export function isListeningGenre(key: string | null): key is ListeningGenre {
  return !!key && genres.some(([name]) => key === name);
}

export function definingStyle(group: GenreGroup, total: number) {
  for (const [style, ranks] of group.styles) {
    if (ranks.length >= group.ranks.length * 0.6 && ranks.length >= total * 0.3) return { name: style, ranks };
  }
  return null;
}

interface ListeningSignals {
  tracks: Portrait['tracks'];
  split: Portrait['split'];
  repertoire: Portrait['repertoire'];
  families: ReadonlyMap<string, GenreGroup>;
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
  const counts = [...families].map(([family, group]) => [family, group.ranks.length] as const).sort((a, b) => b[1] - a[1]);
  const known = counts.reduce((sum, [, n]) => sum + n, 0);
  const [first, second] = counts;
  const winner = first && first[1] !== second?.[1] && isListeningGenre(first[0]) ? first[0] : null;
  if (winner) {
    const count = first[1];
    const lead = count - (second?.[1] ?? 0);
    if (count * 2 >= total || (split.stance !== 'fresh' && known >= total * 0.8 && count >= total * 0.35 && lead >= total * 0.15)) {
      return { key: winner, count };
    }
  }
  if (split.stance === 'fresh') return { key: 'fresh' };
  if (repertoire === 'recent-pop' && winner === 'pop') return { key: 'pop', count: first[1] };

  const older = tracks.filter(track => track.releaseYear > 1900 && track.releaseYear <= year - olderReleaseAge).length;
  if (older * 2 >= total) return { key: 'older', count: older };

  if (known >= total * 0.8 && families.size >= 6 && first[1] <= known / 4) return { key: 'mixed', count: first[1] };
  if (medium === 'album' && eligible >= 10) return { key: 'albums' };
  return { key: spread === 'loyal' ? 'favorites' : 'artists' };
}
