import { formatMonth, formatPercent } from '../i18n';
import type { FactsSheetSection, Portrait, PortraitArchetypeKey, PortraitCue, SlideId, TierBEnrichment } from '../types';
import { sanitizeDisplayText } from './zh';

export { sanitizeDisplayText };

export const ARCHETYPE_TITLES_EN: Record<PortraitArchetypeKey, string> = {
  'album-archival-loyal': 'Vinyl Lifer',
  'album-archival-open': 'Crate Archivist',
  'album-balanced-loyal': 'Record Shop Regular',
  'album-balanced-open': 'All-Era Collector',
  'album-fresh-loyal': 'First in Line',
  'album-fresh-open': 'Fresh Press Hunter',
  'single-archival-loyal': 'Jukebox Regular',
  'single-archival-open': 'B-Side Sleuth',
  'single-balanced-loyal': 'Fan Club DJ',
  'single-balanced-open': 'Time-Hop DJ',
  'single-fresh-loyal': 'Release Day Regular',
  'single-fresh-open': 'Singles Scout',
};

type Track = Portrait['tracks'][number];
type SongAt = (rank: number) => Track;
const percent = (ratio: number) => formatPercent(ratio, 'en');
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function cue(line: string, proof: string | null, ranks: number[], reveal: string | null = null): PortraitCue {
  return {
    line: sanitizeDisplayText(line), proof: proof && sanitizeDisplayText(proof),
    ranks, reveal: reveal && sanitizeDisplayText(reveal),
  };
}

function colorCue({ light }: Portrait) {
  const { validRanks, paletteMood, darkCount, lightCount, warmCount, coolCount, mutedCount } = light;
  if (!validRanks.length) return cue('No cover colors available.', null, []);
  const shades = `${darkCount} dark, ${lightCount} light`;
  const tones = `${warmCount} warm, ${coolCount} cool`;
  const moods = {
    muted: ['Your covers keep the color turned down.', `${mutedCount} of ${validRanks.length} muted`],
    dark: ['Your record shelf leans dark.', shades],
    light: ['Light covers take the most shelf space.', shades],
    warm: ['Warm colors win out on your covers.', tones],
    cool: ['Your covers lean cool.', tones],
    balanced: ['No single shade owns your shelf.', `${shades}, ${tones}`],
  };
  const [line, proof] = moods[paletteMood];
  return cue(line, proof, validRanks);
}

function leadCue({ tracks: [a], lead }: Portrait, year: number) {
  if (lead.tripleFirst) return cue(`${a.artistName} swept all three charts.`, 'Top song, album and artist', [a.rank]);
  if (lead.shortest) return cue('Your shortest track took first place.', clock(Math.round(a.durationInMillis / 1000)), [a.rank]);
  if (lead.nextArtistRank) return cue(`${a.artistName} comes back at #${lead.nextArtistRank}.`, null, [a.rank, lead.nextArtistRank]);
  return cue(`“${a.name}” topped your ${year} chart.`, a.artistName, [a.rank]);
}

function mixCue({ mix }: Portrait, song: SongAt) {
  const { totalSeconds, longest, shortest, shortestFitsInLongest, ranks, hourCrossIndex } = mix;
  const front = `Your top ${ranks.length}`;
  if (totalSeconds === null || longest === null || shortest === null) return cue(`${front} starts with “${song(ranks[0]).name}”.`, 'Some runtimes are missing', ranks);
  if (shortestFitsInLongest >= 2) {
    const runtime = (rank: number) => `#${rank} (${clock(Math.round(song(rank).durationInMillis / 1000))})`;
    return cue(`One spin of #${longest} gives you time for ${shortestFitsInLongest} plays of #${shortest}.`,
      `${runtime(shortest)} vs. ${runtime(longest)}`, [longest, shortest]);
  }
  const line = hourCrossIndex ? `Track ${hourCrossIndex} takes the mix past an hour.`
    : totalSeconds === 3600 ? `${front} fills exactly an hour.` : `${front} runs ${clock(totalSeconds)} straight through.`;
  return cue(line, hourCrossIndex ? clock(totalSeconds) : null, ranks);
}

function overlapCue({ overlap }: Portrait, song: SongAt) {
  const { eligible, hits, misses, byAlbum: [first, second] } = overlap;
  if (!eligible.length) return cue('No album details to match against your chart.', null, []);
  if (!first) return cue('Your top albums and songs have no tracks in common.', null, []);
  if (misses.length === 1 && hits.length) return cue(`Only “${song(misses[0]).name}” falls outside your top ten albums.`, `#${misses[0]}`, misses);
  const n = first.songRanks.length;
  const proof = `${hits.length} of ${eligible.length} tracks match your top ten albums`;
  if (n === 1) return cue(`${count(hits.length, 'track')} from your top albums made the singles chart.`, proof, hits);
  if (second?.songRanks.length === n) {
    const pair = [first.songRanks[0], second.songRanks[0]];
    return cue(`Two albums landed ${n} songs apiece.`, pair.map(rank => song(rank).albumName).join(' / '), pair);
  }
  return cue(`“${song(first.songRanks[0]).albumName}” put ${n} tracks on your chart.`, proof, first.songRanks);
}

function ageCue({ age, sides }: Portrait, b?: Track) {
  const { listeningAge, birthYear, basis, effectiveYears } = age;
  const ranks = b ? [sides.a, b.rank] : [sides.a];
  const year = b && effectiveYears[b.rank]?.year;
  const reveal = b ? `#${b.rank} “${b.name}” by ${b.artistName}${year ? ` (${year})` : ''}` : null;
  if (listeningAge === null) return cue('Too few dates to calculate a listening age.', null, ranks, reveal);
  return cue(`Your listening age is ${listeningAge}.`,
    `Average year ${birthYear}${basis === 'composition' ? ', counting composition dates' : ''}`, ranks, reveal);
}

function splitCue({ split, age }: Portrait, song: SongAt, year: number) {
  const { current, earlier, newestRank, oldestRank, boundary, yearSpan } = split;
  if (newestRank === null || oldestRank === null) return cue('No release dates to compare.', null, []);
  const effectiveYear = (track: Track) => age.effectiveYears[track.rank]?.year ?? track.releaseYear;
  if (!current.length) {
    const newest = effectiveYear(song(newestRank));
    return cue(yearSpan ? `Even your newest track dates to ${newest}.` : `Every dated track came out in ${newest}.`,
      yearSpan ? `${count(yearSpan, 'year')} between oldest and newest` : null, [newestRank, oldestRank]);
  }
  const share = percent(current.length / (current.length + earlier.length));
  return cue(`${year} releases make up ${share} of your dated tracks.`,
    boundary ? `#${boundary[1]} is the first ${song(boundary[1]).releaseYear === year ? 'new' : 'older'} release` : count(current.length, 'new track'),
    boundary ?? current);
}

function creditCue({ credits: [first] }: Portrait) {
  if (!first) return cue('No composer credits available.', null, []);
  const { name, artists, ranks } = first;
  return cue(`${name} has a writing credit on ${count(ranks.length, 'track')}.`, count(artists.length, 'performer'), ranks, name);
}

function genreCue({ territories, tracks }: Portrait) {
  const [first, second] = territories.groups;
  if (!first) return cue('No genre tags available.', null, []);
  if (second && second.ranks.length >= first.ranks.length * 0.75) {
    return cue(`${first.name} and ${second.name} lead the pack.`, `${first.ranks.length} and ${second.ranks.length} tracks`, [first.ranks[0], second.ranks[0]]);
  }
  return cue(`${first.name} takes ${percent(first.ranks.length / tracks.length)} of your chart.`, count(first.ranks.length, 'track'), first.ranks);
}

function pulseCue({ tracks, pulse, craft }: Portrait) {
  const { signals, previousYear, monthly, recentRotation } = pulse;
  if (signals.ratingsAvailable && signals.highestUnlovedRank === 1 && signals.lovedRanks.length < tracks.length * 0.3) {
    return cue('Your #1 still has no star.', `${signals.lovedRanks.length} of ${tracks.length} marked as favorites`, [1]);
  }
  if (previousYear && previousYear.returningArtists.length >= 3) {
    return cue(`${previousYear.returningArtists.length} of your top artists from ${previousYear.year} made it back.`,
      `${count(previousYear.returningSongRanks.length, 'returning song')}`, previousYear.returningSongRanks);
  }
  if (monthly.length >= 2) {
    const names = monthly.map(month => month.topArtist?.name ?? month.topSong?.artistName).filter(Boolean);
    return cue(names.length ? `${count(new Set(names).size, 'artist')} took the monthly top spot.` : `${monthly.length} months on record.`,
      `${formatMonth(monthly[0].month, 'en')}–${formatMonth(monthly.at(-1)!.month, 'en')}`, []);
  }
  if (signals.libraryAvailable) return cue(`You saved ${signals.inLibraryRanks.length} of your top ${tracks.length} to your library.`,
    signals.highestOutsideLibraryRank ? `#${signals.highestOutsideLibraryRank} is still missing` : null, signals.inLibraryRanks);
  const recent = recentRotation[0];
  if (recent) return cue(`“${recent.name}” is in rotation now.`, recent.inAnnualRank ? `#${recent.inAnnualRank} this year` : 'Off the annual chart',
    recent.inAnnualRank ? [recent.inAnnualRank] : []);
  if (signals.ratingsAvailable) return cue(`You starred ${count(signals.lovedRanks.length, 'track')} on this chart.`, null, signals.lovedRanks);
  const { multiYear, origins: [origin], labels: [label], audioQuality } = craft;
  if (multiYear.length >= 2) return cue(`Your Replay goes back to ${multiYear[0].year}.`, count(multiYear.length, 'annual chart'), []);
  if (origin) return cue(`${count(origin.count, 'recording')} registered under ${origin.code}.`, origin.name, []);
  if (label) return cue(`${label.name} appears on your chart ${count(label.count, 'time')}.`, null, []);
  if (audioQuality.trackedCount) return cue(`${audioQuality.losslessCount} of ${audioQuality.trackedCount} tagged tracks offer lossless audio.`, null, []);
  return cue('A look back at your listening history.', count(tracks.length, 'track'), []);
}

function factsFor({ tracks, verdict, age, sides, light, credits, craft, pulse }: Portrait, year: number, tierB?: TierBEnrichment) {
  const { format, recency, focus, focusNames } = verdict;
  const share = (hits: number, base: number) => base ? `${hits}/${base} (${percent(hits / base)})` : 'Unavailable';
  const { meanYear, birthYear, recordingAge, listeningAge, compositionMatchedCount } = age;
  const formula = recordingAge === null ? 'Too few dates' : `${year} − ${birthYear} + 18 = ${recordingAge + 18}`;
  const covered = new Set(credits.flatMap(entry => entry.ranks)).size;
  const sections: FactsSheetSection[] = [
    {
      title: 'Listener title',
      rows: [
        { label: 'Album matches', value: share(format.hits, format.base), detail: 'Album listeners match at least 45% of eligible top 50 songs to their top ten albums by title and artist.' },
        { label: 'New releases', value: share(recency.hits, recency.base), detail: `${year} releases account for up to 15% for catalog fans and at least 35% for new music fans. The rest mix eras.` },
        { label: 'Top five artists', value: share(focus.hits, focus.base), detail: `Loyal listeners get at least 35% of their credited tracks from five artists. ${focusNames.join(', ')}` },
      ],
      footnote: 'A title takes 20 tracks, 80% artist coverage and enough dates to compare eras. With fewer than ten albums, at least ten songs and 80% of the top 50 need album details.',
    },
    {
      title: 'Listening age and B-side',
      rows: [
        { label: 'Dated tracks', value: share(age.dated.length, tracks.length), detail: `We use known composition dates (${compositionMatchedCount}), then recording years in titles, then release years from 1901 to ${year}. ${meanYear === null ? 'At least five dates and 60% coverage required.' : `The average of ${meanYear.toFixed(2)} rounds to ${birthYear}.`}` },
        { label: 'Listening age', value: listeningAge === null ? 'Unavailable' : count(listeningAge, 'year'), detail: formula },
        { label: 'B-side', value: sides.b === null ? 'None' : `#${sides.b}`, detail: 'The recording closest to the average year wins. We skip the A-side and its duplicates. Chart rank breaks ties and fills in for missing dates.' },
      ],
      footnote: `Imagine you were 18 in the average year. Listening age starts at 16${compositionMatchedCount ? ' and can pass 95 for classical works' : ' and tops out at 95'}.`,
    },
    {
      title: 'Covers and credits',
      rows: [
        { label: 'Original cover colors', value: share(light.validRanks.length, tracks.length), detail: `${light.darkCount} dark (below 42% lightness), ${light.lightCount} light (58% or more), ${light.mutedCount} muted (below 22% saturation), ${light.warmCount} warm and ${light.coolCount} cool.` },
        { label: 'Composer credits', value: share(covered, tracks.length), detail: 'Each composer counts once per track. The chart needs three composers and credits on 30% of tracks. Performer count, best rank and name break ties.' },
      ],
    },
  ];
  const { labels: [label], origins: [origin], audioQuality } = craft;
  const catalog: FactsSheetSection['rows'] = [];
  if (label) catalog.push({ label: 'Top label', value: `${label.name} (${label.count})`, detail: 'Each charting album and each matching track counts once.' });
  if (origin) catalog.push({ label: 'Top registration region', value: `${origin.name} (${origin.count}, ${percent(origin.share)})`, detail: 'Based on the first two letters of each valid recording code.' });
  const { trackedCount, hiResCount, atmosCount } = audioQuality;
  if (trackedCount) catalog.push(
    { label: 'Hi-Res Lossless', value: share(hiResCount, trackedCount) },
    { label: 'Spatial Audio', value: share(atmosCount, trackedCount) },
  );
  if (catalog.length) sections.push({ title: 'Records and formats', rows: catalog,
    footnote: trackedCount ? 'Format shares use tracks with audio tags and reflect catalog availability.' : undefined });
  if (pulse.available) {
    const { monthly, previousYear, signals, recentRotation } = pulse;
    const rows: FactsSheetSection['rows'] = [];
    if (monthly.length) rows.push({ label: 'Monthly charts', value: count(monthly.length, 'month') });
    if (previousYear) rows.push({ label: `Back from ${previousYear.year}`, value: `${count(previousYear.returningArtists.length, 'artist')}, ${count(previousYear.returningSongRanks.length, 'song')}` });
    if (signals.ratingsAvailable) rows.push({ label: 'Ratings', value: `${signals.lovedRanks.length} liked, ${signals.dislikedRanks.length} disliked` });
    if (signals.libraryAvailable) rows.push({ label: 'In your library', value: share(signals.inLibraryRanks.length, tracks.length) });
    if (recentRotation.length) rows.push({ label: 'Recent rotation', value: count(recentRotation.length, 'track') });
    sections.push({ title: 'Listening history', rows });
  }
  if (tierB) sections.push({
    title: 'Local play history',
    rows: [
      { label: 'Imported', value: count(tierB.rowCount, 'row'), detail: tierB.sourceFileName },
      { label: 'Listening', value: `${count(tierB.totalPlays, 'play')}, ${tierB.totalMinutes} min` },
      { label: 'Skip rate', value: percent(tierB.skipRate) },
      { label: 'Longest streak', value: count(tierB.longestStreakDays, 'day') },
      { label: 'Busiest day', value: tierB.busiestDay.date, detail: `${tierB.busiestDay.minutes} min, ${count(tierB.busiestDay.plays, 'play')}` },
    ],
    footnote: 'Local history has no effect on your title or listening age.',
  });
  for (const section of sections) {
    for (const row of section.rows) {
      row.value = sanitizeDisplayText(row.value);
      if (row.detail) row.detail = sanitizeDisplayText(row.detail);
    }
  }
  return sections;
}

export function buildPortraitCopyEn(portrait: Portrait, year: number, slides: SlideId[], tierB?: TierBEnrichment) {
  const { tracks, sides, verdict } = portrait;
  const index = new Map(tracks.map(track => [track.rank, track]));
  const song: SongAt = rank => index.get(rank)!;
  const a = song(sides.a);
  const b = sides.b === null ? undefined : song(sides.b);
  const ranks = b ? [a.rank, b.rank] : [a.rank];
  const key = verdict.archetypeKey;
  const title = key ? ARCHETYPE_TITLES_EN[key] : sanitizeDisplayText(`“${a.name}” on Repeat`);
  const format = key?.startsWith('album') ? 'albums' : 'singles';
  const era = portrait.split.stance === 'archival' ? 'older records' : portrait.split.stance === 'fresh' ? 'new releases' : 'a mix of eras';
  const aside = key ? `You favor ${format} and ${era}. Your top five artists account for ${percent(verdict.focus.ratio)} of credited tracks.`
    : sanitizeDisplayText(`“${a.name}” led your chart of ${count(tracks.length, 'song')}.`);
  const chapters: Record<SlideId, () => PortraitCue> = {
    'color-ribbon': () => colorCue(portrait),
    'top-song': () => leadCue(portrait, year),
    'top-songs': () => mixCue(portrait, song),
    'artists-albums': () => overlapCue(portrait, song),
    'release-era': () => ageCue(portrait, b),
    'new-vs-old': () => splitCue(portrait, song, year),
    composers: () => creditCue(portrait),
    'genre-map': () => genreCue(portrait),
    'year-pulse': () => pulseCue(portrait),
    identity: () => cue(title, aside, ranks),
    'share-poster': () => cue(b ? `Flip your #1 over for #${b.rank}.` : 'Your #1 gets the whole poster.', title, ranks),
  };
  const cues: Portrait['cues'] = {};
  for (const slide of slides) cues[slide] = chapters[slide]();
  return { title, aside, cues, facts: factsFor(portrait, year, tierB) };
}
