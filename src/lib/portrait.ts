import { hasMonthlyLeaders } from './monthly-leaders';
import { chartedSongs } from './report-tracks';
import { canonical, hasSongTitle, nameKey, original, validDuration } from './catalog-name';
import { formatCountryName, getLocale, isZhLocale, t, type Locale } from './i18n';
import { albumMinimum, artistMinimum, datedMinimum, titleTrackMinimum } from './eligibility';
import { genreNotes } from './i18n/genre-notes';
import { genreLabels, listenerNotes } from './i18n/listener-notes';
import { genreReading, rankedPair, shortLabel } from './genre-reading';
import { listenerTitle } from './i18n/listener-titles';
import { classifyGenre, definingStyle, isListeningGenre, listeningPreference, olderReleaseAge, primaryGenre, type GenreGroup } from './listening-preference';
import { listeningAge } from './listening-age';
import { listeningChapters } from './i18n/listening-copy';
import { genreBands, genreSeasons, hasClock, hasGenreSeasons, hasYearShape } from './listening-insights';
import { buildPortraitCopyEn } from './copy/en';
import { hexToRgb, rgbToHsl } from './color';
import { chineseComposerName, resolveEffectiveYear } from './composition-era';
import { buildPortraitCopy, sanitizeDisplayText } from './copy/zh';
import type {
  ExtendedAppleData, GenreSeasons, ListeningInsights, Portrait, PortraitAxisValue, PortraitComposerAlbum, PortraitCraft, PortraitEffectiveYear,
  PortraitFocusPole, PortraitFormatPole, PortraitPulse, RankedAlbum, RankedArtist, RankedSong, ReplayDataset, SlideId,
  SongLibrary, TierBEnrichment,
} from './types';

const byRank = (a: { rank: number }, b: { rank: number }) => a.rank - b.rank;
const rankOf = (song: RankedSong) => song.rank;
function albumKey(name: string, artist: string) {
  const title = nameKey(name);
  const performer = nameKey(artist);
  return title && performer ? JSON.stringify([title, performer]) : '';
}

const englishGenres: Record<string, string> = {
  另类音乐: 'Alternative', 摇滚: 'Rock', 后摇滚: 'Post-Rock', 流行音乐: 'Pop', 流行: 'Pop',
  国语流行: 'Mandopop', 國語流行: 'Mandopop', 华语流行: 'Mandopop', 華語流行: 'Mandopop',
  粤语流行: 'Cantopop', 粵語流行: 'Cantopop', 流行音樂: 'Pop', 古典音樂: 'Classical',
  日本流行乐: 'J-Pop', 韩国流行乐: 'K-Pop', 爵士乐: 'Jazz', 爵士: 'Jazz',
  '嘻哈/说唱': 'Hip-Hop/Rap', 电子音乐: 'Electronic', 氛围音乐: 'Ambient', 古典音乐: 'Classical',
  古典: 'Classical', 原声音乐: 'Soundtrack', 配乐: 'Score', 新世纪: 'New Age', 'R&B/灵魂乐': 'R&B/Soul',
  独立流行: 'Indie Pop', 舞曲: 'Dance', 创作歌手: 'Singer-Songwriter', 拉丁音乐: 'Latin',
  世界音乐: 'World', 民谣: 'Folk', 歌剧: 'Opera', 音乐: 'Music', 其他: 'Other', 其它: 'Other',
};

export function localizeGenres<T extends { genreNames: string[] }>(item: T, locale: Locale): T {
  if (isZhLocale(locale) || locale === 'ja') return item;
  const genreNames = item.genreNames.map(name => {
    if (!/\p{Script=Han}/u.test(name)) return name;
    const exact = englishGenres[name.trim()];
    if (exact) return exact;
    const { family, style } = classifyGenre(canonical(name));
    if (style) return style;
    if (!family) return 'Other';
    if (family === 'hipHop') return 'Hip-Hop/Rap';
    if (family === 'rnb') return 'R&B';
    return family[0].toUpperCase() + family.slice(1);
  });
  return { ...item, genreNames };
}

export function rankedTracks(dataset: ReplayDataset) {
  const ranks = new Set<number>();
  const ids = new Set<string>();
  const imported = dataset.source === 'local' || dataset.songs.some(song => song.appleRank !== undefined);
  return [...dataset.songs].sort(byRank).filter(song => {
    const { rank, id } = song;
    if (!hasSongTitle(song) || ranks.has(rank) || ids.has(id)) return false;
    ranks.add(rank);
    ids.add(id);
    return true;
  }).map(song => ({ ...song, source: dataset.source, ...(!imported && { appleRank: song.rank }) }));
}

function paletteStats(songs: RankedSong[]) {
  const total = songs.length;
  const first: Partial<Record<Portrait['light']['paletteMood'], number>> = {};
  const tally = { darkCount: 0, lightCount: 0, warmCount: 0, coolCount: 0, mutedCount: 0 };
  for (const { rank, artwork } of songs) {
    const { h, s, l } = rgbToHsl(hexToRgb(artwork.bgColor));
    const brightness = l < 0.42 ? 'dark' : l >= 0.58 ? 'light' : 'balanced';
    const tone = s < 0.22 ? 'muted' : h <= 60 || h >= 315 ? 'warm' : h >= 165 && h <= 275 ? 'cool' : null;
    first[brightness] ??= rank;
    if (brightness !== 'balanced') tally[`${brightness}Count`]++;
    if (tone) {
      first[tone] ??= rank;
      tally[`${tone}Count`]++;
    }
  }
  const share = (count: number) => total ? count / total : 0;
  const { darkCount, lightCount, warmCount, coolCount, mutedCount } = tally;
  const paletteMood: Portrait['light']['paletteMood'] = !total ? 'balanced'
    : share(mutedCount) >= 0.5 ? 'muted'
    : share(darkCount) >= 0.55 ? 'dark'
    : share(lightCount) >= 0.55 ? 'light'
    : share(warmCount) >= 0.45 && warmCount > coolCount ? 'warm'
    : share(coolCount) >= 0.45 && coolCount > warmCount ? 'cool'
    : 'balanced';
  return { ...tally, paletteMood, focusRank: first[paletteMood] ?? songs[0]?.rank ?? null };
}

function lightProfile(tracks: RankedSong[]): Portrait['light'] {
  const sourced = tracks.filter(song => song.artwork.hasSourceBg !== false && !song.artwork.isPlaceholder);
  const colors = sourced.map(({ rank, artwork }) => {
    const { r, g, b } = hexToRgb(artwork.bgColor);
    return { rank, brightness: Math.max(r, g, b) + Math.min(r, g, b) };
  });
  let cut: Portrait['light']['cut'] = null;
  let delta: number | null = null;
  for (let i = 1; i < colors.length; i++) {
    const previous = colors[i - 1];
    const current = colors[i];
    if (current.rank !== previous.rank + 1) continue;
    const jump = current.brightness - previous.brightness;
    if (delta === null || Math.abs(jump) > Math.abs(delta)) {
      cut = [previous.rank, current.rank];
      delta = jump;
    }
  }
  const values = colors.map(color => color.brightness);
  function uniqueRank(value: number) {
    const matches = colors.filter(color => color.brightness === value);
    return matches.length === 1 ? matches[0].rank : null;
  }
  return {
    validRanks: colors.map(color => color.rank), cut, signedDelta: delta === null ? null : delta / 510,
    uniqueDarkest: uniqueRank(Math.min(...values)), uniqueLightest: uniqueRank(Math.max(...values)),
    ...paletteStats(sourced),
  };
}

function leadProfile(tracks: RankedSong[], artist?: RankedArtist, album?: RankedAlbum): Portrait['lead'] {
  const [a, ...rest] = tracks;
  if (a?.rank !== 1) return { shortest: false, tripleFirst: false, nextArtistRank: null };
  const song = original(a);
  const performer = nameKey(song.artistName);
  const record = album && albumKey(original(album).name, original(album).artistName);
  return {
    shortest: tracks.length >= 10 && tracks.every((song, index) => song.rank === index + 1 && validDuration(song))
      && rest.every(song => song.durationInMillis > a.durationInMillis),
    tripleFirst: !!record && !!performer && album?.rank === 1 && artist?.rank === 1
      && performer === nameKey(original(artist).name) && record === albumKey(song.albumName, song.artistName),
    nextArtistRank: performer ? chartedSongs(rest).find(track => track.rank <= 10 && nameKey(original(track).artistName) === performer)?.rank ?? null : null,
  };
}

function mixProfile(tracks: RankedSong[], dataset: ReplayDataset): Portrait['mix'] {
  const chart = chartedSongs(tracks);
  const songs = chart.filter(song => song.rank <= 10);
  const ranks = songs.map(rankOf);
  const last = Math.max(chart.at(-1)?.rank ?? 0, dataset.unavailableSongs?.at(-1)?.rank ?? 0);
  const missingRanks = dataset.source !== 'demo'
    ? Array.from({ length: Math.min(last, 10) }, (_, index) => index + 1).filter(rank => !ranks.includes(rank)) : [];
  if (missingRanks.length || !songs.length || !songs.every(validDuration)) {
    return {
      ranks, ...(missingRanks.length > 0 && { missingRanks }), endMs: null, totalSeconds: null,
      shortest: null, longest: null, shortestFitsInLongest: 0, hourCrossIndex: null, hourCrossRank: null,
    };
  }
  let total = 0;
  const endMs = songs.map(song => total += song.durationInMillis);
  const cross = endMs.findIndex(ms => ms > 3600000);
  const shortest = songs.reduce((a, b) => b.durationInMillis < a.durationInMillis ? b : a);
  const longest = songs.reduce((a, b) => b.durationInMillis > a.durationInMillis ? b : a);
  return {
    ranks, endMs, totalSeconds: Math.round(total / 1000), shortest: shortest.rank, longest: longest.rank,
    shortestFitsInLongest: Math.floor(longest.durationInMillis / Math.max(1, shortest.durationInMillis)),
    hourCrossIndex: cross < 0 ? null : cross + 1, hourCrossRank: ranks[cross] ?? null,
  };
}

function albumOverlap(front: RankedSong[], albums: RankedAlbum[]): Portrait['overlap'] {
  const records = new Map<string, Portrait['overlap']['byAlbum'][number]>();
  for (const album of albums) {
    const key = albumKey(album.name, album.artistName);
    if (key && !records.has(key)) records.set(key, { albumRank: album.rank, songRanks: [] });
  }
  const eligible: number[] = [];
  const hits: number[] = [];
  const misses: number[] = [];
  for (const song of front) {
    const key = albumKey(song.albumName, song.artistName);
    if (!key || !records.size) continue;
    eligible.push(song.rank);
    const album = records.get(key);
    if (album) {
      album.songRanks.push(song.rank);
      hits.push(song.rank);
    } else misses.push(song.rank);
  }
  const byAlbum = [...records.values()].filter(album => album.songRanks.length)
    .sort((a, b) => b.songRanks.length - a.songRanks.length || a.albumRank - b.albumRank);
  return { eligible, hits, misses, byAlbum };
}

function timeline(tracks: RankedSong[], year: number, known?: Portrait['age']['effectiveYears']): Pick<Portrait, 'age' | 'sides' | 'split'> {
  const [a, ...rest] = tracks;
  const effectiveYears: Record<number, PortraitEffectiveYear> = {};
  for (const song of tracks) {
    const resolved = known ? known[song.rank] : resolveEffectiveYear(song, year);
    if (resolved) effectiveYears[song.rank] = resolved;
  }
  const effective = (song: RankedSong) => effectiveYears[song.rank]?.year ?? null;
  const hasEffective = (song: RankedSong) => effective(song) !== null;
  const hasRelease = (song: RankedSong) => song.releaseYear > 1900 && song.releaseYear <= year;
  const dated = tracks.filter(hasEffective);
  const compositionMatchedCount = dated.filter(song => effectiveYears[song.rank].source === 'composition').length;
  const age = listeningAge(dated.map(song => effective(song)!), tracks.length, year, compositionMatchedCount);
  const { birthYear } = age;
  const isrc = canonical(a?.isrc);
  const alternatives = rest.filter(song => !isrc || canonical(song.isrc) !== isrc);
  const candidates = alternatives.filter(hasEffective);
  if (birthYear !== null) {
    const distance = (song: RankedSong) => Math.abs(effective(song)! - birthYear);
    candidates.sort((left, right) => distance(left) - distance(right) || byRank(left, right));
  }
  const b = birthYear === null ? alternatives[0] : candidates[0] ?? alternatives[0];
  const bYear = b ? effective(b) : null;
  const aYear = a ? effective(a) : null;
  const bMinusBirth = bYear !== null && birthYear !== null ? bYear - birthYear : null;
  const released = tracks.filter(hasRelease);
  const current = released.filter(song => song.releaseYear === year).map(rankOf);
  const earlier = released.filter(song => song.releaseYear !== year).map(rankOf);
  const ratio = current.length / (released.length || 1);
  let boundary: Portrait['split']['boundary'] = null;
  for (let index = 0; index < tracks.length; index++) {
    const song = tracks[index];
    if ((!known && song.rank !== index + 1) || !hasRelease(song)) break;
    if ((song.releaseYear === year) !== (a.releaseYear === year)) {
      boundary = [tracks[index - 1].rank, song.rank];
      break;
    }
  }
  const pick = (better: (left: RankedSong, right: RankedSong) => boolean) =>
    dated.reduce<RankedSong | null>((best, song) => !best || better(song, best) ? song : best, null);
  const newest = pick((left, right) => effective(left)! > effective(right)!);
  const oldest = pick((left, right) => effective(left)! < effective(right)!);
  return {
    age: {
      ...age, dated: dated.map(rankOf), bMinusBirth,
      peers: candidates.filter(song => effective(song) === birthYear).map(rankOf),
      compositionMatchedCount, effectiveYears,
    },
    sides: {
      a: a?.rank ?? 1, b: b?.rank ?? null,
      match: !b ? 'solo' : bMinusBirth === null ? 'rank' : bMinusBirth === 0 ? 'same' : 'nearest',
      sideYearGap: bYear !== null && aYear !== null ? bYear - aYear : null,
    },
    split: {
      current, earlier, boundary,
      stance: !released.length ? null : ratio <= 0.15 ? 'archival' : ratio >= 0.35 ? 'fresh' : 'balanced',
      newestRank: newest?.rank ?? null, oldestRank: oldest?.rank ?? null,
      yearSpan: newest && oldest ? effective(newest)! - effective(oldest)! : null,
    },
  };
}

type Group = { name: string; ranks: number[] };

function addRank(groups: Map<string, Group>, key: string, name: string, rank: number) {
  const group = groups.get(key);
  if (group) group.ranks.push(rank);
  else groups.set(key, { name, ranks: [rank] });
}

function byCount(a: Group, b: Group) {
  return b.ranks.length - a.ranks.length || a.ranks[0] - b.ranks[0];
}

type CreditEntry = Group & { artists: Map<string, Group>; albums: Map<string, PortraitComposerAlbum> };

function composerCredits(tracks: RankedSong[]): Portrait['credits'] {
  const entries = new Map<string, CreditEntry>();
  for (const song of tracks) {
    const seen = new Set<string>();
    const source = original(song);
    const tokens = (source.composerName || song.composerName)?.split(/[、;；]/) ?? [];
    const labels = song.composerName?.split(/[、;；]/) ?? [];
    for (const [index, token] of tokens.entries()) {
      const rawName = token.replace(/^[,，\s]+|[,，\s]+$/g, '');
      const key = nameKey(rawName);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const label = labels.length === tokens.length ? labels[index].replace(/^[,，\s]+|[,，\s]+$/g, '') : '';
      const name = nameKey(label) ? label : rawName;
      const entry: CreditEntry = entries.get(key) ?? { name, ranks: [], artists: new Map(), albums: new Map() };
      if (entry.name === rawName && name !== rawName) entry.name = name;
      entry.ranks.push(song.rank);
      const artist = nameKey(source.artistName);
      if (artist) addRank(entry.artists, artist, song.artistName, song.rank);
      const record = albumKey(source.albumName, source.artistName);
      if (record && entry.albums.size < 5 && !entry.albums.has(record)) {
        entry.albums.set(record, {
          albumName: song.albumName, artistName: song.artistName,
          artworkUrl: song.artwork.url, bgColor: song.artwork.bgColor,
        });
      }
      entries.set(key, entry);
    }
  }
  return [...entries].map(([key, { name, ranks, artists, albums }]) => ({
    key, name, ranks, artists: [...artists.values()].sort(byCount), albums: [...albums.values()],
  })).sort((a, b) => b.ranks.length - a.ranks.length || b.artists.length - a.artists.length
    || a.ranks[0] - b.ranks[0] || a.key.localeCompare(b.key, 'en'));
}

function genreProfile(
  tracks: RankedSong[], { sides, split, age }: Pick<Portrait, 'sides' | 'split' | 'age'>, year: number, locale: Locale,
): Pick<Portrait, 'territories' | 'isClassical' | 'repertoire'> & { families: Map<string, GenreGroup> } {
  const families = new Map<string, GenreGroup>();
  const genres = new Map<string, Group>();
  const unknown: number[] = [];
  let classicalAndScores = 0;
  for (const song of tracks) {
    const name = primaryGenre(song.genreNames);
    if (!name) {
      unknown.push(song.rank);
      continue;
    }
    const key = canonical(name);
    const primary = classifyGenre(key);
    const family = primary.family ?? key;
    const style = primary.style ?? (primary.family && song.genreNames.length > 1
      ? song.genreNames.map(value => classifyGenre(canonical(value))).find(tag => tag.family === family && tag.style)?.style
      : undefined);
    let group = families.get(family);
    if (!group) {
      group = { ranks: [], styles: new Map() };
      families.set(family, group);
    }
    group.ranks.push(song.rank);
    if (style) {
      const ranks = group.styles.get(style);
      if (ranks) ranks.push(song.rank);
      else group.styles.set(style, [song.rank]);
    }
    if (family === 'classical' || family === 'soundtrack' || /opera|歌剧|歌劇/u.test(key)) classicalAndScores++;
    const label = localizeGenres({ genreNames: [name] }, locale).genreNames[0];
    if (label === 'Other' && !song.localizedGenre) unknown.push(song.rank);
    else {
      const groupKey = label === 'Other' ? key : canonical(label);
      addRank(genres, groupKey, label, song.rank);
      if (song.localizedGenre) genres.get(groupKey)!.name = song.localizedGenre;
    }
  }
  const classical = families.get('classical')?.ranks.length ?? 0;
  const pop = families.get('pop')?.ranks.length ?? 0;
  const total = tracks.length;
  const dated = split.current.length + split.earlier.length;
  const recent = tracks.filter(song => song.releaseYear >= year - 2 && song.releaseYear <= year).length;
  const recentPop = dated >= datedMinimum(total) && recent >= dated * 0.75 && pop >= total * 0.4;
  const programme = age.basis === 'composition' || (total >= 5 && classical >= total / 2);
  const groups = [...genres.values()].sort(byCount);
  const genreAt = (rank: number | null) => groups.find(group => rank !== null && group.ranks.includes(rank))?.name ?? null;
  return {
    families,
    isClassical: total > 0 && classicalAndScores / total >= 0.4,
    repertoire: programme ? 'classical' : recentPop ? 'recent-pop' : null,
    territories: {
      groups, unknown, aGenre: genreAt(sides.a), bGenre: genreAt(sides.b),
    },
  };
}

function pulseProfile(tracks: RankedSong[], artists: RankedArtist[], extended?: ExtendedAppleData): PortraitPulse {
  const signals: PortraitPulse['signals'] = {
    ratingsAvailable: extended?.ratingsAvailable ?? false,
    libraryAvailable: extended?.libraryAvailable ?? false,
    lovedRanks: [],
    dislikedRanks: [],
    inLibraryRanks: [],
    highestUnlovedRank: null,
    highestOutsideLibraryRank: null,
  };
  if (!extended) return { available: false, monthly: [], previousYear: null, signals, recentRotation: [] };

  const monthly = extended.monthly
    .map(entry => entry.topSong && !hasSongTitle(entry.topSong) ? { ...entry, topSong: undefined } : entry)
    .filter(({ month, topSong, topArtist, topAlbum }) => Number.isInteger(month) && month >= 1 && month <= 12 && (topSong || topArtist || topAlbum))
    .sort((a, b) => a.month - b.month);
  const recentRotation = extended.recentRotation.slice(0, 6);
  const prev = extended.previousYear;
  let previousYear: PortraitPulse['previousYear'] = null;
  if (prev) {
    const ids = new Set(prev.topSongIds);
    const keys = new Set(prev.topSongKeys.map(canonical));
    const names = new Set(prev.topArtistNames.map(canonical));
    const returning = new Set(tracks.filter(song => {
      const { name, artistName } = original(song);
      return ids.has(song.id) || keys.has(`${canonical(name)}::${canonical(artistName)}`);
    }).map(rankOf));
    const isReturning = (artist: RankedArtist) => names.has(canonical(original(artist).name));
    previousYear = {
      year: prev.year,
      returningSongRanks: [...returning],
      returningArtists: artists.filter(artist => artist.rank <= 10 && isReturning(artist)).map(artist => artist.name),
      highestNewArtist: artists.find(artist => !isReturning(artist))?.name ?? null,
      highestNewSongRank: tracks.find(song => !returning.has(song.rank))?.rank ?? null,
    };
  }

  for (const { id, rank } of tracks) {
    const { rating, inLibrary } = extended.songSignals[id] ?? {};
    if (rating === 1) signals.lovedRanks.push(rank);
    else if (signals.ratingsAvailable) signals.highestUnlovedRank ??= rank;
    if (rating === -1) signals.dislikedRanks.push(rank);
    if (inLibrary === true) signals.inLibraryRanks.push(rank);
    else if (signals.libraryAvailable) signals.highestOutsideLibraryRank ??= rank;
  }
  const available = monthly.length >= 2 || previousYear !== null
    || signals.ratingsAvailable || signals.libraryAvailable || recentRotation.length > 0;
  return { available, monthly, previousYear, signals, recentRotation };
}

const originNames: Record<string, string> = {
  US: '美国', GB: '英国', DE: '德国', JP: '日本', CN: '中国', TW: '中国台湾', HK: '中国香港',
  FR: '法国', KR: '韩国', SE: '瑞典', NL: '荷兰', CA: '加拿大', AU: '澳大利亚', IT: '意大利',
  AT: '奥地利', NO: '挪威', IS: '冰岛', CH: '瑞士', ES: '西班牙', BR: '巴西', NZ: '新西兰', IE: '爱尔兰',
};

function recordLabels(tracks: RankedSong[], albums: RankedAlbum[]): PortraitCraft['labels'] {
  const labels = new Map<string, { count: number; artworks: Set<string> }>();
  const byId = new Map<string, string>();
  const byTitle = new Map<string, string>();
  function add(name: string, url: string) {
    const label = labels.get(name) ?? { count: 0, artworks: new Set<string>() };
    label.count++;
    if (url) label.artworks.add(url);
    labels.set(name, label);
  }
  for (const album of albums) {
    const label = album.recordLabel?.trim();
    if (!label) continue;
    add(label, album.artwork.url);
    byId.set(album.id, label);
    const key = albumKey(album.name, album.artistName);
    if (key && !byTitle.has(key)) byTitle.set(key, label);
  }
  for (const song of tracks) {
    const label = byId.get(song.albumId ?? '') ?? byTitle.get(albumKey(song.albumName, song.artistName));
    if (label) add(label, song.artwork.url);
  }
  return [...labels].sort((a, b) => b[1].count - a[1].count).slice(0, 5)
    .map(([name, { count, artworks }]) => ({ name, count, artworks: [...artworks] }));
}

function craftProfile(tracks: RankedSong[], albums: RankedAlbum[], locale: Locale, extended?: ExtendedAppleData): PortraitCraft {
  const counts = new Map<string, number>();
  let totalWithIsrc = 0;
  const audioQuality = {
    losslessCount: 0, hiResCount: 0, atmosCount: 0, digitalMasterCount: 0, explicitCount: 0, trackedCount: 0,
  };
  const works = new Map<string, PortraitCraft['classicalWorks'][number]>();
  for (const song of tracks) {
    const code = song.isrc?.match(/^[A-Z]{2}/)?.[0];
    if (code) {
      counts.set(code, (counts.get(code) ?? 0) + 1);
      totalWithIsrc++;
    }
    const traits = song.audioTraits;
    if (Array.isArray(traits)) {
      audioQuality.trackedCount++;
      const hiRes = traits.includes('hi-res-lossless');
      if (hiRes || traits.includes('lossless')) audioQuality.losslessCount++;
      if (hiRes) audioQuality.hiResCount++;
      if (traits.includes('dolby-atmos') || traits.includes('atmos') || traits.includes('spatial')) audioQuality.atmosCount++;
    }
    if (song.isAppleDigitalMaster) audioQuality.digitalMasterCount++;
    if (song.contentRating === 'explicit') audioQuality.explicitCount++;
    const workName = song.workName?.trim();
    if (!workName) continue;
    const key = canonical(workName);
    const work: PortraitCraft['classicalWorks'][number] = works.get(key) ?? { workName, ranks: [] };
    work.ranks.push(song.rank);
    work.composerName ??= song.composerName;
    if (song.movementCount && song.movementCount > (work.totalMovements ?? 0)) {
      work.totalMovements = song.movementCount;
    }
    works.set(key, work);
  }
  return {
    labels: recordLabels(tracks.map(original), albums.map(original)),
    origins: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6)
      .map(([code, count]) => ({
        code, name: locale === 'zh' ? originNames[code] ?? code : formatCountryName(code, locale),
        count, share: count / totalWithIsrc,
      })),
    audioQuality,
    classicalWorks: [...works.values()].sort((a, b) => b.ranks.length - a.ranks.length).slice(0, 4),
    multiYear: [...(extended?.multiYear ?? [])].sort((a, b) => a.year - b.year),
    recentlyAdded: extended?.recentlyAdded?.slice(0, 6) ?? [],
  };
}

function axis(hits: number, base: number, complete: boolean, small: boolean): PortraitAxisValue {
  return {
    hits, base, ratio: base ? hits / base : 0,
    reason: !base ? 'missing' : !complete ? 'partial' : small ? 'small' : null,
  };
}

const formatPole = (ratio: number): PortraitFormatPole => (ratio >= 0.45 ? 'album' : 'single');
const focusPole = (ratio: number): PortraitFocusPole => (ratio >= 0.35 ? 'loyal' : 'open');

type ListenerProfile = Pick<Portrait, 'tracks' | 'overlap' | 'split' | 'repertoire' | 'credits' | 'territories'>;

function listenerReading(
  choice: ReturnType<typeof listeningPreference>, { tracks, overlap, split, credits, territories }: ListenerProfile,
  lead: Group | undefined, year: number, locale: Locale, summary: string,
): Pick<Portrait['verdict'], 'aside' | 'example' | 'recordRanks'> & { fact?: string } {
  const notes = listenerNotes[locale];
  if (choice.key === 'older') return { aside: notes.oldies(choice.count) };
  const preference = choice.key;

  const writer = credits[0];
  if (preference === 'classical' && writer?.artists.length >= 2 && writer.ranks.length >= 3) {
    const name = locale === 'zh' || locale === 'zh-TW' ? chineseComposerName(writer.name) : undefined;
    const composer = shortLabel(name ?? writer.name);
    if (composer) {
      const count = t('slide07.songs', { count: writer.ranks.length }, locale);
      const performers = t('slide07.performers', { count: writer.artists.length }, locale);
      return {
        aside: notes.composer(composer, writer.ranks.length), recordRanks: writer.ranks,
        fact: notes.facts?.composer(composer, writer.ranks.length, writer.artists.length),
        example: {
          label: composer, value: `${count}, ${performers}`,
          detail: writer.artists.slice(0, 3).map(artist => sanitizeDisplayText(artist.name)).join(', '),
        },
      };
    }
  }

  const [first] = tracks;
  if (preference === 'mixed' && territories.groups.length >= 6) {
    const [leadGenre] = territories.groups;
    return {
      aside: notes.shuffle(territories.groups.length),
      example: {
        label: leadGenre.name, value: t('slide07.songs', { count: leadGenre.ranks.length }, locale),
        detail: leadGenre.ranks.map(rank => `#${rank}`).join(', '),
      },
    };
  }

  const record = overlap.byAlbum[0];
  if (preference === 'albums' && record?.songRanks.length >= 3) {
    const album = shortLabel(tracks.find(song => song.rank === record.songRanks[0])?.albumName ?? '');
    if (album) return {
      aside: notes.album(album, record.songRanks.length, Math.min(50, tracks.length)),
      recordRanks: [record.songRanks[0]],
      example: {
        label: album, value: t('slide07.songs', { count: record.songRanks.length }, locale),
        detail: record.songRanks.map(rank => `#${rank}`).join(', '),
      },
    };
  }

  if ((preference === 'favorites' || preference === 'fresh') && lead && lead.ranks.length >= 3) {
    const artist = shortLabel(lead.name);
    const ranks = new Set(lead.ranks);
    const recent = tracks.find(song => ranks.has(song.rank) && song.releaseYear === year);
    const older = tracks.find(song => ranks.has(song.rank) && song.releaseYear > 1900 && song.releaseYear < year - 2);
    if (artist && recent && older && nameKey(recent.name) !== nameKey(older.name)) return {
      aside: notes.catalog(artist), recordRanks: [recent.rank, older.rank],
      example: rankedPair(recent, older),
    };
  }
  if (preference === 'fresh' && first.rank === 1 && first.releaseYear === year) {
    const title = shortLabel(first.name);
    if (title) return { aside: notes.newLeader(title, split.current.length) };
  }
  return { aside: summary };
}

function verdictFor(
  profile: ListenerProfile, families: Map<string, GenreGroup>,
  frontSize: number, albumCount: number, year: number, locale: Locale,
): Portrait['verdict'] {
  const { tracks, overlap, split, repertoire } = profile;
  const artists = new Map<string, Group>();
  let valid = 0;
  for (const song of tracks) {
    const key = nameKey(original(song).artistName);
    if (!key) continue;
    addRank(artists, key, song.artistName, song.rank);
    valid++;
  }
  const top = [...artists.values()].sort(byCount).slice(0, 5);
  const small = tracks.length < titleTrackMinimum;
  const eligible = overlap.eligible.length;
  const dated = split.current.length + split.earlier.length;
  const comparable = eligible >= albumMinimum(frontSize, albumCount);
  const format = axis(overlap.hits.length, eligible, comparable, small);
  const recency = axis(split.current.length, dated, dated >= datedMinimum(tracks.length), small);
  const focus = axis(top.reduce((sum, group) => sum + group.ranks.length, 0), valid, valid >= artistMinimum(tracks.length), small);
  const medium = formatPole(format.ratio);
  const spread = focusPole(focus.ratio);
  const archetypeKey: Portrait['verdict']['archetypeKey'] = format.reason || recency.reason || focus.reason || !split.stance
    ? null : `${medium}-${split.stance}-${spread}`;

  const taste = archetypeKey
    ? listeningPreference({ tracks, split, repertoire, families, medium, spread, eligible, year })
    : null;
  const preference = taste?.key ?? null;
  const notes = listenerNotes[locale];
  const genre = isListeningGenre(preference) ? preference : null;
  const dominant = genre ? families.get(genre) : undefined;
  const style = dominant && definingStyle(dominant, tracks.length);
  const subgenre = style?.name ?? null;

  function detail(choice: NonNullable<typeof taste>) {
    const total = tracks.length;
    switch (choice.key) {
      case 'fresh':
        return t(dated === total ? 'slide09.recent' : 'slide09.dated', { total: dated, count: recency.hits, year }, locale);
      case 'older':
        return t('slide09.earlier', { total, count: choice.count, year: year - olderReleaseAge + 1 }, locale);
      case 'mixed': {
        const { groups } = profile.territories;
        return groups.length >= 6 ? notes.mix(groups.length, groups[0].ranks.length) : notes.mix(families.size, choice.count);
      }
      case 'albums':
        return t('slide09.albums', { total: frontSize, count: format.hits, albums: albumCount }, locale);
      case 'favorites':
        return top.length < 5
          ? t('slide09.artists', { total: valid, count: top.length }, locale)
          : notes.favorites(focus.hits, valid);
      case 'artists':
        return t('slide09.artists', { total: valid, count: artists.size }, locale);
      default:
        return notes.genre(choice.count, total, genreLabels[locale][choice.key])
          + (style ? genreNotes[locale].style(style.ranks.length, style.name) : '');
    }
  }

  const evidence = taste ? detail(taste) : small
    ? t('coverage.trackGap', { count: tracks.length, n: titleTrackMinimum - tracks.length }, locale)
    : '';
  const summary = notes.summary?.(preference, subgenre, top.length, small);
  const selected = style?.ranks ?? dominant?.ranks;
  const personal = genre && genre !== 'classical' && selected
    ? genreReading(genre, tracks, selected, subgenre, year, locale)
    : null;
  const trait = personal?.trait ?? null;
  const basis = evidence || t('coverage.partial', undefined, locale);
  const reading: ReturnType<typeof listenerReading> = taste
    ? personal ?? listenerReading(taste, profile, top[0], year, locale, summary ?? evidence)
    : { aside: summary ?? basis };
  return {
    format, recency, focus, focusNames: top.map(group => group.name), archetypeKey, preference,
    subgenre, trait, title: listenerTitle({ preference, trait, subgenre }, locale) ?? t('poster.personalTitle', undefined, locale),
    aside: reading.aside, summary, example: reading.example, recordRanks: reading.recordRanks, evidence,
    fact: [reading.fact, basis].find(text => text && text !== reading.aside) ?? '',
  };
}

export function composerCoverage(credits: Portrait['credits']) {
  return new Set(credits.flatMap(entry => entry.ranks)).size;
}

interface ListeningSignals {
  insights?: ListeningInsights;
  seasons?: GenreSeasons | null;
  library?: SongLibrary;
  imported?: boolean;
}

export function visibleSlides(
  portrait: Portrait, hasAlbums: boolean, { insights, seasons, library = portrait, imported }: ListeningSignals = {},
): SlideId[] {
  const { tracks, age, split } = portrait;
  const { credits, territories } = library;
  const librarySlides: SlideId[] = [];
  if (imported ? credits.length : credits.length >= 3 && composerCoverage(credits) >= 0.3 * library.tracks.length) {
    librarySlides.push('composers');
  }
  if (territories.groups.length >= 2) librarySlides.push('genre-map');
  const showPulse = hasYearShape(insights) || hasMonthlyLeaders(portrait.pulse.monthly);
  const showClock = hasClock(insights);
  if (tracks.length === 1) {
    const slides: SlideId[] = ['top-song'];
    if (library.tracks.length > 1) slides.push(...librarySlides);
    if (showPulse) slides.push('year-pulse');
    if (showClock) slides.push('listening-clock');
    slides.push('share-poster');
    return slides;
  }
  const slides: SlideId[] = ['color-ribbon', 'top-song'];
  if (portrait.mix.ranks.length) slides.push('top-songs');
  if (hasAlbums) slides.push('artists-albums');
  if (age.birthYear !== null || portrait.sides.b !== null) slides.push('release-era');
  if (age.dated.length > 1 && (split.current.length > 0 || (split.yearSpan !== null && split.yearSpan > 0))) {
    slides.push('new-vs-old');
  }
  slides.push(...librarySlides);
  if (hasGenreSeasons(seasons)) slides.push('genre-seasons');
  if (showPulse) slides.push('year-pulse');
  if (showClock) slides.push('listening-clock');
  slides.push('identity', 'share-poster');
  return slides;
}

export const analysisSlides: readonly SlideId[] = ['release-era', 'new-vs-old', 'composers', 'genre-map'];

function songProfile(ranked: RankedSong[], year: number, locale: Locale, known?: Portrait['age']['effectiveYears']) {
  const tracks = locale === 'zh' || known ? ranked : ranked.map(song => localizeGenres(song, locale));
  const dates = timeline(tracks, year, known);
  const { families, ...genres } = genreProfile(ranked, dates, year, locale);
  return { families, profile: { tracks, ...dates, ...genres, credits: composerCredits(tracks) } };
}

export function analysisPortrait(
  base: Portrait, ranked: RankedSong[], year: number, locale: Locale, known?: Portrait['age']['effectiveYears'],
): Portrait {
  const { profile } = songProfile(ranked, year, locale, known);
  const combined = { ...base, ...profile };
  const slides = visibleSlides(combined, !!base.cues['artists-albums']).filter(slide => analysisSlides.includes(slide));
  const copy = locale === 'zh' || locale === 'zh-TW' ? buildPortraitCopy : buildPortraitCopyEn;
  return { ...combined, cues: copy(combined, year, slides).cues };
}

function withKnownCredits({ earlierCredits, ...song }: RankedSong): RankedSong {
  if (!earlierCredits) return song;
  const { composerName, genreNames } = earlierCredits;
  return {
    ...song,
    composerName: nameKey(song.composerName) ? song.composerName : composerName,
    genreNames: song.genreNames.some(nameKey) ? song.genreNames : genreNames,
  };
}

export function songLibrary(analysis: Portrait, ranked: RankedSong[], dataset: ReplayDataset, locale: Locale): SongLibrary {
  const { songs, earlierSongs = [], unavailableSongs, source, year } = dataset;
  if (!earlierSongs.length && !ranked.some(song => song.earlierCredits)) return analysis;
  const last = songs.reduce((end, song) => Math.max(end, song.rank), unavailableSongs?.at(-1)?.rank ?? 0);
  const earlier = earlierSongs.map((song, index) => ({ ...song, rank: last + index + 1, source }));
  const tracks = [...ranked, ...earlier].map(withKnownCredits);
  return {
    tracks: locale === 'zh' ? tracks : tracks.map(song => localizeGenres(song, locale)),
    credits: composerCredits(tracks),
    territories: genreProfile(tracks, analysis, year, locale).territories,
  };
}

export function buildPortrait(
  dataset: ReplayDataset,
  slides?: SlideId[],
  tierB?: TierBEnrichment,
  locale: Locale = getLocale(),
  seasons?: GenreSeasons,
): Portrait {
  const ranked = rankedTracks(dataset);
  const { families, profile } = songProfile(ranked, dataset.year, locale);
  const { tracks } = profile;
  const rankedAlbums = [...dataset.albums].sort(byRank);
  const albums = rankedAlbums.slice(0, 10);
  const artists = [...dataset.artists].sort(byRank);
  const front = chartedSongs(tracks).filter(song => song.rank <= 50);
  const overlap = albumOverlap(front.map(original), albums.map(original));
  const portrait: Portrait = {
    ...profile, overlap,
    light: lightProfile(tracks),
    lead: leadProfile(tracks, artists[0], albums[0]),
    mix: mixProfile(tracks, dataset),
    pulse: pulseProfile(tracks, artists, dataset.extended),
    craft: craftProfile(tracks, rankedAlbums, locale, dataset.extended),
    verdict: verdictFor({ ...profile, overlap }, families, front.length, albums.length, dataset.year, locale),
    facts: [], cues: {},
  };
  if (!tracks.length) return portrait;
  const copy = locale === 'zh' || locale === 'zh-TW' ? buildPortraitCopy : buildPortraitCopyEn;
  const bands = seasons ?? genreBands(genreSeasons(ranked));
  const ids = slides ?? visibleSlides(portrait, !!albums.length, { insights: dataset.insights, seasons: bands });
  const { cues, facts } = copy(portrait, dataset.year, ids, tierB, listeningChapters(locale, dataset.insights, bands));
  return { ...portrait, cues, facts };
}
