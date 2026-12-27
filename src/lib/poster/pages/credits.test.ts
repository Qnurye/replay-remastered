import { expect, it } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import { LOCALE_LIST, loadReportMessages } from '../../i18n';
import { creditLine } from '../../i18n/credit-line';
import { capturePage } from '../compose-page';
import type { TextBlock } from '../layout';
import { setText } from '../print';
import { composerPoster } from './composers';
import { genrePoster } from './genres';

const demo = loadDemoScenario('classical-archivist');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const report = buildReplayReport(demo.dataset);
const footerTop = 1808;

function measure() {
  const ctx = {
    font: '',
    measureText(value: string) {
      const size = Number(/(\d+)px/.exec(this.font)?.[1]);
      return { width: [...value].reduce((sum, char) => sum + size * (char.charCodeAt(0) < 0x3000 ? 0.56 : 1), 0) };
    },
  };
  return ctx as unknown as CanvasRenderingContext2D;
}

const textIn = (blocks: ReturnType<typeof capturePage>['blocks']) =>
  blocks.filter((block): block is TextBlock => block.kind === 'text');

it.each(LOCALE_LIST)('prints the whole credit sentence between the name and covers in $value', async ({ value: locale }) => {
  await loadReportMessages(locale);
  const [song] = report.topSongs;
  const stats = creditLine(118, 100, locale);
  const { blocks } = capturePage({ report, locale, palette: report.masterPalette, heavy: false }, page => composerPoster(page, {
    name: 'Johann Chrysostom Wolfgang Amadeus Mozart and Lorenzo Da Ponte', stats, columns: 12, bands: 6,
    mosaic: [{ url: song.artwork.url, tone: song.artwork.bgColor, cell: [1, 1, 12, 6] }],
    rows: Array.from({ length: 6 }, (_, index) => ({ title: 'Performer ' + index, trailing: '9' })),
  }));
  const [, name, line, ...rows] = textIn(blocks);
  const art = blocks.find(block => block.kind === 'art')!;
  expect(line.text).toBe(stats);
  expect(setText(measure(), line).clipped).toBe(false);
  expect(line.y).toBeGreaterThanOrEqual(name.y + name.height);
  expect(line.y + line.height).toBeLessThan(art.y);
  expect(Math.max(...rows.map(row => row.y + row.height))).toBeLessThan(footerTop - 48);
});

it('lists a genre with one track without naming the track', () => {
  const songs = report.topSongs;
  const counts = [4, 1, 1, 1, 1, 1, 1];
  const genres = counts.map((count, index) => ({
    key: 'genre-' + index, name: 'Genre ' + index, count, songs: songs.slice(index, index + count), color: '#234567',
  }));
  const { blocks } = capturePage({ report, locale: 'zh', palette: report.masterPalette, heavy: false },
    page => genrePoster(page, { genres, selectedKey: null, total: 10 }));
  const texts = textIn(blocks);
  const labels = texts.map(block => block.text);
  expect(labels.filter(text => text === '10%')).toHaveLength(6);
  expect(labels).toEqual(expect.arrayContaining(genres.map(genre => genre.name)));
  expect(songs.filter(song => labels.some(text => text.includes(song.name)))).toEqual([]);
  expect(Math.max(...texts.map(block => block.y + block.height))).toBeLessThan(footerTop - 48);
});
