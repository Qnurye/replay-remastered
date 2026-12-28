import { describe, expect, it, vi } from 'vitest';
import { buildReportState } from '../analytics';
import { normalizeMusicSummaryResponse } from '../api/apple-music';
import { createPreviewPlayer } from '../audio/preview-player';
import { sanitizeDisplayText } from '../copy/zh';
import { loadDemoScenario } from '../demo/datasets';
import { chineseComposerName, resolveEffectiveYear } from '../composition-era';
import { buildPortrait } from '../portrait';
import { LOCALE_LIST } from '../i18n';
import { listenerNotes } from '../i18n/listener-notes';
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
  ['curator-2026', 2013.79, 2014, 30, 91, 'Looped', '让我想想先放哪首', 38, 22, 32],
  ['classical-archivist', 1939.36, 1939, 105, 63, 'Piano Sonata No. 8 in B-Flat Major, Op. 84: II. Andante sognando', '先看是谁演奏的', 49, 8, 42],
  ['singles-chaser', 2024.48, 2024, 20, 20, 'Lego Ring', '就等巡演了', 1, 52, 15],
  ['edge-sparse', 2020 + 1 / 3, 2020, 24, 3, '采石', '新建播放列表', 5, 0, 6],
  ['edge-outdated-year', 2011.5, 2012, 30, 13, 'Looped', '拆成单曲听总觉得亏了', 30, 0, 20],
] as const;

const pictographs = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200D\u20E3\uFE0E\uFE0F\u{e0020}-\u{e007f}]/u;
const methodology = /占比|按.*计算|覆盖率|阈值|平均明度|每首歌计一次|公式|得分|维度|画像|数据显示|这说明/;
const slop = /关灯|开灯|头名|装得下|谱子另算|按发行年算|落款|台前演绎|幕后署名|这回没来|碰个面|→/;
const hanCount = (text: string) => text.match(/\p{Script=Han}/gu)?.length ?? 0;

it.each(cases)('verifies both sides, the verdict and every caption in %s',
  (id, meanYear, birthYear, listeningAge, rank, name, title, albums, current, focus) => {
    const { slides, portrait, identity, year } = reportFor(dataset(id));
    const basis = id === 'classical-archivist' ? 'composition' : 'release';
    expect(portrait.age).toMatchObject({ birthYear, listeningAge, recordingAge: year - birthYear, basis });
    expect(portrait.age.meanYear).toBeCloseTo(meanYear, 6);
    expect(portrait.sides).toMatchObject({ a: 1, b: rank });
    expect(portrait.tracks.find(song => song.rank === rank)?.name).toBe(name);
    expect(portrait.verdict).toMatchObject({ title, format: { hits: albums }, recency: { hits: current }, focus: { hits: focus } });
    expect(identity).toMatchObject({ label: title, subtitle: portrait.verdict.aside });
    expect(Object.keys(portrait.cues)).toEqual(slides);
    expect(JSON.stringify(portrait.cues['release-era'])).toContain(`${listeningAge} 岁`);
    expect(portrait.cues['release-era']?.reveal).toContain(`年度单曲第 ${rank} 名《${name}》`);
    const formula = basis === 'composition'
      ? `经典作品创作年代与其余录音年份均值 ${birthYear} 年计算，距 ${year} 年 ${year - birthYear} 年，加 18 得 ${listeningAge} 岁`
      : `平均发行年 ${birthYear}，距 ${year} 年 ${year - birthYear} 年，加 18 得 ${listeningAge} 岁`;
    expect(JSON.stringify(portrait.facts)).toContain(formula);
    expect(JSON.stringify([portrait.cues, portrait.facts, title, identity.subtitle])).not.toMatch(pictographs);
    expect(JSON.stringify([portrait.cues, portrait.facts, identity.subtitle])).not.toMatch(slop);
    for (const id of slides) {
      const chapter = portrait.cues[id]!;
      expect(chapter.line).toBeTruthy();
      expect(hanCount(chapter.line)).toBeLessThanOrEqual(26);
      expect(hanCount(chapter.proof ?? '')).toBeLessThanOrEqual(id === 'identity' ? 30 : 16);
      expect(JSON.stringify(chapter)).not.toMatch(methodology);
    }
  });

it('keeps the three personas distinct in every shared chapter', () => {
  const reports = cases.slice(0, 3).map(([id]) => reportFor(dataset(id)));
  for (const slide of reports[0].slides) {
    const lines = reports.flatMap(report => report.portrait.cues[slide]?.line ?? []);
    expect(new Set(lines).size, slide).toBe(lines.length);
  }
  for (const { slides, portrait } of reports) {
    expect(slides.slice(-6)).toEqual(['genre-map', 'genre-seasons', 'year-pulse', 'listening-clock', 'identity', 'share-poster']);
    expect(portrait.cues['year-pulse']).toBeDefined();
  }
  const [curator, classical, singles] = reports;
  expect(curator.portrait.cues['year-pulse']?.line).toBe('你在 7 月听歌最久');
  expect(classical.portrait.cues['year-pulse']?.line).toBe('你在 1 月听歌最久');
  expect(singles.portrait.cues['year-pulse']?.line).toBe('你在 11 月听歌最久');
  expect(curator.portrait.facts.find(section => section.title === '延伸官方接口')?.rows).toEqual([
    { label: '月度汇总', value: '12 个月' },
    { label: '上年榜单对比', value: '4 位艺人、18 首单曲连续两年上榜' },
    { label: '单曲喜欢标记', value: '喜欢 38 首 不喜欢 0 首' },
    { label: '资料库收录状态', value: '前 100 首中已收录 76 首' },
    { label: '近期常听', value: '4 首' },
  ]);
  expect(curator.identity.subtitle).toBe('推荐算法大概已经放弃给我分类了。');
  expect(classical.identity.subtitle).toBe('不知道巴赫自己听会更喜欢谁的版本。');
  expect(singles.identity.subtitle).toBe('刚发出来就这么抓耳朵，明年得什么歌才压得住它？');
  expect(curator.portrait.cues.identity?.proof).toBe('榜单里有 13 种曲风，最多的一种也只有 16 首。');
  expect(classical.portrait.cues.identity?.proof).toBe('你最常听的 100 首歌里，有 83 首是古典音乐。');
  expect(singles.portrait.cues.identity?.proof).toBe('上榜的 100 首歌里，52 首发行于 2026 年。');
  expect(reports.map(report => report.portrait.verdict.fact)).toEqual([
    '榜单里有 13 种曲风，最多的一种也只有 16 首。',
    '巴赫有 17 首上榜，由 3 组艺人演奏。',
    '上榜的 100 首歌里，52 首发行于 2026 年。',
  ]);
  expect(singles.portrait.age.peers).toHaveLength(15);
  expect(singles.slides).not.toContain('composers');
  expect(classical.portrait.cues.composers).toMatchObject({
    line: '不管谁在演奏或演唱，有 17 首歌的作曲人都是 Johann Sebastian Bach。',
    proof: '3 组演奏，共 17 首',
  });
  expect(classical.portrait.credits[0].albums.map(album => album.albumName)).toEqual([
    'Bach: The Goldberg Variations, BWV 988 (1981 Recording)',
    'Hilary Hahn Plays Bach: Violin Sonatas Nos. 1 & 2, Partita No. 1',
    'Six Evolutions - Bach: Cello Suites',
  ]);
  expect(classical.portrait.age.effectiveYears[1]).toEqual({ year: 1741, source: 'composition', workLabel: 'BWV 988' });
  expect(classical.portrait.age.effectiveYears[2]).toEqual({ year: 2004, source: 'release' });
  expect(classical.portrait.cues['release-era']).toMatchObject({
    line: '按作品写成年代算，你的音乐年龄已经有 105 岁。', proof: '作品平均年代约 1939 年',
  });
  expect(curator.portrait.cues['color-ribbon']).toMatchObject({
    line: '今年 100 张封面冷暖明暗都有，深色的最多，有 52 张。', proof: '深色 52 张，浅色 29 张',
  });
  expect(curator.genreMap.genres[0]).toMatchObject({ name: '氛围音乐', count: 16 });
  expect(curator.genreMap.genres.at(-1)).toMatchObject({ name: '其他', count: 31 });
  expect(curator.genreMap.headline).toContain('氛围音乐');
  expect(curator.portrait.cues['genre-map']).toMatchObject({
    line: '「氛围音乐」和「摇滚」是你榜上曲目最多的两种流派。', proof: '氛围音乐 16 首，摇滚 14 首',
  });
  expect(curator.portrait.cues['artists-albums']?.line).toBe('年度前 50 首单曲里，这两张专辑各占了 6 首。');
  expect(curator.portrait.cues['top-songs']).toMatchObject({
    line: '《20210310》7:31，可以循环《Feather》3 次。', proof: '#3 7:31 对比 #1 2:22',
  });
  expect(curator.portrait.cues['new-vs-old']).toMatchObject({
    line: '今年榜单里 2026 年新歌占 22%（22 首）。', proof: '第 2 名起出现 2026 年新歌',
  });
  expect(classical.portrait.cues['genre-map']?.line).toBe('榜上曲目最多的是「古典音乐」，占了上榜歌曲的 83%。');
  expect(classical.portrait.cues['top-song']?.line).toBe('年度单曲、专辑、艺人三个榜的第一名，全都是 Glenn Gould。');
  expect(singles.portrait.cues['top-songs']).toMatchObject({ line: '前十首都是干脆的短曲，没有一首超过 5 分钟。', proof: '十首连播 35:52' });
  expect(singles.portrait.cues['artists-albums']).toMatchObject({
    line: '年度前 50 首单曲里，只有 1 首来自你的年度前十专辑。', proof: '单曲 #46《Afterimage》',
  });
});

it.each(LOCALE_LIST)('keeps the interpretation separate from the chart evidence in $value', ({ value }) => {
  for (const [scenario, figures] of [
    ['curator-2026', [13, 16]],
    ['classical-archivist', [100, 83]],
    ['singles-chaser', [100, 52, 2026]],
  ] as const) {
    const portrait = buildPortrait(dataset(scenario), undefined, undefined, value);
    const { aside, evidence, fact } = portrait.verdict;
    expect(portrait.cues.identity?.proof).toBe(evidence);
    expect(fact).toMatch(/\d/);
    expect(fact).not.toBe(aside);
    expect(fact).not.toMatch(/[{}]|undefined|NaN/);
    for (const figure of figures) expect(evidence).toContain(String(figure));
    expect(aside).toBeTruthy();
    expect(aside).not.toEqual(evidence);
    expect(aside + evidence).not.toMatch(/[{}]|undefined|NaN/);
  }
});

it('recomputes the supporting numbers and distinguishes missing release dates', () => {
  const data = dataset('singles-chaser');
  const newSong = data.songs.find(song => song.releaseYear === data.year)!;
  newSong.releaseYear = 0;
  expect(buildPortrait(data, undefined, undefined, 'zh').cues.identity?.proof).toBe('能查到发行年份的有 99 首，其中 51 首发行于 2026 年。');
  newSong.releaseYear = data.year - 1;
  expect(buildPortrait(data, undefined, undefined, 'zh').cues.identity?.proof).toBe('上榜的 100 首歌里，51 首发行于 2026 年。');
});

it('finds different details for two listeners with the same title', () => {
  const classical = reportFor(dataset('classical-archivist'));
  const regular = reportFor(dataset('edge-outdated-year'));
  expect(regular.identity.label).not.toBe(classical.identity.label);
  expect(regular.identity.subtitle).toBe('怎么往下翻老是《丑奴儿》的封面？');
  expect(regular.portrait.verdict.example).toMatchObject({ label: '丑奴儿', value: '5 首' });
  expect(regular.portrait.overlap.eligible).toHaveLength(40);
  const other = dataset('classical-archivist');
  for (const song of other.songs) {
    song.composerName = song.composerName === 'Johann Sebastian Bach' ? 'Claude Debussy' : undefined;
  }
  expect(reportFor(other).identity.label).toBe(classical.identity.label);
  expect(reportFor(other).identity.subtitle).toBe('不知道德彪西自己听会更喜欢谁的版本。');
  expect(reportFor(other).portrait.verdict.example?.value).toContain('17 首');
  for (const song of other.songs) {
    if (song.artistName !== 'Glenn Gould') song.composerName = undefined;
  }
  expect(reportFor(other).identity.subtitle).toBe('翻到熟曲子，我还是先看是哪版录音。');
  expect(reportFor(other).portrait.verdict.fact).toBe('你最常听的 100 首歌里，有 83 首是古典音乐。');
});

it('bases the shuffle line on distinct ranked genres, never track titles or missing genres', () => {
  const data = dataset();
  const first = data.songs.find(song => song.rank === 1)!;
  for (const name of ['🎵', '{title}', '未命名曲目', 'Unknown Track', 'Long album title '.repeat(4)]) {
    first.name = name;
    expect(reportFor(data).identity.subtitle).toBe(listenerNotes.zh.shuffle(13));
  }
  first.genreNames = ['New genre'];
  expect(reportFor(data).portrait.verdict.evidence).toContain('14 种曲风');
  first.genreNames = [];
  expect(reportFor(data).portrait.verdict.evidence).toContain('13 种曲风');
});

it('only describes an artist spanning releases when they have both old and new songs', () => {
  const data = dataset('singles-chaser');
  for (const song of data.songs) {
    if (song.rank <= 40) {
      song.artistName = '杨乃文';
      song.releaseYear = data.year;
    }
  }
  const first = reportFor(data);
  expect(first.identity.subtitle).toBe(listenerNotes.zh.newLeader('Northbound', first.portrait.split.current.length));
  const older = data.songs.find(song => song.rank === 10)!;
  older.releaseYear = data.year - 1;
  expect(reportFor(data).identity.subtitle).toBe(listenerNotes.zh.newLeader('Northbound', first.portrait.split.current.length - 1));
  older.releaseYear = data.year - 8;
  const mixed = reportFor(data);
  expect(mixed.identity.subtitle).toBe('希望等杨乃文下次发新歌的时候，我还在听以前的歌。');
  expect(mixed.portrait.verdict.example).toMatchObject({ label: '#1, #10', value: '2026, 2018' });
});

it('withholds a portrait when the sample is too small', () => {
  const report = reportFor(dataset('edge-sparse'));
  expect(report.portrait.verdict.archetypeKey).toBeNull();
});

describe('recording and catalog portraits', () => {
  it.each([
    ['curator-2026', 'commmons', 'JP', '日本', 26],
    ['classical-archivist', 'Deutsche Grammophon', 'DE', '德国', 35],
    ['singles-chaser', 'Atlantic Records', 'US', '美国', 49],
  ] as const)('preserves catalog fields and annual facts for %s', (id, label, code, name, count) => {
    const scenario = loadDemoScenario(id);
    if (scenario.kind !== 'dataset') throw new Error(id);
    const { dataset: data, rawResponse } = scenario;
    const { craft, facts } = buildPortrait(data);
    const parsed = normalizeMusicSummaryResponse(rawResponse, data);
    const normalized = buildPortrait(parsed).craft;
    expect(normalized.labels).toEqual(craft.labels);
    expect(normalized.audioQuality).toEqual(craft.audioQuality);
    expect(normalized.classicalWorks).toEqual(craft.classicalWorks);
    expect(craft.labels).toHaveLength(5);
    expect(craft.labels[0].name).toBe(label);
    expect(craft.origins).toHaveLength(6);
    expect(craft.origins[0]).toEqual({ code, name, count, share: count / 100 });
    expect(craft.audioQuality.trackedCount).toBe(data.songs.length);
    expect(craft.audioQuality.losslessCount).toBeGreaterThanOrEqual(craft.audioQuality.hiResCount);
    expect(craft.audioQuality.hiResCount).toBeGreaterThan(0);
    expect(craft.audioQuality.atmosCount).toBeGreaterThan(0);
    expect(craft.audioQuality.digitalMasterCount).toBeGreaterThan(0);
    expect(craft.multiYear.map(item => item.year)).toEqual([2024, 2025, 2026]);
    expect(craft.multiYear[1].topArtistName).toBe(data.extended?.previousYear?.topArtistName);
    expect(craft.multiYear[2]).toMatchObject({
      topSongName: data.songs[0].name, topArtistName: data.artists[0].name, songCount: data.songs.length,
    });
    const rows = facts.find(section => section.title === '唱片与录音')!.rows;
    expect(rows[0].value).toContain(label);
    expect(rows[1].value).toContain(name);
    expect(rows[2].value).toContain(craft.audioQuality.hiResCount + '%');
    expect(rows[3].value).toContain(craft.audioQuality.atmosCount + '%');
    expect(JSON.stringify(rows)).not.toContain('·');
  });

  it('groups movements across performers and keeps complete work lengths', () => {
    const data = dataset('classical-archivist');
    expect(data.songs[0]).toMatchObject({ movementName: 'Variation 1', movementNumber: 2, movementCount: 32 });
    expect(data.songs[0].isrc).toMatch(/^US/);
    const { classicalWorks } = buildPortrait(data).craft;
    expect(classicalWorks).toHaveLength(4);
    expect(classicalWorks[0]).toEqual({
      workName: 'Goldberg Variations, BWV 988', composerName: 'Johann Sebastian Bach',
      ranks: [1, 4, 5, 8, 13, 16, 28, 39], totalMovements: 32,
    });
    expect(classicalWorks[2]).toMatchObject({ workName: 'Gaspard de la nuit', totalMovements: 3 });
    expect(classicalWorks[3]).toMatchObject({ workName: 'Préludes, Book 1', totalMovements: 12 });
    data.songs[0].movementCount = 2;
    data.songs[3].workName = '  ＧOLDBERG  variations, BWV 988 ';
    expect(buildPortrait(data).craft.classicalWorks).toEqual(classicalWorks);
  });

  it('deduplicates label covers, counts valid prefixes and separates audio traits from master and rating flags', () => {
    const data = dataset('edge-sparse');
    data.albums[0].recordLabel = '  Label  ';
    data.albums[1].recordLabel = '  ';
    data.songs[0].albumId = undefined;
    data.songs.forEach((song, i) => {
      song.isrc = ['NZ123', 'NZ345', 'XY567', 'de123', '1US', ''][i];
      song.audioTraits = [['hi-res-lossless'], ['spatial', 'atmos'], ['lossless', 'hi-res-lossless'], []][i];
      song.isAppleDigitalMaster = i === 5;
      song.contentRating = i === 4 ? 'explicit' : 'clean';
    });
    const { craft } = buildPortrait(data);
    expect(craft.labels).toEqual([{ name: 'Label', count: 4, artworks: [data.albums[0].artwork.url] }]);
    expect(craft.origins).toEqual([
      { code: 'NZ', name: '新西兰', count: 2, share: 2 / 3 }, { code: 'XY', name: 'XY', count: 1, share: 1 / 3 },
    ]);
    expect(craft.audioQuality).toEqual({
      trackedCount: 4, losslessCount: 2, hiResCount: 2, atmosCount: 1, digitalMasterCount: 1, explicitCount: 1,
    });
  });

  it('sorts years and caps additions without mutating source arrays', () => {
    const data = dataset();
    const extended = data.extended!;
    extended.multiYear!.reverse();
    extended.recentlyAdded = [...extended.recentRotation, ...extended.recentRotation];
    const { craft } = buildPortrait(data);
    expect(craft.multiYear.map(item => item.year)).toEqual([2024, 2025, 2026]);
    expect(extended.multiYear![0].year).toBe(2026);
    expect(craft.recentlyAdded).toEqual(extended.recentlyAdded.slice(0, 6));
    expect(extended.recentlyAdded).toHaveLength(8);
  });
});

function removeCatalogSignals(data: ReplayDataset) {
  for (const album of data.albums) delete album.recordLabel;
  for (const song of data.songs) {
    delete song.isrc;
    delete song.audioTraits;
  }
}

describe('year pulse', () => {
  it('shows listening history on a single track and never opens a page just for catalog metadata', () => {
    const data = dataset('edge-sparse');
    data.songs = data.songs.slice(0, 1);
    expect(reportFor(data).slides).toEqual(['top-song', 'year-pulse', 'listening-clock', 'share-poster']);
    delete data.insights;
    data.songs[0].audioTraits = ['hi-res-lossless'];
    data.songs[0].isrc = 'JPABC2600001';
    data.albums[0].recordLabel = '4AD';
    data.extended = {
      monthly: [], recentRotation: [], songSignals: {}, libraryAvailable: true, ratingsAvailable: true,
      multiYear: [{ year: 2026, songCount: 1, averageYear: null }, { year: 2023, songCount: 5, averageYear: 2010 }],
    };
    expect(reportFor(data).slides).toEqual(['top-song', 'share-poster']);
  });

  it.each(['edge-empty', 'edge-sparse', 'edge-outdated-year'] as const)('omits unsupported data in %s', id => {
    const data = dataset(id);
    const portrait = buildPortrait(data);
    expect(portrait.pulse).toEqual({
      available: false, monthly: [], previousYear: null, recentRotation: [],
      signals: {
        ratingsAvailable: false, libraryAvailable: false, lovedRanks: [], dislikedRanks: [], inLibraryRanks: [],
        highestUnlovedRank: null, highestOutsideLibraryRank: null,
      },
    });
    expect(portrait.facts.some(section => section.title === '延伸官方接口')).toBe(false);
    if (data.songs.length) expect(reportFor(data).slides).toContain('year-pulse');
    delete data.insights;
    expect(buildPortrait(data).cues['year-pulse']).toBeUndefined();
    if (data.songs.length) expect(reportFor(data).slides).not.toContain('year-pulse');
  });

  it('matches prior songs by id or canonical title and artist, preserving current rank and spelling', () => {
    const data = dataset();
    const [first, second, third] = data.songs;
    third.name = ' Ｎight  Train ';
    third.artistName = 'Ａ   Band';
    data.artists[0].name = 'Ａ   Band';
    data.extended = {
      monthly: [], songSignals: {}, ratingsAvailable: false, libraryAvailable: false, recentRotation: [],
      previousYear: {
        year: 2025, topSongIds: [first.id], topSongKeys: ['night train::a band'], topAlbumKeys: [],
        topArtistNames: ['a band', data.artists[2].name, data.artists[10].name],
      },
    };
    const [, newArtist, returning] = data.artists;
    data.artists.reverse();
    data.songs.reverse();
    const { pulse } = buildPortrait(data);
    expect(pulse.available).toBe(true);
    expect(pulse.previousYear).toEqual({
      year: 2025, returningSongRanks: [first.rank, third.rank], highestNewSongRank: second.rank,
      returningArtists: ['Ａ   Band', returning.name], highestNewArtist: newArtist.name,
    });
    data.extended.previousYear!.topArtistNames = data.artists.map(artist => artist.name);
    data.extended.previousYear!.topSongIds = data.songs.map(song => song.id);
    expect(buildPortrait(data).pulse.previousYear).toMatchObject({ highestNewArtist: null, highestNewSongRank: null });
  });

  it('sorts usable months without mutating the source and needs two for a standalone slide', () => {
    const data = dataset('classical-archivist');
    delete data.insights;
    const { monthly } = data.extended!;
    data.extended = {
      monthly: [{ month: 13, topSong: monthly[0].topSong }, { month: 2 }, { month: 8, topArtist: monthly[7].topArtist }],
      songSignals: {}, ratingsAvailable: false, libraryAvailable: false, recentRotation: [],
    };
    expect(buildPortrait(data).cues['year-pulse']).toBeUndefined();
    data.extended.monthly.push({ month: 1, topSong: monthly[0].topSong });
    expect(buildPortrait(data).cues['year-pulse']).toBeUndefined();
    data.extended.monthly.push({ month: 3, topArtist: monthly[2].topArtist });
    const { pulse, cues, facts } = buildPortrait(data);
    expect(pulse.monthly.map(item => item.month)).toEqual([1, 3, 8]);
    expect(data.extended.monthly.map(item => item.month)).toEqual([13, 2, 8, 1, 3]);
    expect(cues['year-pulse']?.line).toBe('每月榜首');
    expect(facts.at(-1)?.rows).toEqual([{ label: '月度汇总', value: '3 个月' }]);
    data.extended.monthly = monthly;
    expect(buildPortrait(data).cues['year-pulse']?.line).toBe('每月榜首');
  });

  it('keeps ratings and library coverage independent from monthly listening', () => {
    const data = dataset();
    data.songs = data.songs.slice(0, 10);
    delete data.insights;
    const [first, second, third] = data.songs;
    const extended = data.extended!;
    extended.songSignals = {
      [first.id]: { rating: -1, inLibrary: true },
      [second.id]: { rating: 1, inLibrary: true },
      [third.id]: { rating: 1 },
    };
    extended.monthly = [];
    delete extended.previousYear;
    const { pulse, cues } = buildPortrait(data);
    expect(pulse.signals).toEqual({
      ratingsAvailable: true, libraryAvailable: true, lovedRanks: [2, 3], dislikedRanks: [1], inLibraryRanks: [1, 2],
      highestUnlovedRank: 1, highestOutsideLibraryRank: 3,
    });
    expect(cues['year-pulse']).toBeUndefined();
    extended.ratingsAvailable = false;
    extended.songSignals = Object.fromEntries(data.songs.map(song => [song.id, { inLibrary: true }]));
    const full = buildPortrait(data);
    expect(full.pulse.signals).toMatchObject({ highestUnlovedRank: null, highestOutsideLibraryRank: null });
    expect(full.cues['year-pulse']).toBeUndefined();
  });

  it('keeps recent rotation outside the year pulse', () => {
    const data = dataset('singles-chaser');
    delete data.insights;
    const recent = data.extended!.recentRotation;
    data.extended = {
      monthly: [], songSignals: {}, ratingsAvailable: false, libraryAvailable: false,
      recentRotation: [...recent, ...dataset().extended!.recentRotation],
    };
    const { pulse, cues } = buildPortrait(data);
    expect(pulse.recentRotation).toEqual(data.extended.recentRotation.slice(0, 6));
    expect(cues['year-pulse']).toBeUndefined();
  });
});

it('uses the real chart length and the reported year', () => {
  const { portrait } = reportFor(dataset('edge-outdated-year'));
  expect(portrait.cues['top-song']).toMatchObject({ line: '今年前 40 首单曲里，时长最短的一首反而听得最多。', proof: '单曲时长 2:22' });
  expect(JSON.stringify(portrait.cues)).not.toContain('100 首');
  expect(portrait.cues['genre-map']?.line).toBe('榜上曲目最多的是「摇滚」，共有 11 首上榜。');
  expect(portrait.cues['color-ribbon']).toMatchObject({ line: '十张里有 6 张封面偏暗。', proof: '深色 23 张，浅色 12 张' });
  expect(portrait.cues['new-vs-old']).toMatchObject({
    line: '你今年听的歌里，最新的发行于 2023 年，和最早的相隔 41 年。', proof: '最新 #3（2023），最老 #20（1982）',
  });
  expect(portrait.split).toMatchObject({ current: [], newestRank: 3, oldestRank: 20, yearSpan: 41 });
  expect(portrait.sides.match).toBe('nearest');
  expect(portrait.age.bMinusBirth).toBe(2);
});

it('gives a Glenn Gould Goldberg listener a composition-era age well past a hundred', () => {
  const data = dataset();
  const template = data.songs[0];
  const goldberg = 'Bach: Goldberg Variations, BWV 988 (1955 & 1981 Recordings)';
  const goldbergRanks = [...Array.from({ length: 24 }, (_, i) => i + 1), 26, 27, 28, 29];
  data.songs = Array.from({ length: 100 }, (_, index) => {
    const rank = index + 1;
    const base = { ...template, rank, id: `gould-${rank}`, isrc: `ISRC${rank}`, durationInMillis: 120000 + rank * 1000 };
    if (goldbergRanks.includes(rank)) {
      return {
        ...base, name: `Goldberg Variations, BWV 988: Variation ${rank}`, artistName: 'Glenn Gould', albumName: goldberg,
        composerName: 'Johann Sebastian Bach', releaseYear: 1982, genreNames: ['古典音乐'],
      };
    }
    if (rank === 25) {
      return {
        ...base, name: 'God Bless Me', artistName: 'Beijing Wall', albumName: 'Chinese Rock',
        composerName: 'Beijing Wall', releaseYear: 1994, genreNames: ['Chinese Rock'],
      };
    }
    if (rank < 50) {
      return {
        ...base, name: `Cello Suite No. 1 in G Major, BWV 1007: Movement ${rank}`, artistName: 'Yo-Yo Ma',
        albumName: 'Bach: Cello Suites', composerName: 'Johann Sebastian Bach', releaseYear: 2018, genreNames: ['古典音乐'],
      };
    }
    if (rank < 70) {
      return {
        ...base, name: `Nocturne No. ${rank}`, artistName: 'Maurizio Pollini', albumName: 'Chopin: Nocturnes',
        composerName: 'Frédéric Chopin', releaseYear: 2005, genreNames: ['古典音乐'],
      };
    }
    return {
      ...base, name: `Modern Piece ${rank}`, artistName: `Modern Artist ${rank % 7}`, albumName: `Modern Album ${rank % 5}`,
      composerName: `Modern Artist ${rank % 7}`, releaseYear: 2000 + (rank % 26), genreNames: ['流行'],
    };
  });
  const [topAlbum] = [...data.albums].sort((a, b) => a.rank - b.rank);
  topAlbum.name = goldberg;
  topAlbum.artistName = 'Glenn Gould';
  const [topArtist] = [...data.artists].sort((a, b) => a.rank - b.rank);
  topArtist.name = 'Glenn Gould';
  const { portrait, slides } = reportFor(data);
  const newest = Math.max(...data.songs.map(song => song.releaseYear));
  expect(portrait.split.current).toHaveLength(0);
  expect(portrait.age.basis).toBe('composition');
  expect(portrait.age.compositionMatchedCount).toBe(68);
  expect(portrait.age.effectiveYears[1]).toEqual({ year: 1741, source: 'composition', workLabel: 'BWV 988' });
  expect(portrait.age.effectiveYears[30]).toMatchObject({ year: 1720, source: 'composition' });
  expect(portrait.age.effectiveYears[25]).toEqual({ year: 1994, source: 'release' });
  expect(portrait.age.listeningAge).toBeGreaterThanOrEqual(150);
  expect(slides).toContain('new-vs-old');
  const { cues, verdict } = portrait;
  expect(cues['release-era']?.line).not.toMatch(/谱子另算|按发行年算/);
  expect(cues['release-era']?.line).toContain(`${portrait.age.listeningAge} 岁`);
  expect(cues['top-song']?.line).toContain('单曲、专辑、艺人');
  expect(cues['top-song']?.line).not.toContain('头名');
  expect(cues['artists-albums']?.line).toContain('前 50 首单曲');
  expect(cues['new-vs-old']?.line).not.toContain('没来');
  expect(cues['new-vs-old']?.line).toContain(`${newest} 年`);
  expect(cues.composers?.line).not.toMatch(/落款|台前/);
  expect(cues['color-ribbon']?.line).not.toMatch(/关灯|开灯/);
  expect(cues['top-songs']?.line).not.toContain('装得下');
  expect(verdict.aside).not.toContain('碰个面');
  expect(JSON.stringify([cues, portrait.facts, verdict.aside])).not.toMatch(slop);
});

it('localizes only a full composer credit, even when a name follows punctuation', () => {
  expect(chineseComposerName('J. S. Bach')).toBe('巴赫');
  expect(chineseComposerName('Bach')).toBe('巴赫');
  expect(chineseComposerName('/Bach')).toBeUndefined();
  expect(chineseComposerName('Offenbach')).toBeUndefined();
});

it('reads composition years from catalog numbers and titles, recording years from titles, and leaves modern composers alone', () => {
  const data = dataset('edge-sparse');
  const year = data.year;
  const song = (overrides: Partial<ReplayDataset['songs'][number]>) => ({ ...data.songs[0], composerName: undefined, ...overrides });
  const cases: Array<[Partial<ReplayDataset['songs'][number]>, ReturnType<typeof resolveEffectiveYear>]> = [
    [{ name: 'Prelude in C Major, BWV 846', releaseYear: 2015 }, { year: 1722, source: 'composition', workLabel: 'BWV 846' }],
    [{ name: 'BWV 988', releaseYear: 2015 }, { year: 1741, source: 'composition', workLabel: 'BWV 988' }],
    [{ name: 'Offenbach: XBWV 988, CD 960, Pop. 9', releaseYear: 2015 }, { year: 2015, source: 'release' }],
    [{ name: 'Encore / Bach: Aria', releaseYear: 2015 }, { year: 1725, source: 'composition', workLabel: 'Johann Sebastian Bach' }],
    [{ name: 'Brandenburg Concerto No. 3', composerName: 'J. S. Bach', releaseYear: 2015 }, { year: 1721, source: 'composition', workLabel: 'BWV 1046–1051' }],
    [{ name: 'String Quartet No. 14 in D Minor, D. 810', releaseYear: 1990 }, { year: 1824, source: 'composition', workLabel: 'D. 810' }],
    [{ name: 'Death and the Maiden', releaseYear: 2002 }, { year: 1824, source: 'composition', workLabel: 'D. 810' }],
    [{ name: '死神与少女', releaseYear: 2008 }, { year: 1824, source: 'composition', workLabel: 'D. 810' }],
    [{ name: 'String Quintet in C Major, D. 956', composerName: 'Franz Schubert', releaseYear: 1995 }, { year: 1828, source: 'composition', workLabel: 'D. 956' }],
    [{ name: 'Piano Sonata in B-Flat Major, D. 960', releaseYear: 1988 }, { year: 1828, source: 'composition', workLabel: 'D. 960' }],
    [{ name: 'Winterreise, D. 911: I. Gute Nacht', releaseYear: 1992 }, { year: 1827, source: 'composition', workLabel: 'D. 911' }],
    [{ name: 'Piano Sonata No. 32 in C Minor, Op. 111', composerName: 'Ludwig van Beethoven', releaseYear: 2012 }, { year: 1822, source: 'composition', workLabel: 'Op. 111' }],
    [{ name: 'Piano Sonata No. 14 in C-Sharp Minor, Op. 27 No. 2', composerName: 'Ludwig van Beethoven', releaseYear: 2012 }, { year: 1801, source: 'composition', workLabel: 'Op. 27' }],
    [{ name: 'Nocturne in E-Flat Major, Op. 9 No. 2', composerName: 'Frédéric Chopin', releaseYear: 2006 }, { year: 1832, source: 'composition', workLabel: 'Op. 9' }],
    [{ name: 'Carnaval, Op. 9', composerName: 'Robert Schumann', releaseYear: 2006 }, { year: 1840, source: 'composition', workLabel: 'Robert Schumann' }],
    [{ name: 'Gymnopédie No. 1', releaseYear: 2009 }, { year: 1890, source: 'composition', workLabel: 'Erik Satie' }],
    [{ name: 'Clair de lune', composerName: 'Claude Debussy', releaseYear: 2017 }, { year: 1890, source: 'composition', workLabel: 'Suite bergamasque' }],
    [{ name: 'Für Elise', composerName: 'Ludwig van Beethoven', releaseYear: 2019 }, { year: 1808, source: 'composition', workLabel: 'Ludwig van Beethoven' }],
    [{ name: 'Rameau: Les Cyclopes', albumName: 'Debussy · Rameau', composerName: 'Jean-Philippe Rameau', releaseYear: 2020 }, { year: 2020, source: 'release' }],
    [{ name: 'Bachata', composerName: '坂本龍一', releaseYear: 1998 }, { year: 1998, source: 'release' }],
    [{ name: 'Merry Christmas Mr. Lawrence', composerName: 'Ryuichi Sakamoto', releaseYear: 1983 }, { year: 1983, source: 'release' }],
    [{ name: 'On the Nature of Daylight', composerName: 'Max Richter', releaseYear: 2004 }, { year: 2004, source: 'release' }],
    [{ name: 'Kind of Blue (1959 Recording)', releaseYear: 1997 }, { year: 1959, source: 'recording-title' }],
    [{ name: 'Song [1969 Remaster]', releaseYear: 2009 }, { year: 1969, source: 'recording-title' }],
    [{ name: 'Song (1955 & 1981)', releaseYear: 1982 }, { year: 1982, source: 'release' }],
    [{ name: 'Song (1955/1981)', releaseYear: 1982 }, { year: 1982, source: 'release' }],
    [{ name: 'Song (11969, take 1955)', releaseYear: 1982 }, { year: 1955, source: 'recording-title' }],
    [{ name: 'Untitled', releaseYear: 0 }, null],
  ];
  for (const [overrides, expected] of cases) expect(resolveEffectiveYear(song(overrides), year), overrides.name).toEqual(expected);
});

it('computes composition-year span across Bach BWV 988, Schubert D. 810, and a 2026 track', () => {
  const data = dataset('edge-sparse');
  const template = data.songs[0];
  data.year = 2026;
  data.songs = [
    {
      ...template,
      rank: 1,
      id: 'bach-bwv-988',
      name: 'Goldberg Variations, BWV 988: Aria',
      artistName: 'Glenn Gould',
      albumName: 'Bach: The Goldberg Variations, BWV 988',
      composerName: 'Johann Sebastian Bach',
      releaseYear: 1956,
      genreNames: ['古典音乐'],
    },
    {
      ...template,
      rank: 2,
      id: 'schubert-d-810',
      name: 'String Quartet No. 14 in D Minor, D. 810 "Death and the Maiden": I. Allegro',
      artistName: 'Takács Quartet',
      albumName: 'Schubert: String Quartet No. 14, D. 810',
      composerName: 'Franz Schubert',
      releaseYear: 2006,
      genreNames: ['古典音乐'],
    },
    {
      ...template,
      rank: 3,
      id: 'modern-2026',
      name: 'Glass Horizon',
      artistName: 'Modern Ensemble',
      albumName: 'Glass Horizon',
      composerName: 'Modern Ensemble',
      releaseYear: 2026,
      genreNames: ['流行'],
    },
  ];
  const { portrait } = reportFor(data);
  expect(portrait.age.effectiveYears[1]).toEqual({ year: 1741, source: 'composition', workLabel: 'BWV 988' });
  expect(portrait.age.effectiveYears[2]).toEqual({ year: 1824, source: 'composition', workLabel: 'D. 810' });
  expect(portrait.age.effectiveYears[3]).toEqual({ year: 2026, source: 'release' });
  expect(portrait.split.oldestRank).toBe(1);
  expect(portrait.split.newestRank).toBe(3);
  expect(portrait.split.yearSpan).toBe(285);
});

it('summarizes the whole-year cover palette instead of a neighbor contrast', () => {
  const data = dataset('edge-sparse');
  const paint = (colors: string[]) => data.songs.forEach((song, i) => song.artwork = { ...song.artwork, hasSourceBg: true, bgColor: colors[i] });
  paint(['#808080', '#777777', '#999999', '#202020', '#f0f0f0', '#c03030']);
  expect(reportFor(data).portrait.light).toMatchObject({ mutedCount: 5, paletteMood: 'muted' });
  expect(reportFor(data).portrait.cues['color-ribbon']).toMatchObject({
    line: '今年 6 张封面很克制，超过一半都是黑白和低饱和灰调。', proof: '低饱和 5 张，共 6 张',
  });
  paint(['#102030', '#301010', '#103010', '#202060', '#e0c0a0', '#601020']);
  expect(reportFor(data).portrait.light).toMatchObject({ darkCount: 5, lightCount: 1, paletteMood: 'dark' });
  paint(['#f0e0d0', '#d0f0e0', '#e0e0f8', '#f8f0c0', '#ffd0d0', '#303030']);
  expect(reportFor(data).portrait.light).toMatchObject({ lightCount: 5, paletteMood: 'light' });
  paint(['#c04020', '#d06030', '#b02040', '#c08020', '#2040c0', '#808080']);
  expect(reportFor(data).portrait.light).toMatchObject({ warmCount: 4, coolCount: 1, paletteMood: 'warm' });
  expect(reportFor(data).portrait.cues['color-ribbon']?.line).toBe('今年最常听的封面里，暖色调占了上风。');
  paint(['#2040c0', '#3060d0', '#2080b0', '#4050c0', '#c04020', '#808080']);
  expect(reportFor(data).portrait.light).toMatchObject({ coolCount: 4, warmCount: 1, paletteMood: 'cool' });
});

it('removes whole emoji sequences while preserving ordinary text, digits and proper names', () => {
  const decoration = '\u{1f469}\u{1f3fd}\u200d\u{1f3a4}\u{1f1e8}\u{1f1f3}1\ufe0f\u20e3\u{1f3f4}\u{e0061}\u{e007f}\u2764\ufe0f';
  expect(sanitizeDisplayText(`  中文 ${decoration} 2026 A&B #5 *  `)).toBe('中文 2026 A&B #5 *');
  const data = dataset('edge-sparse');
  data.songs[0].name += decoration;
  const { portrait } = reportFor(data, {
    firstPlayDate: '2026-05-01', lastPlayDate: '2026-05-31', activeDays: 21, recordKind: 'plays',
    timedPlays: 36, playsWithSkipData: 36,
    rowCount: 31, sourceFileName: `plays${decoration}.csv`, totalPlays: 36, totalMinutes: 50, skipRate: 0.25,
    longestStreakDays: 6, busiestDay: { date: '2026-05-01', minutes: 20, plays: 10 }, monthlyTop: [],
  });
  expect(portrait.tracks[0].name).toEqual(data.songs[0].name);
  expect(JSON.stringify([portrait.cues, portrait.facts, portrait.verdict.title])).not.toMatch(pictographs);
  expect(JSON.stringify(portrait.facts)).toContain('36 次 50 分钟');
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
  expect(colorRibbon.find(stop => stop.ranks.includes(b.rank))?.hasSourceBg).toBe(true);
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
    hourCrossIndex: 3, hourCrossRank: 8, shortest: 8, longest: 2, shortestFitsInLongest: 3607,
  });
  const [long, , short] = data.songs;
  expect(portrait.cues['top-songs']).toMatchObject({
    line: `《${long.name}》30:00，可以循环《${short.name}》3607 次。`, proof: '#2 30:00 对比 #8 0:00',
  });
  long.name = 'A song title longer than twenty-four characters';
  const line = reportFor(data).portrait.cues['top-songs']?.line ?? '';
  expect(line).toBe(`《${long.name}》30:00，可以循环《${short.name}》3607 次。`);
  expect(hanCount(line)).toBeLessThanOrEqual(26);
  data.songs[2].durationInMillis = 1000000;
  expect(reportFor(data).portrait.cues['top-songs']).toMatchObject({
    line: '前 3 首连着听超过一小时，第 3 首刚好跨过 60 分钟。', proof: '3 首连播 76:40',
  });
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
  expect(portrait.age).toMatchObject({ listeningAge: 95, recordingAge: 125, basis: 'release', compositionMatchedCount: 0 });
  expect(JSON.stringify(portrait.facts)).toContain('加 18 得 143 岁，记为 95 岁');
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
  removeCatalogSignals(data);
  delete data.insights;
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
    const plays: { src: string; crossOrigin: string; muted: boolean }[] = [];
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
      createGain = () => ({ ...node, gain: { ...parameter, value: 1 } });
      createDelay = () => node;
      createBiquadFilter = () => node;
      createOscillator = () => node;
      close = async () => undefined;
    }
    class Audio extends EventTarget {
      crossOrigin = '';
      muted = false;
      src = '';
      currentTime = 0;
      pause = vi.fn();
      removeAttribute = vi.fn();
      load = vi.fn();
      async play() {
        plays.push({ src: this.src, crossOrigin: this.crossOrigin, muted: this.muted });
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
      const output = meter.connect.mock.calls[0][0];
      expect(output.gain.value).toBe(0);
      await player.toggleSound(live);
      expect(output.gain.value).toBe(1);
      await player.toggleSound(live);
      expect(output.gain.value).toBe(0);
      await player.toggle(live);
      expect(latest()).toMatchObject({ amplitude: 0, isPlaying: false });
      await player.toggle(demo);
      vi.advanceTimersByTime(100);
      expect(latest().mode).toBe('synth');
      expect(meter.connect.mock.calls[1][0].gain.value).toBe(0);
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
      expect(plays).toEqual(['anonymous', ''].map(crossOrigin => ({ src: 'preview', crossOrigin, muted: true })));
      expect(latest()).toMatchObject({ mode: fail === 'cors' ? 'audio' : 'idle', amplitude: 0 });
    } finally {
      player.destroy();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('keeps the latest mute and selection when a pending preview retries without metering', async () => {
    const { player, latest, plays } = mockBrowser('cors');
    try {
      const [first, second] = reportFor({ ...dataset(), source: 'apple-music' }).topSongs;
      const target = { ...second, previewUrl: 'selected' };
      const loading = player.toggleSound({ ...first, previewUrl: 'old' });
      const switching = player.follow(target);
      await player.toggleSound(target);
      await Promise.all([loading, switching]);
      expect(plays).toEqual([
        { src: 'old', crossOrigin: 'anonymous', muted: false },
        { src: 'selected', crossOrigin: 'anonymous', muted: false },
        { src: 'selected', crossOrigin: '', muted: true },
      ]);
      expect(latest()).toMatchObject({ activeSongId: target.id, muted: true, isPlaying: true });
    } finally {
      player.destroy();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
