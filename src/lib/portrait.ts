import { hexToRgb, rgbToHsl } from './color';
import { resolveEffectiveYear } from './composition-era';
import { buildPortraitCopy } from './copy/zh';
import type {
  ExtendedAppleData, Portrait, PortraitAxisValue, PortraitComposerAlbum, PortraitEffectiveYear, PortraitPulse,
  RankedAlbum, RankedArtist, RankedSong, ReplayDataset, SlideId, TierBEnrichment,
} from './types';

const byRank = (a: { rank: number }, b: { rank: number }) => a.rank - b.rank;
const rankOf = (song: RankedSong) => song.rank;
const canonical = (text = '') => text.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
const validDuration = (song: RankedSong) => Number.isFinite(song.durationInMillis) && song.durationInMillis > 0;

function nameKey(name?: string) {
  const key = canonical(name);
  return /^(?:unknown(?: composer| artist| album)?|n\/a|none|null|undefined|未知(?:作曲者|作曲家|艺人|艺术家|歌手|专辑)?|佚名|匿名|不详)$/u.test(key)
    || !/[\p{L}\p{N}]/u.test(key) ? '' : key;
}

function albumKey(name: string, artist: string) {
  const title = nameKey(name);
  const performer = nameKey(artist);
  return title && performer ? JSON.stringify([title, performer]) : '';
}

function rankedTracks(dataset: ReplayDataset) {
  const ranks = new Set<number>();
  const ids = new Set<string>();
  return [...dataset.songs].sort(byRank).filter(({ rank, id }) => {
    if (ranks.has(rank) || ids.has(id)) return false;
    ranks.add(rank);
    ids.add(id);
    return true;
  }).map(song => ({ ...song, source: dataset.source }));
}

function paletteStats(hexes: string[]) {
  const total = hexes.length;
  const tally = { darkCount: 0, lightCount: 0, warmCount: 0, coolCount: 0, mutedCount: 0 };
  for (const hex of hexes) {
    const { h, s, l } = rgbToHsl(hexToRgb(hex));
    if (l < 0.42) tally.darkCount++;
    if (l >= 0.58) tally.lightCount++;
    if (s < 0.22) tally.mutedCount++;
    else if (h <= 60 || h >= 315) tally.warmCount++;
    else if (h >= 165 && h <= 275) tally.coolCount++;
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
  return { ...tally, paletteMood };
}

function lightProfile(tracks: RankedSong[]): Portrait['light'] {
  const sourced = tracks.filter(song => song.artwork.hasSourceBg !== false);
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
    ...paletteStats(sourced.map(song => song.artwork.bgColor)),
  };
}

function leadProfile(tracks: RankedSong[], artist: string, album?: RankedAlbum): Portrait['lead'] {
  const [a, ...rest] = tracks;
  const performer = nameKey(a?.artistName);
  const record = album && albumKey(album.name, album.artistName);
  return {
    shortest: tracks.length >= 10 && tracks.every(validDuration)
      && rest.every(song => song.durationInMillis > a.durationInMillis),
    tripleFirst: !!record && performer === nameKey(artist) && record === albumKey(a?.albumName, a?.artistName),
    nextArtistRank: performer ? rest.find(song => song.rank <= 10 && nameKey(song.artistName) === performer)?.rank ?? null : null,
  };
}

function mixProfile(tracks: RankedSong[]): Portrait['mix'] {
  const songs = tracks.slice(0, 10);
  const ranks = songs.map(rankOf);
  if (!songs.length || !songs.every(validDuration)) {
    return { ranks, endMs: null, totalSeconds: null, shortest: null, longest: null, shortestFitsInLongest: 0, hourCrossIndex: null, hourCrossRank: null };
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

function listeningAgeFor(recordingAge: number | null, basis: Portrait['age']['basis'], compositionMatchedCount: number) {
  if (recordingAge === null) return null;
  const raw = recordingAge + 18;
  const uncapped = basis === 'composition' || (raw > 95 && compositionMatchedCount > 0);
  return uncapped ? Math.max(16, raw) : Math.min(95, Math.max(16, raw));
}

function timeline(tracks: RankedSong[], year: number): Pick<Portrait, 'age' | 'sides' | 'split'> {
  const [a, ...rest] = tracks;
  const effectiveYears: Record<number, PortraitEffectiveYear> = {};
  for (const song of tracks) {
    const resolved = resolveEffectiveYear(song, year);
    if (resolved) effectiveYears[song.rank] = resolved;
  }
  const effective = (song: RankedSong) => effectiveYears[song.rank]?.year ?? null;
  const hasEffective = (song: RankedSong) => effective(song) !== null;
  const hasRelease = (song: RankedSong) => song.releaseYear > 1900 && song.releaseYear <= year;
  const dated = tracks.filter(hasEffective);
  const compositionMatchedCount = dated.filter(song => effectiveYears[song.rank].source === 'composition').length;
  const basis: Portrait['age']['basis'] = compositionMatchedCount >= Math.max(3, Math.ceil(dated.length * 0.25))
    ? 'composition' : 'release';
  const meanYear = dated.length >= 5 && dated.length >= 0.6 * tracks.length
    ? dated.reduce((sum, song) => sum + effective(song)!, 0) / dated.length : null;
  const birthYear = meanYear === null ? null : Math.floor(meanYear + 0.5);
  const recordingAge = birthYear === null ? null : year - birthYear;
  const listeningAge = listeningAgeFor(recordingAge, basis, compositionMatchedCount);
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
    if (song.rank !== index + 1 || !hasRelease(song)) break;
    if ((song.releaseYear === year) !== (a.releaseYear === year)) {
      boundary = [index, song.rank];
      break;
    }
  }
  const pick = (better: (left: RankedSong, right: RankedSong) => boolean) =>
    released.reduce<RankedSong | null>((best, song) => !best || better(song, best) ? song : best, null);
  const newest = pick((left, right) => left.releaseYear > right.releaseYear);
  const oldest = pick((left, right) => left.releaseYear < right.releaseYear);
  return {
    age: {
      dated: dated.map(rankOf), meanYear, birthYear, recordingAge, listeningAge, bMinusBirth,
      peers: candidates.filter(song => effective(song) === birthYear).map(rankOf),
      basis, compositionMatchedCount, effectiveYears,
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
      yearSpan: newest && oldest ? newest.releaseYear - oldest.releaseYear : null,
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
    for (const token of song.composerName?.split(/[、;；]/) ?? []) {
      const name = token.replace(/^[,，\s]+|[,，\s]+$/g, '');
      const key = nameKey(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const entry: CreditEntry = entries.get(key) ?? { name, ranks: [], artists: new Map(), albums: new Map() };
      entry.ranks.push(song.rank);
      const artist = nameKey(song.artistName);
      if (artist) addRank(entry.artists, artist, song.artistName, song.rank);
      const record = albumKey(song.albumName, song.artistName);
      if (record && entry.albums.size < 5 && !entry.albums.has(record)) {
        entry.albums.set(record, {
          albumName: song.albumName, artistName: song.artistName,
          artworkUrl: song.artwork.url, bgColor: song.artwork.bgColor,
        });
      }
      entries.set(key, entry);
    }
  }
  return [...entries.values()].map(({ name, ranks, artists, albums }) => ({
    name, ranks, artists: [...artists.values()].sort(byCount), albums: [...albums.values()],
  })).sort((a, b) => b.ranks.length - a.ranks.length || b.artists.length - a.artists.length
    || a.ranks[0] - b.ranks[0] || canonical(a.name).localeCompare(canonical(b.name), 'en'));
}

function genreProfile(tracks: RankedSong[], sides: Portrait['sides']): Pick<Portrait, 'territories' | 'isClassical'> {
  const genres = new Map<string, Group>();
  const unknown: number[] = [];
  let classical = 0;
  for (const song of tracks) {
    const name = song.genreNames.find(value => nameKey(value) && !/^(music|音乐|音樂|其他|其它|other)$/u.test(canonical(value)));
    if (!name) {
      unknown.push(song.rank);
      continue;
    }
    const key = canonical(name);
    if (/古典|classical|soundtrack|原声|配乐|opera|歌剧/u.test(key)) classical++;
    addRank(genres, key, name, song.rank);
  }
  const groups = [...genres.values()].sort(byCount);
  const genreAt = (rank: number | null) => groups.find(group => rank !== null && group.ranks.includes(rank))?.name ?? null;
  const island = groups.find(group => group.ranks.length === 1);
  return {
    isClassical: tracks.length > 0 && classical / tracks.length >= 0.4,
    territories: {
      groups, unknown, aGenre: genreAt(sides.a), bGenre: genreAt(sides.b),
      island: island ? { name: island.name, rank: island.ranks[0] } : null,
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
    .filter(({ month, topSong, topArtist }) => Number.isInteger(month) && month >= 1 && month <= 12 && (topSong || topArtist))
    .sort((a, b) => a.month - b.month);
  const recentRotation = extended.recentRotation.slice(0, 6);
  const prev = extended.previousYear;
  let previousYear: PortraitPulse['previousYear'] = null;
  if (prev) {
    const ids = new Set(prev.topSongIds);
    const keys = new Set(prev.topSongKeys.map(canonical));
    const names = new Set(prev.topArtistNames.map(canonical));
    const returning = new Set(tracks.filter(song =>
      ids.has(song.id) || keys.has(`${canonical(song.name)}::${canonical(song.artistName)}`),
    ).map(rankOf));
    const isReturning = (artist: RankedArtist) => names.has(canonical(artist.name));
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

function axis(hits: number, base: number, complete: boolean, small: boolean): PortraitAxisValue {
  return {
    hits, base, ratio: base ? hits / base : 0,
    reason: !base ? 'missing' : !complete ? 'partial' : small ? 'small' : null,
  };
}

function verdictFor(
  tracks: RankedSong[], overlap: Portrait['overlap'], split: Portrait['split'], frontSize: number, albumCount: number,
): Portrait['verdict'] {
  const artists = new Map<string, Group>();
  let valid = 0;
  for (const song of tracks) {
    const key = nameKey(song.artistName);
    if (!key) continue;
    addRank(artists, key, song.artistName, song.rank);
    valid++;
  }
  const top = [...artists.values()].sort(byCount).slice(0, 5);
  const small = tracks.length < 20;
  const eligible = overlap.eligible.length;
  const dated = split.current.length + split.earlier.length;
  const comparable = albumCount >= 10 || (eligible >= 10 && eligible >= 0.8 * frontSize);
  const format = axis(overlap.hits.length, eligible, comparable, small);
  const recency = axis(split.current.length, dated, dated >= 0.6 * tracks.length, small || dated < 5);
  const focus = axis(top.reduce((sum, group) => sum + group.ranks.length, 0), valid, valid >= 0.8 * tracks.length, small);
  const formatPole = format.ratio >= 0.45 ? 'album' : 'single';
  const focusPole = focus.ratio >= 0.35 ? 'loyal' : 'open';
  return {
    format, recency, focus, focusNames: top.map(group => group.name),
    archetypeKey: format.reason || recency.reason || focus.reason || !split.stance
      ? null : `${formatPole}-${split.stance}-${focusPole}`,
    title: '', aside: '',
  };
}

export function composerCoverage(credits: Portrait['credits']) {
  return new Set(credits.flatMap(entry => entry.ranks)).size;
}

function visibleSlides(portrait: Portrait, hasAlbums: boolean): SlideId[] {
  const { tracks, credits, territories, age, split } = portrait;
  if (tracks.length === 1) return portrait.pulse.available ? ['top-song', 'year-pulse', 'share-poster'] : ['top-song', 'share-poster'];
  const slides: SlideId[] = ['color-ribbon', 'top-song', 'top-songs'];
  if (hasAlbums) slides.push('artists-albums');
  if (age.birthYear !== null || portrait.sides.b !== null) slides.push('release-era');
  if (age.dated.length > 1 && (split.current.length > 0 || (split.yearSpan !== null && split.yearSpan > 0))) {
    slides.push('new-vs-old');
  }
  if (credits.length >= 3 && composerCoverage(credits) >= 0.3 * tracks.length) slides.push('composers');
  if (territories.groups.length >= 2) slides.push('genre-map');
  if (portrait.pulse.available) slides.push('year-pulse');
  slides.push('identity', 'share-poster');
  return slides;
}

export function buildPortrait(
  dataset: ReplayDataset,
  slides?: SlideId[],
  tierB?: TierBEnrichment,
): Portrait {
  const tracks = rankedTracks(dataset);
  const albums = [...dataset.albums].sort(byRank).slice(0, 10);
  const artists = [...dataset.artists].sort(byRank);
  const front = tracks.filter(song => song.rank <= 50);
  const overlap = albumOverlap(front, albums);
  const { sides, age, split } = timeline(tracks, dataset.year);
  const portrait: Portrait = {
    tracks, sides, age, split, overlap,
    ...genreProfile(tracks, sides),
    light: lightProfile(tracks),
    lead: leadProfile(tracks, artists[0]?.name, albums[0]),
    mix: mixProfile(tracks),
    credits: composerCredits(tracks),
    pulse: pulseProfile(tracks, artists, dataset.extended),
    craft: {
      labels: [],
      origins: [],
      audioQuality: {
        losslessCount: 0,
        hiResCount: 0,
        atmosCount: 0,
        digitalMasterCount: 0,
        explicitCount: 0,
        trackedCount: 0,
      },
      classicalWorks: [],
      multiYear: [],
      recentlyAdded: [],
    },
    verdict: verdictFor(tracks, overlap, split, front.length, albums.length),
    facts: [], cues: {},
  };
  if (!tracks.length) return portrait;
  const { title, aside, cues, facts } = buildPortraitCopy(portrait, dataset.year, slides ?? visibleSlides(portrait, !!albums.length), tierB);
  return { ...portrait, verdict: { ...portrait.verdict, title, aside }, cues, facts };
}
