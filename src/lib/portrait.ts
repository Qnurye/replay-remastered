import type { Portrait, RankedSong, ReplayDataset, SlideId, TierBEnrichment } from './types';

export function buildPortrait(
  dataset: ReplayDataset,
  _slides: SlideId[],
  _tierB?: TierBEnrichment,
): Portrait {
  const tracks: RankedSong[] = [...dataset.songs].sort((a, b) => a.rank - b.rank);
  const firstRank = tracks[0]?.rank ?? 1;
  return {
    tracks,
    isClassical: false,
    sides: { a: firstRank, b: null, match: 'solo', sideYearGap: null },
    light: { validRanks: [], cut: null, signedDelta: null, uniqueDarkest: null, uniqueLightest: null },
    lead: { shortest: false, tripleFirst: false, nextArtistRank: null },
    mix: { ranks: [], endMs: null, totalSeconds: null, shortest: null, longest: null, hourCrossIndex: null, hourCrossRank: null },
    overlap: { eligible: [], hits: [], misses: [], byAlbum: [] },
    age: { dated: [], meanYear: null, birthYear: null, listeningAge: null, recordingAge: null, peers: [], bMinusBirth: null },
    split: { current: [], earlier: [], boundary: null, stance: null },
    credits: [],
    territories: { groups: [], unknown: [], aGenre: null, bGenre: null, island: null },
    verdict: {
      format: { hits: 0, base: 0, ratio: 0, reason: 'missing' },
      recency: { hits: 0, base: 0, ratio: 0, reason: 'missing' },
      focus: { hits: 0, base: 0, ratio: 0, reason: 'missing' },
      focusNames: [],
      archetypeKey: null,
      title: '',
      aside: '',
    },
    cues: {},
    facts: [],
  };
}
