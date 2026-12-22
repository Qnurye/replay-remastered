import { describe, expect, it, vi } from 'vitest';
import { createPreviewPlayer } from '../../audio/preview-player';
import type { DemoScenarioId, PreviewPlayerSnapshot, RankedSong, ReplayDataset } from '../../types';
import { ARTWORK_MOTIFS, derivePalette, generateArtwork, motifForSeed } from '../artwork-generator';
import { DEMO_SCENARIOS, generateSampleTierBCsv, loadDemoScenario } from '../datasets';
import { withListening } from '../listening';
import { genreSeasons, genreShift, peakHour } from '../../listening-insights';
import { getLandingPreview } from '../meta';

const SVG_PREFIX = 'data:image/svg+xml;charset=utf-8,';
const HEX = /^#[0-9a-f]{6}$/;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[\u200D\u20E3\uFE0E\uFE0F\u{E0020}-\u{E007F}]/u;
const PERSONAS = DEMO_SCENARIOS.filter(item => item.category === 'persona').map(item => item.id);

function datasetOf(id: DemoScenarioId): ReplayDataset {
  const result = loadDemoScenario(id);
  if (result.kind !== 'dataset') throw new Error(`${id} did not load a dataset`);
  return result.dataset;
}

function decodeSvg(url: string): string {
  expect(url.startsWith(SVG_PREFIX)).toBe(true);
  return decodeURIComponent(url.slice(SVG_PREFIX.length));
}

function composerShare(songs: RankedSong[]): number {
  return songs.filter((song) => song.composerName?.trim()).length / songs.length;
}

function share(songs: RankedSong[], predicate: (song: RankedSong) => boolean): number {
  return songs.filter(predicate).length / songs.length;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted && char === '"' && line[index + 1] === '"') {
      current += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ',' && !quoted) {
      cells.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

describe('demo scenarios', () => {
  it('pairs the crate sample’s 2014 Kiasmos sleeve with a track from that record', () => {
    const song = datasetOf('curator-2026').songs.find(song => song.rank === 91);
    expect(song).toMatchObject({
      artistName: 'Kiasmos', albumName: 'Kiasmos', name: 'Looped', releaseDate: '2014-10-27', releaseYear: 2014,
    });
  });

  it('lists the four original examples, eight genre examples and four edge cases with unique ids', () => {
    expect(DEMO_SCENARIOS.map((scenario) => scenario.id)).toEqual([
      'curator-2026',
      'classical-archivist',
      'singles-chaser',
      'catalog-favorites',
      'rock', 'jazz', 'hiphop', 'electronic', 'kpop', 'rnb', 'soundtrack', 'cantopop',
      'edge-empty',
      'edge-sparse',
      'edge-outdated-year',
      'edge-auth-error',
    ]);
    expect(DEMO_SCENARIOS.filter((scenario) => scenario.category === 'persona')).toHaveLength(12);
    expect(DEMO_SCENARIOS.filter((scenario) => scenario.category === 'edge')).toHaveLength(4);
    DEMO_SCENARIOS.forEach((scenario) => expect(scenario.accentHex).toMatch(HEX));
  });

  it.each(DEMO_SCENARIOS.map((scenario) => scenario.id))('%s loads with a consistent schema', (id) => {
    const result = loadDemoScenario(id);
    if (id === 'edge-auth-error') {
      expect(result).toMatchObject({ kind: 'error', code: 'auth-cancelled' });
      return;
    }
    if (result.kind !== 'dataset') throw new Error('expected dataset');
    const { dataset, rawResponse } = result;
    expect(dataset.source).toBe('demo');
    expect(dataset.period).toBe('year');
    expect(dataset.personaId).toBe(id);
    if (id.startsWith('edge-')) expect(dataset).not.toHaveProperty('extended');
    expect(dataset.songs.map((song) => song.rank)).toEqual(dataset.songs.map((_, index) => index + 1));
    expect(dataset.albums.map((item) => item.rank)).toEqual(dataset.albums.map((_, index) => index + 1));
    expect(dataset.artists.map((artist) => artist.rank)).toEqual(dataset.artists.map((_, index) => index + 1));

    const summary = rawResponse.data[0];
    expect(summary.type).toBe('music-summaries');
    expect(summary.attributes.year).toBe(dataset.year);
    expect(summary.views?.['top-songs']?.data).toHaveLength(dataset.songs.length);
    expect(summary.views?.['top-albums']?.data).toHaveLength(dataset.albums.length);
    expect(summary.views?.['top-artists']?.data).toHaveLength(dataset.artists.length);
    const includedIds = new Set(rawResponse.included?.map((resource) => `${resource.type}:${resource.id}`));
    summary.views?.['top-songs']?.data.forEach((item) => {
      const ref = item.relationships?.song?.data?.[0];
      expect(includedIds.has(`songs:${ref?.id}`)).toBe(true);
    });
    summary.views?.['top-albums']?.data.forEach((item) => {
      const ref = item.relationships?.album?.data?.[0];
      expect(includedIds.has(`albums:${ref?.id}`)).toBe(true);
    });
    summary.views?.['top-artists']?.data.forEach((item) => {
      const ref = item.relationships?.artist?.data?.[0];
      expect(includedIds.has(`artists:${ref?.id}`)).toBe(true);
    });
  });

  it('returns the same dataset for repeated loads', () => {
    expect(loadDemoScenario('curator-2026')).toBe(loadDemoScenario('curator-2026'));
  });

  it.each(PERSONAS)('matches lightweight landing preview to full %s dataset', (id) => {
    const dataset = datasetOf(id);
    const sorted = [...dataset.songs].sort((a, b) => a.rank - b.rank);
    expect(getLandingPreview(id)).toEqual({
      coverUrl: sorted[0].artwork.url,
      title: sorted[0].name,
      ribbon: sorted.slice(0, 100).map((song) => song.artwork.bgColor),
    });
  });
});

describe.each(PERSONAS)('persona %s', (id) => {
  const dataset = datasetOf(id);

  it('has 100 unique ranked songs with complete catalog fields', () => {
    expect(dataset.songs).toHaveLength(100);
    expect(new Set(dataset.songs.map((song) => song.id)).size).toBe(100);
    expect(new Set(dataset.songs.map((song) => `${song.artistName}/${song.name}`)).size).toBe(100);
    expect(new Set(dataset.songs.map((song) => song.audioSeed)).size).toBe(100);
    dataset.songs.forEach((song) => {
      const url = new URL(song.appleMusicUrl);
      expect(url.protocol).toBe('https:');
      expect(url.host).toBe('music.apple.com');
      expect(url.pathname).toMatch(/^\/[a-z]{2}\/search$/);
      expect(url.searchParams.get('term')).toBe(`${song.name} ${song.artistName}`);
      expect(url.searchParams.has('i')).toBe(false);
      expect(song.releaseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number(song.releaseDate.slice(0, 4))).toBe(song.releaseYear);
      expect(song.releaseYear).toBeGreaterThanOrEqual(1950);
      expect(song.releaseYear).toBeLessThanOrEqual(dataset.year);
      expect(song.durationInMillis).toBeGreaterThanOrEqual(120_000);
      expect(song.durationInMillis).toBeLessThanOrEqual(600_000);
      expect(song.genreNames.length).toBeGreaterThan(0);
      expect(song.isrc).toMatch(/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/);
      expect(song.previewUrl).toBeUndefined();
    });
  });

  it('uses artists and titles instead of simulated catalog IDs for outbound links', () => {
    for (const entry of [...dataset.albums, ...dataset.artists, ...(dataset.extended?.recentRotation ?? [])]) {
      const url = new URL(entry.appleMusicUrl);
      expect(url.origin).toBe('https://music.apple.com');
      expect(url.pathname).toMatch(/^\/[a-z]{2}\/search$/);
      expect(url.searchParams.get('term')).toContain(entry.name);
      expect(entry.appleMusicUrl).not.toContain(entry.id);
    }
  });

  it('has valid hex palettes and self-contained SVG artwork', () => {
    const artworks = [...dataset.songs, ...dataset.albums, ...dataset.artists].map((item) => item.artwork);
    artworks.forEach((artwork) => {
      [artwork.bgColor, artwork.textColor1, artwork.textColor2, artwork.textColor3, artwork.textColor4].forEach((color) =>
        expect(color).toMatch(HEX),
      );
      const svg = decodeSvg(artwork.url);
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      expect(svg).toContain('viewBox="0 0 600 600"');
      expect(svg).toContain(`fill="${artwork.bgColor}"`);
      expect(svg).not.toMatch(/<image|href="http|url\(http/);
    });
  });

  it('ranks the expected number of albums and artists', () => {
    const expected = id === 'classical-archivist' ? 10 : 12;
    expect(dataset.albums).toHaveLength(expected);
    expect(dataset.artists).toHaveLength(expected);
  });
});

describe('persona listening profiles', () => {
  it.each([
    ['curator-2026', 7, 4, 18, 38, true, 76, 3],
    ['classical-archivist', 3, 6, 34, 11, false, 88, 4],
    ['singles-chaser', 10, 1, 4, 42, true, 34, 2],
    ['catalog-favorites', 6, 7, 32, 29, true, 81, 4],
  ] as const)('keeps the extended profile consistent with the %s catalog',
    (id, leaders, artists, songs, loved, lovesFirst, inLibrary, recentHits) => {
      const data = datasetOf(id);
      const { monthly, previousYear, songSignals, recentRotation, ratingsAvailable, libraryAvailable } = data.extended!;
      expect(monthly.map(item => item.month)).toEqual(Array.from({ length: 12 }, (_, index) => index + 1));
      expect(new Set(monthly.map(item => item.topArtist!.id)).size).toBe(leaders);
      for (const { month, topSong, topArtist } of monthly) {
        const song = data.songs.find(item => item.id === topSong!.id)!;
        expect(song).toMatchObject(topSong!);
        expect(song.releaseDate.slice(0, 7) <= `${data.year}-${String(month).padStart(2, '0')}`).toBe(true);
        expect(data.artists).toContainEqual(expect.objectContaining(topArtist!));
      }
      expect(previousYear!.year).toBe(2025);
      const returning = data.songs.filter(song => previousYear!.topSongIds.includes(song.id));
      expect(returning).toHaveLength(songs);
      expect(returning.every(song => song.releaseYear <= previousYear!.year)).toBe(true);
      expect(data.artists.slice(0, 10).filter(artist => previousYear!.topArtistNames.includes(artist.name))).toHaveLength(artists);
      expect(ratingsAvailable).toBe(true);
      expect(libraryAvailable).toBe(true);
      expect(data.songs.filter(song => songSignals[song.id].rating === 1)).toHaveLength(loved);
      expect(songSignals[data.songs[0].id].rating === 1).toBe(lovesFirst);
      expect(data.songs.filter(song => songSignals[song.id].inLibrary)).toHaveLength(inLibrary);
      expect(recentRotation).toHaveLength(4);
      expect(recentRotation.filter(item => item.inAnnualRank !== null)).toHaveLength(recentHits);
      for (const item of recentRotation) {
        expect(data.songs.find(song => song.id === item.id)?.rank ?? null).toBe(item.inAnnualRank);
      }
    });

  it('meets composer coverage targets', () => {
    expect(composerShare(datasetOf('curator-2026').songs)).toBeGreaterThanOrEqual(0.55);
    expect(composerShare(datasetOf('classical-archivist').songs)).toBeGreaterThanOrEqual(0.9);
    expect(composerShare(datasetOf('singles-chaser').songs)).toBeLessThan(0.15);
  });

  it('separates performers from composers for the classical archivist', () => {
    const songs = datasetOf('classical-archivist').songs;
    expect(share(songs, (song) => !!song.composerName && song.composerName !== song.artistName)).toBeGreaterThan(0.6);
  });

  it('matches the release-year profile of each persona', () => {
    const curator = datasetOf('curator-2026').songs;
    const years = curator.map((song) => song.releaseYear);
    expect(Math.min(...years)).toBe(1978);
    expect(Math.max(...years)).toBe(2026);
    expect(share(curator, (song) => song.releaseYear === 2026)).toBeCloseTo(0.22, 2);

    const classical = datasetOf('classical-archivist').songs;
    const classicalAverage = classical.reduce((sum, song) => sum + song.releaseYear, 0) / classical.length;
    expect(classicalAverage).toBeGreaterThanOrEqual(1996);
    expect(classicalAverage).toBeLessThanOrEqual(2008);
    expect(share(classical, (song) => song.releaseYear === 2026)).toBeLessThan(0.12);

    expect(share(datasetOf('singles-chaser').songs, (song) => song.releaseYear === 2026)).toBeGreaterThanOrEqual(0.48);
  });

  it('contrasts album listeners with singles listeners', () => {
    const overlap = (id: DemoScenarioId) => {
      const dataset = datasetOf(id);
      const topAlbumIds = new Set(dataset.albums.slice(0, 10).map((item) => item.id));
      return share(dataset.songs.slice(0, 50), (song) => !!song.albumId && topAlbumIds.has(song.albumId));
    };
    expect(overlap('curator-2026')).toBeGreaterThanOrEqual(0.6);
    expect(overlap('classical-archivist')).toBeGreaterThanOrEqual(0.6);
    expect(overlap('singles-chaser')).toBeLessThan(0.25);
    expect(new Set(datasetOf('singles-chaser').songs.map((song) => song.artistName)).size).toBeGreaterThanOrEqual(50);
  });
});

describe('edge scenarios', () => {
  it('empty scenario has no rankings', () => {
    const dataset = datasetOf('edge-empty');
    expect([dataset.songs.length, dataset.albums.length, dataset.artists.length]).toEqual([0, 0, 0]);
  });

  it('sparse scenario has 6 songs, 2 albums and 3 artists', () => {
    const dataset = datasetOf('edge-sparse');
    expect([dataset.songs.length, dataset.albums.length, dataset.artists.length]).toEqual([6, 2, 3]);
  });

  it('outdated scenario reports 2024 while 2026 is expected', () => {
    const dataset = datasetOf('edge-outdated-year');
    expect(dataset.year).toBe(2024);
    expect(dataset.expectedYear).toBe(2026);
    expect(dataset.songs).toHaveLength(40);
    dataset.songs.forEach((song) => expect(song.releaseYear).toBeLessThanOrEqual(2024));
  });

  it('auth error scenario explains the failure', () => {
    const result = loadDemoScenario('edge-auth-error');
    if (result.kind !== 'error') throw new Error('expected error');
    expect(result.message.length).toBeGreaterThan(0);
    expect(result.detail.length).toBeGreaterThan(0);
  });
});

describe('copy hygiene', () => {
  it('contains no emoji in scenario labels, catalog names or extended data', () => {
    const texts = DEMO_SCENARIOS.flatMap((scenario) => [scenario.title, scenario.subtitle]);
    DEMO_SCENARIOS.forEach(({ id }) => {
      const result = loadDemoScenario(id);
      if (result.kind === 'error') {
        texts.push(result.message, result.detail);
        return;
      }
      const { dataset } = result;
      texts.push(dataset.personaLabel ?? '');
      if (dataset.extended) texts.push(JSON.stringify(dataset.extended));
      dataset.songs.forEach((song) => texts.push(song.name, song.artistName, song.albumName, song.composerName ?? ''));
      dataset.albums.forEach((item) => texts.push(item.name, item.artistName));
      dataset.artists.forEach((artist) => texts.push(artist.name));
    });
    expect(texts.filter((text) => EMOJI.test(text))).toEqual([]);
  });
});

describe('simulated listening', () => {
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

  it.each([...PERSONAS, 'edge-sparse', 'edge-outdated-year'] as DemoScenarioId[])('%s carries consistent listening time', id => {
    const { songs, insights, year } = datasetOf(id);
    expect(insights).toBeDefined();
    const { totalMinutes, monthlyMs, hourlyMs, clockSongs } = insights!;
    expect(monthlyMs).toHaveLength(12);
    expect(hourlyMs).toHaveLength(24);
    expect(Math.round(sum(monthlyMs) / 60000)).toBe(totalMinutes);
    expect(sum(hourlyMs!)).toBe(sum(monthlyMs));
    expect(clockSongs?.map(song => sum(song.hourlyMs))).toEqual(songs.map(song => song.history!.ms));
    hourlyMs!.forEach((ms, hour) => {
      expect(sum(clockSongs!.map(song => song.hourlyMs[hour]))).toBeLessThanOrEqual(ms);
    });
    expect(totalMinutes).toBeGreaterThan(id === 'edge-sparse' ? 1000 : 15000);
    expect(totalMinutes).toBeLessThan(60000);
    expect(Math.min(...monthlyMs)).toBeGreaterThan(0);
    expect(hourlyMs![4]).toBeLessThan(Math.max(...hourlyMs!) / 4);
    for (let month = 0; month < 12; month++) {
      expect(sum(songs.map(song => song.history!.months![month]))).toBeLessThanOrEqual(monthlyMs[month]);
    }
    let previous = Infinity;
    for (const song of songs) {
      const { plays, ms, months } = song.history!;
      expect(plays).toBeLessThanOrEqual(previous);
      previous = plays;
      expect(sum(months!)).toBe(ms);
      if (song.releaseDate.startsWith(`${year}-`)) {
        expect(sum(months!.slice(0, Number(song.releaseDate.slice(5, 7)) - 1))).toBe(0);
      }
    }
  });

  it('is deterministic and gives each listener a different day', () => {
    const { songs } = datasetOf('curator-2026');
    const first = withListening(songs, 2026, { minutes: 30000, day: 'night', year: 'winter' }, 'seed');
    expect(withListening(songs, 2026, { minutes: 30000, day: 'night', year: 'winter' }, 'seed')).toEqual(first);
    expect(peakHour(first.insights)).toBeGreaterThanOrEqual(22);
    expect(peakHour(datasetOf('classical-archivist').insights!)).toBeLessThan(12);
    expect(datasetOf('edge-empty').insights).toBeUndefined();
  });

  it('lets the crate sample show a genre season that changes hands', () => {
    const seasons = genreSeasons(datasetOf('curator-2026').songs);
    expect(seasons.covered).toBe(1);
    expect(seasons.genres.length).toBeGreaterThanOrEqual(4);
    expect(genreShift(seasons)).not.toBeNull();
  });
});

describe('sample Tier B CSV', () => {
  const header =
    'Country,Track Identifier,Media type,Date Played,Hours,Play Duration Milliseconds,Source Type,Play Count,Skip Count,Ignore For Recommendations,Track Reference,Track Description';

  it.each(DEMO_SCENARIOS.map((scenario) => scenario.id))('%s produces a parseable export', (id) => {
    const lines = generateSampleTierBCsv(id).split('\n');
    expect(lines[0]).toBe(header);
    const rows = lines.slice(1).map(parseCsvLine);
    expect(rows.length).toBeGreaterThanOrEqual(100);
    rows.forEach((cells) => {
      expect(cells).toHaveLength(12);
      expect(cells[3]).toMatch(/^\d{8}$/);
      expect(Number(cells[5])).toBeGreaterThan(0);
    });
    expect(rows.map((cells) => cells[3])).toEqual([...rows.map((cells) => cells[3])].sort());
  });

  it('references tracks from the scenario dataset', () => {
    const dataset = datasetOf('singles-chaser');
    const ids = new Set(dataset.songs.map((song) => song.id));
    const rows = generateSampleTierBCsv('singles-chaser').split('\n').slice(1).map(parseCsvLine);
    rows.forEach((cells) => expect(ids.has(cells[1])).toBe(true));
    expect(rows.every((cells) => cells[3].startsWith('2026'))).toBe(true);
    const outdated = generateSampleTierBCsv('edge-outdated-year').split('\n').slice(1).map(parseCsvLine);
    expect(outdated.every((cells) => cells[3].startsWith('2024'))).toBe(true);
  });
});

describe('artwork generator', () => {
  const palette = derivePalette('#262b4f');

  it('keeps imported separators off the generated sleeves', () => {
    ARTWORK_MOTIFS.forEach((_, seed) => {
      const labeled = generateArtwork(seed, 'A\u00b7B', 'C \u00b7 D', palette);
      expect(labeled).toBe(generateArtwork(seed, 'A B', 'C D', palette));
    });
  });

  it('is deterministic per seed and varies across motifs', () => {
    expect(generateArtwork(7, 'Title', 'Artist', palette)).toBe(generateArtwork(7, 'Title', 'Artist', palette));
    const motifs = new Set(Array.from({ length: ARTWORK_MOTIFS.length }, (_, seed) => motifForSeed(seed)));
    expect(motifs.size).toBeGreaterThanOrEqual(8);
    const renders = new Set(Array.from({ length: ARTWORK_MOTIFS.length }, (_, seed) => generateArtwork(seed, 'Title', 'Artist', palette)));
    expect(renders.size).toBe(ARTWORK_MOTIFS.length);
  });

  it('draws only with the album palette colors', () => {
    const allowed = new Set([palette.bgColor, palette.textColor1, palette.textColor2, palette.textColor3, palette.textColor4].map((hex) => `#${hex}`));
    ARTWORK_MOTIFS.forEach((_, seed) => {
      const svg = decodeSvg(generateArtwork(seed, '河北墨麒麟', '万能青年旅店', palette));
      const fills = [...svg.matchAll(/(?:fill|stroke|stop-color)="(#[0-9a-f]{6})"/g)].map((match) => match[1]);
      expect(fills.length).toBeGreaterThan(0);
      expect(fills.filter((hex) => !allowed.has(hex))).toEqual([]);
    });
  });

  it('keeps the quiet artwork recognisable when several albums use the same palette', () => {
    const seed = ARTWORK_MOTIFS.indexOf('quiet');
    const draw = (index: number) => decodeSvg(generateArtwork(index, 'Album', 'Artist', palette));
    const first = draw(seed);
    expect(first.match(/<ellipse /g)?.length).toBeGreaterThan(12);
    expect(first).not.toEqual(draw(seed + ARTWORK_MOTIFS.length));
    expect(first).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('escapes and fits long titles', () => {
    const svg = decodeSvg(generateArtwork(3, 'A & B <Live> "Extended" Version That Keeps Going For A Very Long Time', 'Artist', palette));
    expect(svg).toContain('&amp;');
    expect(svg).not.toContain('<Live>');
  });

  it('uses the selected script for ambiguous artwork without reusing the previous language from cache', () => {
    const documentElement = { lang: 'zh-CN' };
    vi.stubGlobal('document', { documentElement });
    try {
      const draw = () => decodeSvg(generateArtwork(3, '月光', '夜曲', palette));
      expect(draw()).toContain('xml:lang="zh-Hans"');
      documentElement.lang = 'zh-TW';
      expect(draw()).toContain('xml:lang="zh-Hant"');
      expect(draw()).not.toContain('PingFang SC');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses embedded artwork font stacks without external requests', () => {
    const tc = decodeSvg(generateArtwork(3, '月亮代表我的心', '鄧麗君', palette));
    expect(tc).toContain('xml:lang="zh-Hant"');
    expect(tc).toMatch(/PingFang TC.*Microsoft JhengHei.*Noto Sans CJK TC/);
    expect(tc).not.toMatch(/PingFang SC|CJK SC|Hiragino/);
    const jp = decodeSvg(generateArtwork(3, 'ピアノ ♯', '髙橋𠮷野', palette));
    const ko = decodeSvg(generateArtwork(3, '서울', '연주자', palette));
    expect(jp).toContain('Hiragino Sans');
    expect(jp).toContain('ピアノ ♯');
    expect(ko).toContain('Apple SD Gothic Neo');
    for (const art of [jp, ko, tc]) {
      expect(art.match(/font-family=/g)).toHaveLength(1);
      expect(art).not.toMatch(/@font-face|@import|href=/);
    }
  });
});

describe('preview player outside the browser', () => {
  it('stays idle without Web Audio support', async () => {
    const player = createPreviewPlayer();
    const snapshots: PreviewPlayerSnapshot[] = [];
    const unsubscribe = player.subscribe((snapshot) => snapshots.push(snapshot));
    await player.toggle(datasetOf('curator-2026').songs[0]);
    player.seek(12);
    player.stop();
    unsubscribe();
    player.destroy();
    expect(snapshots.at(-1)).toMatchObject({ activeSongId: null, isPlaying: false, mode: 'idle', duration: 30 });
  });
});
