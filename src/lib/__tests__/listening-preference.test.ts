import { expect, it } from 'vitest';
import { buildReplayReport } from '../analytics';
import { loadDemoScenario } from '../demo/datasets';
import { genreDesign } from '../genre-design';
import { LOCALE_LIST, t } from '../i18n';
import { summarizeFacts } from '../i18n/facts-summary';
import { genreLabels } from '../i18n/listener-notes';
import { listenerTitles } from '../i18n/listener-titles';
import { posterEdition } from '../poster/edition';
import { computePosterLayout, posterSilhouette } from '../poster/render-poster';

function chart() {
  const demo = loadDemoScenario('singles-chaser');
  if (demo.kind !== 'dataset') throw new Error('No sample');
  const data = structuredClone(demo.dataset);
  data.source = 'apple-music';
  for (const song of data.songs) {
    song.releaseYear = data.year - 1;
    song.genreNames = [];
  }
  return data;
}

it.each([
  ['classical', '古典音樂', 'programme'],
  ['rock', '摇滚', 'vinyl'],
  ['hipHop', 'Hip-Hop/Rap', 'modern'],
  ['electronic', '電子音樂', 'modern'],
  ['dance', 'Dance', 'modern'],
  ['metal', 'Metal', 'modern'],
  ['jazz', 'ジャズ', 'vinyl'],
  ['pop', 'Pop', 'modern'],
  ['alternative', 'Alternative', 'vinyl'],
  ['reggae', 'Reggae', 'vinyl'],
  ['blues', 'Blues', 'vinyl'],
  ['latin', 'Latin', 'vinyl'],
  ['soul', 'Soul', 'vinyl'],
  ['rnb', 'R&B/Soul', 'vinyl'],
  ['folk', '民謠', 'vinyl'],
  ['country', 'Country', 'vinyl'],
  ['ambient', 'Ambient', 'vinyl'],
  ['soundtrack', '原声音乐', 'vinyl'],
] as const)('keeps the %s title on the portrait and only the genre on either poster in every language', (key, genre, edition) => {
  const data = chart();
  data.songs.forEach((song, i) => {
    song.genreNames = ['Music', '音乐', i < 54 ? genre : 'World', 'Jazz'];
  });
  for (const { value: locale } of LOCALE_LIST) {
    const report = buildReplayReport(data, undefined, locale);
    const { verdict, cues } = report.portrait;
    expect(verdict.preference).toBe(key);
    expect(report.identity.label).toBe(listenerTitles[locale][key]);
    expect(verdict.evidence).toContain('54');
    expect(verdict.evidence).toContain(genreLabels[locale][key]);
    expect(summarizeFacts(report, 'identity', locale).paragraphs.join('')).toContain(verdict.evidence);
    expect(cues.identity?.line).toBe(verdict.title);
    expect(cues['share-poster']?.proof).toBeNull();
    expect(posterEdition(report)).toBe(edition);
    const design = genreDesign(verdict)!;
    for (const side of ['a-front', 'b-front'] as const) {
      const { description } = posterSilhouette(report, side, locale, null);
      expect(description).toContain(design.name);
      expect(description).not.toContain(verdict.title);
    }
  }
});

it('groups aliases across locales and counts each song only once', () => {
  const data = chart();
  const aliases = ['Hip-Hop/Rap', '饒舌', '嘻哈/说唱', '힙합', 'Rap'];
  data.songs.forEach((song, i) => {
    song.genreNames = i < 50 ? [aliases[i % aliases.length], 'Rap'] : [];
  });
  data.songs.push({ ...data.songs[0], id: 'repeated-rank' });
  for (const { value } of LOCALE_LIST) {
    const report = buildReplayReport(data, undefined, value);
    expect(report.portrait.verdict).toMatchObject({
      preference: 'hipHop', title: listenerTitles[value].hipHop, evidence: expect.stringContaining('50'),
    });
    expect(report.portrait.tracks).toHaveLength(100);
  }
});

it('uses neither the first nor last genre to break a tie, even with recent pop', () => {
  const data = chart();
  for (const [a, b] of [['Pop', 'Rock'], ['Rock', 'Pop']]) {
    data.songs.forEach((song, i) => song.genreNames = [i < 50 ? a : b]);
    expect(buildReplayReport(data).portrait.verdict.preference).toBe('artists');
  }
});

it('counts only reliable old releases, relative to the chart year', () => {
  const data = chart();
  data.year = 2024;
  data.songs.forEach((song, i) => song.releaseYear = i < 49 ? 2014 : 2023);
  for (const year of [0, 1900, 2025, 2015, 2023]) {
    data.songs[49].releaseYear = year;
    expect(buildReplayReport(data).portrait.verdict.preference).not.toBe('older');
  }
  data.songs[49].releaseYear = 2014;
  const { verdict } = buildReplayReport(data).portrait;
  expect(verdict.preference).toBe('older');
  expect(verdict.evidence).toContain('50');
  expect(verdict.aside).toBe('前奏一响，没有一首肯报年纪。');
  expect(verdict.summary).toBe('真羡慕最早听到它们的人。');
});

it('uses the reporting year and distinguishes new releases from new recordings of classical music', () => {
  const data = chart();
  data.songs.forEach((song, i) => song.releaseYear = i < 34 ? data.year : data.year - 1);
  expect(buildReplayReport(data).portrait.verdict.preference).not.toBe('fresh');
  data.songs[34].releaseYear = data.year;
  const fresh = buildReplayReport(data);
  expect(fresh.portrait.verdict.preference).toBe('fresh');
  expect(fresh.portrait.verdict.summary).toBe('看到新歌就先加进来，好不好听再说。');
  expect(posterEdition(fresh)).toBe('modern');
  data.songs.forEach(song => song.genreNames = ['Classical']);
  const classical = buildReplayReport(data);
  expect(classical.portrait.verdict.preference).toBe('classical');
  expect(posterEdition(classical)).toBe('programme');
});

it('requires both breadth and coverage before describing mixed tastes', () => {
  const data = chart();
  const tags = ['Rock', 'Jazz', 'Folk', 'Dance', 'Classical', 'Country'];
  data.songs.forEach((song, i) => song.genreNames = i < 79 ? [tags[i % 6]] : []);
  expect(buildReplayReport(data).portrait.verdict.preference).not.toBe('mixed');
  data.songs[79].genreNames = ['Country'];
  expect(buildReplayReport(data).portrait.verdict).toMatchObject({
    preference: 'mixed', summary: '连我自己都好奇下一首会放什么。',
  });
  data.songs.forEach((song, i) => song.genreNames = [i < 26 ? 'Rock' : tags[1 + i % 5]]);
  expect(buildReplayReport(data).portrait.verdict.preference).not.toBe('mixed');
});

it('handles untranslatable genre names without quoting raw tags on personal posters', () => {
  const data = chart();
  data.songs.forEach((song, i) => song.genreNames = [`私人分類${i % 8}`]);
  const report = buildReplayReport(data, undefined, 'en');
  expect(report.portrait.verdict).toMatchObject({ preference: 'mixed', evidence: expect.stringContaining('8') });
  const labels = computePosterLayout(report, 'a-front', 'en').blocks.filter(b => b.kind === 'text');
  expect(JSON.stringify(labels)).not.toContain('私人');
});

it('keeps music tastes independent of age and identifies repeated artists without inventing a genre', () => {
  const data = chart();
  data.songs.forEach((song, i) => song.artistName = i < 40 ? 'Artist' : `Artist ${i}`);
  const report = buildReplayReport(data);
  expect(report.portrait.verdict.preference).toBe('favorites');
  expect(report.portrait.verdict.summary).toBe('那几位一出新唱片，我还没听就想说好听。');
  const edition = posterEdition(report);
  report.portrait.age.listeningAge = 19;
  expect(posterEdition(report)).toBe(edition);
  report.portrait.age.listeningAge = 93;
  expect(posterEdition(report)).toBe(edition);
});

it('uses a neutral line when artist or release information is incomplete', () => {
  const data = chart();
  data.songs.forEach(song => song.releaseYear = 0);
  const report = buildReplayReport(data, undefined, 'zh');
  expect(report.portrait.verdict).toMatchObject({
    preference: null, title: '新建播放列表', aside: '我不想被定义。', fact: t('coverage.partial', undefined, 'zh'),
  });
});

it('does not describe five regular artists on charts with only one', () => {
  const data = chart();
  data.songs.forEach(song => song.artistName = 'Only Artist');
  expect(buildReplayReport(data, undefined, 'zh').portrait.verdict).toMatchObject({
    preference: 'favorites', aside: '声音一对味就点进去看是谁。', evidence: '100 首歌，1 组艺人。',
  });
});

it.each(LOCALE_LIST)('keeps short charts neutral in $value and never uses track names for the title', ({ value }) => {
  const data = chart();
  data.songs = data.songs.slice(0, 19);
  data.songs.forEach(song => song.genreNames = ['Jazz']);
  data.songs[0].name = 'Private favorite';
  const report = buildReplayReport(data, undefined, value);
  expect(report.portrait.verdict).toMatchObject({
    preference: null, archetypeKey: null, title: t('poster.personalTitle', undefined, value),
  });
  const gap = t('coverage.trackGap', { count: 19, n: 1 }, value);
  expect(report.identity.subtitle).toBe(value === 'zh' ? '口味的事改天再说。' : gap);
  expect(summarizeFacts(report, 'identity', value).paragraphs.join('')).toContain(gap);
  expect(report.portrait.verdict.fact).toBe(value === 'zh' ? gap : '');
  expect(report.identity.label).not.toContain('Private');
  expect(posterSilhouette(report, 'a-front', value, null).description).not.toContain(report.identity.label);
});
