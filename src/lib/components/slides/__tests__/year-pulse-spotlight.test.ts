import { render } from 'svelte/server';
import { afterEach, expect, it } from 'vitest';
import { buildReplayReport } from '../../../analytics';
import { loadDemoScenario } from '../../../demo/datasets';
import { LOCALE_LIST, setLocale, t } from '../../../i18n';
import type { MonthlyHighlight, ReplayReport } from '../../../types';
import Slide from '../SlideYearPulse.svelte';

const demo = loadDemoScenario('curator-2026');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const { dataset } = demo;

afterEach(() => setLocale('zh'));

const count = (body: string, pattern: RegExp) => body.match(pattern)?.length ?? 0;
const texts = (body: string, name: string) => [...body.matchAll(new RegExp(`class="${name}[ "][^>]*>([\\s\\S]*?)</span>`, 'g'))]
  .map(([, text]) => text.replace(/<!--[\s\S]*?-->/g, '').trim());
const tabs = (body: string) => [...body.matchAll(/<button[^>]*value="(\w+)"[^>]*aria-pressed="(\w+)"/g)]
  .map(([, value, pressed]) => pressed === 'true' ? value + '*' : value);

function slide(report: ReplayReport) {
  const { body } = render(Slide, { props: { report } });
  return body;
}

function chartOnly(monthly: MonthlyHighlight[]) {
  const report = buildReplayReport(dataset, undefined, 'en');
  return slide({
    ...report, insights: undefined,
    analysis: { ...report.analysis, tracks: report.analysis.tracks.map(track => ({ ...track, history: undefined })) },
    portrait: { ...report.portrait, pulse: { ...report.portrait.pulse, monthly } },
  });
}

it.each(LOCALE_LIST)('opens on monthly totals without artists and drops only that tab when there is no time in $value', ({ value: locale }) => {
  setLocale(locale);
  const report = buildReplayReport(dataset, undefined, locale);
  const timed = slide(report);
  expect(tabs(timed)).toEqual(['time*', 'artists', 'songs', 'albums']);
  expect(count(timed, /class="bar[ "]/g)).toBe(12);
  expect(texts(timed, 'duration')).toHaveLength(12);
  expect(timed).not.toMatch(/<img|class="(?:winner|leader|month-cover)|-link"/);
  const untimed = slide({ ...report, insights: undefined });
  expect(tabs(untimed)).toEqual(['artists*', 'songs', 'albums']);
  expect(untimed).not.toMatch(/class="(?:bar|duration)[ "]/);
  expect(count(untimed, /class="month-cover/g)).toBe(12);
  expect(texts(untimed, 'winner')).toEqual(report.portrait.pulse.monthly.map(entry => entry.topArtist?.name));
  for (const body of [timed, untimed]) {
    expect(count(body, /role="radio"/g)).toBe(12);
    expect(count(body, /data-action="month-select"/g)).toBe(12);
    expect(count(body, /aria-checked="true"/g)).toBe(1);
    expect([...body.matchAll(/data-month="(\d+)"/g)].map(([, month]) => +month)).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(body).toContain(t('chapter.year-pulse'));
    expect(body).not.toContain(String.fromCodePoint(183));
    expect(body).not.toMatch(/<(?:table|hr)/);
  }
});

it('hides the tab bar when only one view has data', () => {
  setLocale('en');
  const body = chartOnly([1, 2, 3].map(month => ({ month, topArtist: { id: '9', name: 'Reported Only' } })));
  expect(tabs(body)).toEqual([]);
  expect(texts(body, 'winner')).toEqual(Array(3).fill('Reported Only'));
  expect(count(body, /role="radio"/g)).toBe(3);
});

it('shows a plain placeholder for a month the view is missing and links only names with an Apple Music page', () => {
  setLocale('en');
  const topAlbum = { id: '8', name: 'Record', artistName: 'Band' };
  const body = chartOnly([
    { month: 1, topAlbum, topArtist: { id: '9', name: 'Linked', appleMusicUrl: 'https://music.apple.com/us/artist/9' } },
    { month: 2, topAlbum },
    { month: 3, topAlbum, topArtist: { id: '10', name: 'Plain', appleMusicUrl: 'https://example.com/artist/10' } },
  ]);
  expect(tabs(body)).toEqual(['artists*', 'albums']);
  expect(texts(body, 'winner')).toEqual(['Linked', 'Plain']);
  expect(texts(body, 'missing')).toEqual([t('pulse.missing')]);
  expect(count(body, /role="radio"/g)).toBe(2);
  expect([...body.matchAll(/<a [^>]*href="([^"]+)"/g)].map(([, href]) => href)).toEqual(['https://music.apple.com/us/artist/9']);
  expect(body).not.toMatch(/<button(?:(?!<\/button>)[\s\S])*<a /);
});
