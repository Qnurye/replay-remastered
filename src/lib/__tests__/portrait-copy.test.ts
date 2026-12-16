import { describe, expect, it, vi } from 'vitest';
import { buildReportState } from '../analytics';
import { createPreviewPlayer } from '../audio/preview-player';
import { sanitizeDisplayText } from '../copy/zh';
import { loadDemoScenario } from '../demo/datasets';
import { buildPortrait } from '../portrait';
import type { DemoScenarioId, PreviewPlayerSnapshot, ReplayDataset, TierBEnrichment } from '../types';

function dataset(id: DemoScenarioId = 'curator-2026') {
  const scenario = loadDemoScenario(id);
  if (scenario.kind !== 'dataset') throw new Error(id);
  return structuredClone(scenario.dataset);
}

function reportFor(data: ReplayDataset, tierB?: TierBEnrichment) {
  const state = buildReportState(data, tierB);
  if (!('report' in state)) throw new Error(state.message);
  return state.report;
}

const cases = [
  ['curator-2026', 2013.79, 2014, 30, 91, 'Blurred', '唱片架的两面', 38, 22, 32],
  ['classical-archivist', 2007.42, 2007, 37, 76, 'Gnossienne No. 3', '旧唱片的长期租客', 49, 8, 42],
  ['singles-chaser', 2024.48, 2024, 20, 20, 'Lego Ring', '冲浪耳朵', 1, 52, 15],
  ['edge-sparse', 2020 + 1 / 3, 2020, 24, 3, '采石', '《泥河》的选曲人', 5, 0, 6],
  ['edge-outdated-year', 2011.5, 2012, 30, 13, 'Blurred', '旧唱片的长期租客', 30, 0, 20],
] as const;

const pictographs = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\u20e3\ufe0f\u{e0020}-\u{e007f}]/u;
const methodology = /占比|按.*计算|覆盖率|阈值|平均明度|每首歌计一次|公式|得分|维度|画像|数据显示|这说明/;
const hanCount = (text: string) => text.match(/\p{Script=Han}/gu)?.length ?? 0;

it.each(cases)('verifies both sides, the verdict and every caption in %s',
  (id, meanYear, birthYear, listeningAge, rank, name, title, albums, current, focus) => {
    const { slides, portrait, identity, year } = reportFor(dataset(id));
    expect(portrait.age).toMatchObject({ birthYear, listeningAge, recordingAge: year - birthYear });
    expect(portrait.age.meanYear).toBeCloseTo(meanYear, 6);
    expect(portrait.sides).toMatchObject({ a: 1, b: rank });
    expect(portrait.tracks.find(song => song.rank === rank)?.name).toBe(name);
    expect(portrait.verdict).toMatchObject({ title, format: { hits: albums }, recency: { hits: current }, focus: { hits: focus } });
    expect(identity).toMatchObject({ label: title, subtitle: portrait.verdict.aside });
    expect(Object.keys(portrait.cues)).toEqual(slides);
    expect(JSON.stringify(portrait.cues['release-era'])).toContain(`${listeningAge} 岁`);
    expect(portrait.cues['release-era']?.reveal).toContain(`#${rank} ${name}`);
    expect(JSON.stringify(portrait.facts)).toContain(`平均发行年 ${birthYear} → 距 ${year} 年 ${year - birthYear} 年 + 18 = ${listeningAge} 岁`);
    expect(JSON.stringify([portrait.cues, portrait.facts, title, identity.subtitle])).not.toMatch(pictographs);
    for (const id of slides) {
      const chapter = portrait.cues[id]!;
      expect(chapter.line).toBeTruthy();
      expect(hanCount(chapter.line)).toBeLessThanOrEqual(18);
      expect(hanCount(chapter.proof ?? '')).toBeLessThanOrEqual(14);
      expect(JSON.stringify(chapter)).not.toMatch(methodology);
    }
  });

it('keeps the three personas distinct in every shared chapter', () => {
  const reports = cases.slice(0, 3).map(([id]) => reportFor(dataset(id)));
  for (const slide of reports[0].slides) {
    const lines = reports.flatMap(report => report.portrait.cues[slide]?.line ?? []);
    expect(new Set(lines).size, slide).toBe(lines.length);
  }
  const [curator, classical, singles] = reports;
  expect(curator.portrait.verdict.aside).toBe('最暗的那格，原来是《Blurred》。');
  expect(classical.portrait.verdict.aside).toBe('隔了 27 年，今天碰个面。');
  expect(singles.portrait.verdict.aside).toBe('第 20 名，接通了 2024。');
  expect(singles.portrait.age.peers).toHaveLength(15);
  expect(singles.slides).not.toContain('composers');
  expect(classical.portrait.cues.composers?.proof).toBe('8 + 6 + 3 = 17 首');
  expect(curator.genreMap.genres[0]).toMatchObject({ name: '氛围音乐', count: 16 });
  expect(curator.genreMap.genres.at(-1)).toMatchObject({ name: '其他', count: 31 });
  expect(curator.genreMap.headline).toContain('氛围音乐');
  expect(curator.portrait.cues['genre-map']?.line).toContain('各 6 首');
  expect(singles.portrait.cues['genre-map']?.line).toContain('20 比 20');
  expect(classical.portrait.cues['genre-map']?.line).toContain('原声全坐了');
});

it('uses the real chart length and the reported year', () => {
  const { portrait } = reportFor(dataset('edge-outdated-year'));
  expect(portrait.cues['top-song']?.line).toBe('40 首里，最短的排第一。');
  expect(JSON.stringify(portrait.cues)).not.toContain('100 首里');
  expect(portrait.cues['genre-map']?.line).toBe('唯一一首电子音乐，是第 13 名的《Blurred》。');
  expect(portrait.sides.match).toBe('nearest');
  expect(portrait.age.bMinusBirth).toBe(2);
});

it('removes whole emoji sequences while preserving ordinary text, digits and proper names', () => {
  const decoration = '\u{1f469}\u{1f3fd}\u200d\u{1f3a4}\u{1f1e8}\u{1f1f3}1\ufe0f\u20e3\u{1f3f4}\u{e0061}\u{e007f}\u2764\ufe0f';
  expect(sanitizeDisplayText(`  中文 ${decoration} 2026 A&B #5 *  `)).toBe('中文 2026 A&B #5 *');
  const data = dataset('edge-sparse');
  data.songs[0].name += decoration;
  const { portrait } = reportFor(data, {
    rowCount: 31, sourceFileName: `plays${decoration}.csv`, totalPlays: 36, totalMinutes: 50, skipRate: 0.25,
    longestStreakDays: 6, busiestDay: { date: '2026-05-01', minutes: 20, plays: 10 }, monthlyTop: [], hourlyDistribution: [],
  });
  expect(portrait.tracks[0].name).toEqual(data.songs[0].name);
  expect(JSON.stringify([portrait.cues, portrait.facts, portrait.verdict.title])).not.toMatch(pictographs);
  expect(JSON.stringify(portrait.facts)).toContain('36 次 · 50 分钟');
});

it('keeps rank order, skips duplicate ranks and ids, and never bridges missing colors or years', () => {
  const data = dataset('edge-sparse');
  const [a, b, c, d, e] = data.songs;
  a.artwork = { ...a.artwork, hasSourceBg: true, bgColor: '#000000' };
  b.artwork = { ...b.artwork, hasSourceBg: false, bgColor: '#ffffff' };
  c.artwork = { ...c.artwork, bgColor: '#ffffff' };
  d.artwork = { ...d.artwork, bgColor: '#808080' };
  e.rank = 7;
  e.artwork = { ...e.artwork, bgColor: '#000000' };
  b.releaseYear = 0;
  c.releaseYear = data.year;
  data.songs = [e, c, a, d, b, { ...b, id: 'duplicate-rank' }, { ...a, rank: 6 }];
  const { portrait, colorRibbon, summaryCounts } = reportFor(data);
  expect(summaryCounts.songs).toBe(5);
  expect(colorRibbon[1]).toMatchObject({ hasSourceBg: false, artworkUrl: b.artwork.url });
  expect(portrait.tracks.map(song => song.rank)).toEqual([1, 2, 3, 4, 7]);
  expect(portrait.light).toMatchObject({ validRanks: [1, 3, 4, 7], cut: [3, 4], uniqueDarkest: null, uniqueLightest: 3 });
  expect(portrait.light.signedDelta).toBeCloseTo(-127 / 255);
  expect(portrait.split.boundary).toBeNull();
  expect(portrait.age.birthYear).toBeNull();
  expect(portrait.sides).toMatchObject({ match: 'rank', b: 2, sideYearGap: null });
});

it('distinguishes the playback position from rank and crosses the hour strictly in milliseconds', () => {
  const data = dataset('edge-sparse');
  data.songs = data.songs.slice(0, 3);
  data.songs.forEach((song, i) => {
    song.rank = [2, 4, 8][i];
    song.durationInMillis = [1800000, 1800000, 499][i];
  });
  const { portrait } = reportFor(data);
  expect(portrait.sides.a).toBe(2);
  expect(portrait.mix).toEqual({
    ranks: [2, 4, 8], endMs: [1800000, 3600000, 3600499], totalSeconds: 3600,
    hourCrossIndex: 3, hourCrossRank: 8, shortest: 8, longest: 2,
  });
  expect(portrait.cues['top-songs']).toMatchObject({ line: '放到第 3 首，跨过一小时。', proof: '原榜第 8 名 · 60:00' });
  data.songs[2].durationInMillis = 0;
  expect(reportFor(data).portrait.mix).toMatchObject({ endMs: null, totalSeconds: null, hourCrossRank: null });
});

it('uses canonical album and performer names, preserves the original spelling and filters the overlap base', () => {
  const data = dataset();
  const [a, b, c] = data.songs;
  a.artistName = 'Ａ   B';
  a.albumName = ' LP  1 ';
  a.albumId = 'unrelated';
  data.albums[0].artistName = 'a b';
  data.albums[0].name = 'lp 1';
  data.artists[0].name = 'a b';
  b.artistName = ' a B ';
  b.albumName = '';
  c.albumId = data.albums[0].id;
  c.albumName = 'Other';
  const { portrait } = reportFor(data);
  expect(portrait.lead).toMatchObject({ tripleFirst: true, nextArtistRank: 2 });
  expect(portrait.tracks[0].artistName).toBe('Ａ   B');
  expect(portrait.overlap.eligible).toHaveLength(49);
  expect(portrait.overlap.hits).toContain(1);
  expect(portrait.overlap.misses).toContain(3);
  expect(portrait.overlap.eligible).not.toContain(2);
});

it('excludes the same recording, clamps age, and respects minimum year and artist coverage', () => {
  const data = dataset();
  data.songs = data.songs.slice(0, 20);
  data.songs.forEach((song, i) => {
    song.releaseYear = i < 12 ? 1901 : i % 2 ? 1900 : 2027;
    if (i >= 16) song.artistName = ' ';
  });
  data.songs[1].isrc = data.songs[0].isrc;
  const { portrait } = reportFor(data);
  expect(portrait.sides).toMatchObject({ b: 3, match: 'same' });
  expect(portrait.age).toMatchObject({ listeningAge: 88, recordingAge: 125 });
  expect(portrait.age.peers).toHaveLength(10);
  expect(portrait.verdict.archetypeKey).not.toBeNull();
  data.songs[15].artistName = 'Unknown Artist';
  expect(reportFor(data).portrait.verdict.archetypeKey).toBeNull();
  data.songs[11].releaseYear = 1900;
  expect(reportFor(data).portrait.age.birthYear).toBeNull();
});

it('requires enough comparable songs for a short album chart and never assigns a title without albums', () => {
  const data = dataset();
  data.albums = data.albums.slice(0, 8);
  data.songs.slice(0, 10).forEach(song => song.albumName = '');
  expect(reportFor(data).portrait.verdict.archetypeKey).not.toBeNull();
  data.songs[10].albumName = '';
  expect(reportFor(data).portrait.verdict).toMatchObject({ format: { base: 39, reason: 'partial' }, archetypeKey: null });
  data.albums = [];
  expect(reportFor(data).portrait.verdict).toMatchObject({ format: { base: 0, reason: 'missing' }, archetypeKey: null });
});

it('uses the first concrete genre and counts exactly forty percent as classical', () => {
  const data = dataset();
  data.songs = data.songs.slice(0, 10);
  data.songs.forEach((song, i) => song.genreNames = ['Music', '音乐', i < 4 ? 'Opera' : 'Jazz', '古典']);
  expect(reportFor(data).portrait.isClassical).toBe(true);
  data.songs[0].genreNames = ['Music'];
  const { portrait } = reportFor(data);
  expect(portrait.isClassical).toBe(false);
  expect(portrait.territories.unknown).toEqual([1]);
});

it('omits unsupported chapters, uses actual ranks and lets callers request individual cues', () => {
  const data = dataset('edge-sparse');
  data.albums = [];
  data.songs.forEach(song => {
    song.composerName = '未知';
    song.genreNames = ['Music', '音乐', 'Jazz'];
  });
  const { slides, portrait } = reportFor(data);
  expect(slides).toEqual(['color-ribbon', 'top-song', 'top-songs', 'release-era', 'new-vs-old', 'identity', 'share-poster']);
  expect(portrait.verdict.archetypeKey).toBeNull();
  expect(Object.keys(buildPortrait(data, ['identity']).cues)).toEqual(['identity']);
  data.songs = [data.songs[3]];
  expect(reportFor(data)).toMatchObject({
    slides: ['top-song', 'share-poster'], portrait: { sides: { a: 4, b: null, match: 'solo' } },
  });
});

describe('preview metering', () => {
  function mockBrowser(fail: 'cors' | 'all' | 'none') {
    const plays: string[] = [];
    const meter = { fftSize: 0, connect: vi.fn(), getFloatTimeDomainData: vi.fn((samples: Float32Array) => samples.fill(-0.5)) };
    const parameter = {
      setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn(),
    };
    const node = {
      gain: parameter, frequency: parameter, Q: parameter, delayTime: parameter, detune: parameter,
      connect: vi.fn(), start: vi.fn(), stop: vi.fn(),
    };
    class Context {
      currentTime = 0;
      createAnalyser = () => meter;
      createMediaElementSource = () => node;
      createGain = () => node;
      createDelay = () => node;
      createBiquadFilter = () => node;
      createOscillator = () => node;
      close = async () => undefined;
    }
    class Audio extends EventTarget {
      crossOrigin = '';
      currentTime = 0;
      pause = vi.fn();
      removeAttribute = vi.fn();
      load = vi.fn();
      async play() {
        plays.push(this.crossOrigin);
        if (fail === 'all' || (fail === 'cors' && this.crossOrigin)) throw new Error('Unavailable');
      }
    }
    vi.useFakeTimers();
    vi.stubGlobal('window', { AudioContext: Context, Audio });
    const player = createPreviewPlayer();
    const snapshots: PreviewPlayerSnapshot[] = [];
    player.subscribe(state => snapshots.push(state));
    return { player, plays, meter, latest: () => snapshots.at(-1)! };
  }

  it('samples live audio and demo synth at 20 Hz and clears the meter on pause, stop and destroy', async () => {
    const { player, latest, meter } = mockBrowser('none');
    try {
      const demo = reportFor(dataset()).topSong;
      const live = { ...demo, id: 'live', previewUrl: 'preview', source: 'apple-music' } as const;
      await player.toggle(live);
      vi.advanceTimersByTime(49);
      expect(latest().amplitude).toBe(0);
      vi.advanceTimersByTime(1);
      expect(meter.fftSize).toBe(256);
      expect(latest()).toMatchObject({ mode: 'audio', amplitude: 0.175 });
      await player.toggle(live);
      expect(latest()).toMatchObject({ amplitude: 0, isPlaying: false });
      await player.toggle(demo);
      vi.advanceTimersByTime(100);
      expect(latest().mode).toBe('synth');
      expect(latest().amplitude).toBeGreaterThan(0.175);
      player.stop();
      expect(latest().amplitude).toBe(0);
      await player.toggle(live);
      vi.advanceTimersByTime(50);
      player.destroy();
      expect(latest().amplitude).toBe(0);
    } finally {
      player.destroy();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it.each(['cors', 'all'] as const)('retries native playback without synthesizing missing or failed live previews (%s)', async fail => {
    const { player, latest, plays } = mockBrowser(fail);
    try {
      const live = reportFor({ ...dataset(), source: 'apple-music' }).topSong;
      await player.toggle(live);
      expect(latest().mode).toBe('idle');
      await player.toggle(reportFor(dataset()).topSong, { allowSynth: false });
      expect(latest().mode).toBe('idle');
      await player.toggle({ ...live, previewUrl: 'preview' });
      vi.advanceTimersByTime(100);
      expect(plays).toEqual(['anonymous', '']);
      expect(latest()).toMatchObject({ mode: fail === 'cors' ? 'audio' : 'idle', amplitude: 0 });
    } finally {
      player.destroy();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
