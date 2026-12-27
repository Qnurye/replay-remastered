import { describe, expect, it } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { buildSlidePalette, contrastRatio } from '../../color';
import { loadDemoScenario } from '../../demo/datasets';
import { formatNumber, LOCALE_LIST } from '../../i18n';
import { genreLabels, listenerNotes } from '../../i18n/listener-notes';
import { listenerTitles } from '../../i18n/listener-titles';
import { identityTracks } from '../../report-tracks';
import { APP_TITLE, POSTER_ADDRESS } from '../../season';
import type { DemoScenarioId } from '../../types';
import { posterEdition } from '../edition';
import { computePosterLayout, posterSides, posterSilhouette } from '../render-poster';

function dataset(id: DemoScenarioId) {
  const demo = loadDemoScenario(id);
  if (demo.kind !== 'dataset') throw new Error(id);
  return structuredClone(demo.dataset);
}

function popChart(recent: number, genre: string, pop: number, dated = 100) {
  const data = dataset('singles-chaser');
  for (const [i, song] of data.songs.entries()) {
    song.genreNames = [i < pop ? genre : 'Rock'];
    song.releaseYear = i >= dated ? 0 : data.year - (i < recent ? 2 : 28);
  }
  return data;
}

describe.each([
  ['curator-2026', 'gatefold'],
  ['classical-archivist', 'programme'],
  ['singles-chaser', 'modern'],
  ['edge-outdated-year', 'vinyl'],
] as const)('%s artwork', (id, edition) => {
  it('uses the selected record theme on both the loading preview and the poster', () => {
    const report = buildReplayReport(dataset(id));
    const { a, b, canFlip } = posterSides(report);
    expect(canFlip).toBe(true);
    for (const [variant, track] of [['a-front', a], ['b-front', b!]] as const) {
      for (const bgColor of ['#000000', '#ffffff', '#cc3740', '#0c6456', '#8f34bb', '#191fed', '#ffbb22']) {
        track.artwork = { ...track.artwork, bgColor };
        const { palette } = computePosterLayout(report, variant);
        expect(palette).toEqual(buildSlidePalette(track.artwork));
        expect(posterSilhouette(report, variant, 'zh', null).palette).toEqual(palette);
        expect(palette.contrastPrimary).toBeGreaterThanOrEqual(4.5);
        expect(palette.contrastSecondary).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('sets the listening total and age in upright type', () => {
    const report = buildReplayReport(dataset(id));
    const { blocks } = computePosterLayout(report);
    const texts = blocks.filter(block => block.kind === 'text');
    const numbers = texts.filter(block => [formatNumber(report.insights!.totalMinutes), `${report.analysis.age.listeningAge} 岁`].includes(block.text));
    expect(numbers).toHaveLength(2);
    expect(texts.some(block => /^#\d+/.test(block.text))).toBe(false);
    for (const { style } of numbers) {
      expect(style.family).not.toContain('Replay Imprint');
      expect(style.weight).not.toMatch(/italic|oblique/);
    }
  });

  it('keeps one top-left wordmark and a continuous two-tone address clear of other content', () => {
    const report = buildReplayReport(dataset(id));
    for (const side of ['a-front', 'b-front'] as const) {
      const { blocks, palette } = computePosterLayout(report, side);
      const labels = blocks.filter(block => block.kind === 'text');
      expect(labels.filter(label => label.text === APP_TITLE)).toMatchObject([
        { x: 72, y: 72, align: 'left', style: edition === 'modern' ? { weight: '900', size: 54 } : { weight: 'italic', size: 46 } },
      ]);
      expect(labels.some(label => label.y < 150 && label.text === String(report.year))).toBe(false);
      const [prefix, address] = labels.slice(-2);
      expect(prefix).toMatchObject({ text: 'https://', x: 72, width: 8 * 24 * 0.6 });
      expect(address).toMatchObject({ text: POSTER_ADDRESS, x: prefix.x + prefix.width });
      for (const label of [prefix, address]) {
        expect(label).toMatchObject({ y: 1808, align: 'left', style: { size: 24, family: expect.stringContaining('Mono') } });
        expect(label.color).toMatch(/^#[a-f0-9]{6}$/);
      }
      const contrast = (color: string) => contrastRatio(palette.bg, color);
      expect(contrast(prefix.color)).toBeGreaterThan(1);
      expect(contrast(prefix.color)).toBeLessThan(contrast(address.color));
      expect(contrast(address.color)).toBeLessThan(contrast(palette.textPrimary));
      for (const label of labels) {
        const collisions = blocks.filter(other => other !== label
          && label.x < other.x + other.width && label.x + label.width > other.x
          && label.y < other.y + other.height && label.y + label.height > other.y);
        expect(collisions, label.text).toEqual([]);
      }
    }
  });

  it('uses the same layout for both sides and keeps chart data private in all languages', () => {
    const data = dataset(id);
    data.source = 'apple-music';
    for (const { value } of LOCALE_LIST) {
      const report = buildReplayReport(data, undefined, value);
      const { a, b } = posterSides(report);
      a.name = b!.name = 'Private track';
      a.artistName = b!.artistName = 'Private artist';
      const layout = (side: 'a-front' | 'b-front') => computePosterLayout(report, side, value);
      const front = layout('a-front');
      const back = layout('b-front');
      expect(front.edition).toBe(edition);
      expect(back.edition).toBe(edition);
      for (const page of [front, back]) {
        const text = page.blocks.filter(block => block.kind === 'text').map(block => block.text);
        expect(text.join(' ')).not.toMatch(/Private|undefined|NaN/);
        if (id === 'classical-archivist' && value === 'zh') {
          expect(text.join(' ')).not.toContain('指挥吸气');
        } else {
          expect(text).toContain(report.portrait.verdict.title);
        }
        expect(text.at(-1)).toBe('replay.qnury.es/26');
        const covers = page.blocks.filter(block => block.kind === 'cover');
        expect(covers.map(block => block.sleeve.side)).toEqual(page === front ? ['A', 'B'] : ['B', 'A']);
        for (const block of page.blocks) {
          expect(Math.min(block.x, block.y)).toBeGreaterThanOrEqual(72);
          expect(block.y + block.height).toBeLessThanOrEqual(1848);
          expect(block.x + block.width).toBeLessThanOrEqual(block.kind === 'album' ? 1008 : 824);
        }
      }
      expect(back.blocks.filter(b => b.kind === 'album')).toEqual(front.blocks.filter(b => b.kind === 'album'));
    }
  });

  it('reserves the right column only for albums that load', () => {
    const report = buildReplayReport(dataset(id));
    const layout = computePosterLayout(report);
    const empty = computePosterLayout(report, 'b-front', 'zh', null, new Map());
    expect(empty.edition).toBe(layout.edition);
    expect(empty.blocks.some(b => b.kind === 'album')).toBe(false);
    const front = (page: typeof layout) => page.blocks.find(b => b.kind === 'cover')!;
    expect(front(empty).width).toBeGreaterThan(front(layout).width);
    expect(front(empty).x).toBeGreaterThan(front(layout).x);
  });
});

it('gives the modern edition a large, tightly tracked headline below the lifted sleeves', () => {
  const report = buildReplayReport(dataset('singles-chaser'));
  const { blocks } = computePosterLayout(report);
  const [cover, inset] = blocks.filter(block => block.kind === 'cover');
  const labels = blocks.filter(block => block.kind === 'text');
  const title = labels.find(block => block.text === report.portrait.verdict.title)!;
  expect(cover.y).toBeLessThan(220);
  expect(inset.y + inset.height).toBeLessThan(title.y);
  expect(title.style.size).toBeGreaterThan(120);
  for (const label of [labels[0], title, labels.find(block => block.text === formatNumber(report.insights!.totalMinutes))!]) {
    expect(label.style.weight).toBe('900');
    expect(label.style.tracking).toBeLessThan(0);
  }
});

it.each(['流行音乐', '流行樂', '華語流行', '粤语流行', 'K-Pop', 'J-Pop', 'Mandopop', 'Indie Pop', 'ポップ', '팝'])('recognizes recent %s even with no releases this year', genre => {
  for (const locale of ['zh', 'en'] as const) {
    const data = popChart(75, genre, 40);
    data.songs.slice(70).forEach(song => song.genreNames = ['Jazz']);
    const report = buildReplayReport(data, undefined, locale);
    expect(report.portrait.split.current).toHaveLength(0);
    expect(posterEdition(report)).toBe('modern');
    expect(report.portrait.verdict.preference).toBe('pop');
    expect(report.portrait.verdict.title).toBe(report.identity.label);
    expect(report.portrait.verdict.evidence).toContain(listenerNotes[locale].genre(40, 100, genreLabels[locale].pop));
    expect(report.portrait.verdict.example).toMatchObject({ label: 'Northbound', detail: 'Hollow Pines' });
    if (locale === 'zh') {
      expect(report.identity.subtitle).toBe('只够听一首的话，就《Northbound》吧。');
    } else {
      expect(report.identity.subtitle).toContain('Northbound');
      expect(report.identity.subtitle).toContain('Hollow Pines');
    }
    const text = computePosterLayout(report, 'a-front', locale).blocks.flatMap(block => block.kind === 'text' ? [block.text] : []);
    expect(text).toContain(report.identity.label);
  }
});

it.each(LOCALE_LIST)('gives recent pop albums a consistent title in $value without changing release counts', ({ value: locale }) => {
  const data = dataset('curator-2026');
  for (const song of data.songs) {
    song.genreNames = ['Music', 'Pop'];
    song.releaseYear = data.year - 1;
  }
  const report = buildReplayReport(data, undefined, locale);
  const { verdict, split } = report.portrait;
  expect(split.current).toHaveLength(0);
  expect(verdict.archetypeKey).toBe('album-archival-open');
  expect(verdict.title).toBe(listenerTitles[locale].pop);
  expect(verdict.evidence).toBe(listenerNotes[locale].genre(100, 100, genreLabels[locale].pop));
  expect(verdict.example?.label).toBe('坂本龍一');
  expect(identityTracks(report).a).toMatchObject({ name: '20210310', artistName: '坂本龍一' });
  if (locale === 'zh') {
    expect(report.identity.subtitle).toBe('坂本龍一你是不是住这儿了。');
  } else {
    expect(report.identity.subtitle).toContain('坂本龍一');
    expect(report.identity.subtitle).toContain('20210310');
  }
  const copy = computePosterLayout(report, 'b-front', locale).blocks.flatMap(block => block.kind === 'text' ? [block.text] : []);
  expect(copy).toContain(verdict.title);
});

it('distinguishes a pop back catalogue from recent listening with reliable metadata', () => {
  for (const data of [popChart(74, 'Pop', 100), popChart(100, 'Pop', 39), popChart(100, 'Pop', 100, 59)]) {
    expect(posterEdition(buildReplayReport(data))).toBe('vinyl');
  }
  expect(posterEdition(buildReplayReport(popChart(45, 'Pop', 100, 60)))).toBe('modern');
});

it('centres a single sleeve when both sides are on the same album', () => {
  const report = buildReplayReport(dataset('curator-2026'));
  const { a, b } = posterSides(report);
  b!.albumId = a.albumId = 'shared';
  const { blocks } = computePosterLayout(report, 'b-front', 'zh');
  const covers = blocks.filter(block => block.kind === 'cover');
  expect(covers).toHaveLength(1);
  expect(covers[0].x + covers[0].width / 2).toBe((72 + 824) / 2);
  const labels = blocks.filter(block => block.kind === 'text').map(block => block.text);
  expect(labels.join(' ')).not.toMatch(/#01|#91/);
  expect(labels).not.toContain('A');
  expect(labels).not.toContain('B');
});

it('keeps the programme for a new recording of classical works', () => {
  const data = dataset('classical-archivist');
  data.songs.forEach(song => song.releaseYear = data.year);
  const report = buildReplayReport(data);
  expect(report.portrait.split.stance).toBe('fresh');
  expect(posterEdition(report)).toBe('programme');
});
