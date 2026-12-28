import { render } from 'svelte/server';
import { afterEach, expect, it } from 'vitest';
import { coverSwatch } from '../../../color';
import { buildReplayReport } from '../../../analytics';
import { loadDemoScenario } from '../../../demo/datasets';
import { formatNumber, LOCALE_LIST, setLocale, t } from '../../../i18n';
import type { PreviewPlayerController } from '../../../audio/preview-player';
import type { ReplayReport } from '../../../types';
import Slide from '../Slide01ColorRibbon.svelte';

const demo = loadDemoScenario('curator-2026');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const report = buildReplayReport(demo.dataset);
const untimed: ReplayReport = { ...report, insights: undefined, tierB: undefined };

const player: PreviewPlayerController = {
  subscribe: () => () => {}, toggle: async () => {}, stop() {}, seek() {}, destroy() {},
};

afterEach(() => setLocale('zh'));

function heading(shown: ReplayReport) {
  const { body } = render(Slide, { props: { report: shown } });
  const [, title] = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(body)!;
  return title.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '\n').split('\n').map(text => text.trim()).filter(Boolean);
}

it.each(LOCALE_LIST)('shows only a differing year above an untimed player in $value', ({ value: locale }) => {
  setLocale(locale);
  expect(heading({ ...untimed, year: 2025 })).toEqual([t('slide01.heroYear', { year: 2025 })]);
  expect(heading(untimed)).toEqual([t('slide01.heroPlayer')]);
  const { body } = render(Slide, { props: { report: untimed } });
  expect(body).toMatch(/<h1 class="sr-only/);
  expect(body).not.toContain('<header');
});

function transport(shown: ReplayReport) {
  const { body } = render(Slide, { props: { report: shown, player } });
  const [play] = /<button[^>]*data-action="player-play"[^>]*>/.exec(body)!;
  const [card] = body.split('class="now-playing')[1].split('class="rail-block');
  return { play, card, labels: card.split('<div class="transport')[1].replace(/^[^>]*>|<[^>]*>/g, '') };
}

it.each(['apple-music', 'local'] as const)('keeps a disabled play button for a %s song without a preview', source => {
  const { play, card, labels } = transport({ ...untimed, source });
  expect(play).toContain(' disabled');
  expect(card).not.toContain('data-gesture="player-seek"');
  expect(labels).not.toMatch(/\d/);
});

it('plays the preview Apple supplies without any imported history', () => {
  const tracks = untimed.portrait.tracks.map((song, index) =>
    index === untimed.ribbonFocusIndex ? { ...song, previewUrl: 'https://audio.invalid/preview.m4a' } : song);
  const { play, card } = transport({ ...untimed, source: 'apple-music', portrait: { ...untimed.portrait, tracks } });
  expect(play).not.toContain(' disabled');
  expect(card).toContain('data-gesture="player-seek"');
});

it.each([
  [1, 'slide01.heroSingleUnit'],
  [2, 'slide01.heroUnit'],
  [37895, 'slide01.heroUnit'],
] as const)('leads with %i minutes from imported history alone', (totalMinutes, unit) => {
  setLocale('en');
  const tierB = { totalMinutes } as ReplayReport['tierB'];
  const [lead, ...rest] = heading({ ...untimed, tierB });
  expect(lead).toBe(t('slide01.heroLead'));
  expect(rest.at(-1)).toBe(t(unit));
  expect(rest.slice(0, -1).join('')).toBe(formatNumber(totalMinutes));
});

it('prefers the annual total over a differing history total', () => {
  const tierB = { totalMinutes: 5 } as ReplayReport['tierB'];
  const digits = heading({ ...report, tierB }).slice(1, -1).join('');
  expect(digits).toBe(formatNumber(report.insights!.totalMinutes));
});

it.each([0, Number.NaN, Number.POSITIVE_INFINITY, null])('ignores an unusable total of %s minutes', totalMinutes => {
  const tierB = { totalMinutes } as ReplayReport['tierB'];
  expect(heading({ ...untimed, tierB })).toEqual(heading(untimed));
});

it('opens on one song in the dial, sleeve, player card and spotlight', () => {
  const song = report.portrait.tracks[report.ribbonFocusIndex];
  const { body } = render(Slide, { props: { report: untimed } });
  expect(body).toContain(`aria-valuenow="${song.rank}"`);
  expect(body).toContain(`--spotlight: ${coverSwatch(song.artwork)}`);
  expect(body.split('class="now-playing')[1]).toContain(song.name);
  expect(body.match(/class="record[^"]*is-center[^"]*"[^>]*data-index="(\d+)"/)?.[1]).toBe(String(report.ribbonFocusIndex));
});
