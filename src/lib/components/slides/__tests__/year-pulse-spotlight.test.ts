import { render } from 'svelte/server';
import { afterEach, expect, it } from 'vitest';
import { buildReplayReport } from '../../../analytics';
import { loadDemoScenario } from '../../../demo/datasets';
import { LOCALE_LIST, setLocale, t } from '../../../i18n';
import type { ReplayReport } from '../../../types';
import Slide from '../SlideYearPulse.svelte';

const demo = loadDemoScenario('curator-2026');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const { dataset } = demo;

afterEach(() => setLocale('zh'));

const count = (body: string, pattern: RegExp) => body.match(pattern)?.length ?? 0;

function slide(report: ReplayReport) {
  const { body } = render(Slide, { props: { report } });
  return body;
}

it.each(LOCALE_LIST)('pairs each month with its top artist and one selectable radio in $value', ({ value: locale }) => {
  setLocale(locale);
  const report = buildReplayReport(dataset, undefined, locale);
  for (const shown of [report, { ...report, insights: undefined }]) {
    const body = slide(shown);
    expect(count(body, /role="radio"/g)).toBe(12);
    expect(count(body, /data-action="month-select"/g)).toBe(12);
    expect(count(body, /aria-checked="true"/g)).toBe(1);
    expect(count(body, /class="month-cover/g)).toBe(12);
    const names = [...body.matchAll(/class="winner [^>]*>([\s\S]*?)<\/span>/g)]
      .map(([, name]) => name.replace(/<!--[\s\S]*?-->/g, '').trim());
    expect(names).toHaveLength(12);
    expect(names).toEqual(report.portrait.pulse.monthly.map(entry => entry.topArtist?.name));
    expect(body).not.toMatch(/data-action="(?:album|song)-link"/);
    expect(count(body, /class="[^"]*\bbar\b/g)).toBe(shown.insights ? 12 : 0);
    expect(body).toContain(t('chapter.year-pulse'));
    expect(count(body, /class="duration[ "]/g)).toBe(shown.insights ? 12 : 0);
    expect([...body.matchAll(/data-month="(\d+)"/g)].map(([, month]) => +month)).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(body).not.toMatch(/<p[ >]|class="(?:readout|winner-detail)/);
    expect(body).not.toContain(String.fromCodePoint(183));
  }
});

it('makes months with only a reported artist selectable too', () => {
  setLocale('en');
  const report = buildReplayReport(dataset, undefined, 'en');
  const pulse = report.portrait.pulse.monthly.slice(0, 3)
    .map((entry, index) => index === 1 ? { month: entry.month, topArtist: { id: '9', name: 'Reported Only' } } : entry);
  const body = slide({
    ...report, insights: undefined,
    analysis: { ...report.analysis, tracks: report.analysis.tracks.map(track => ({ ...track, history: undefined })) },
    portrait: { ...report.portrait, pulse: { ...report.portrait.pulse, monthly: pulse } },
  });
  expect(body).toContain('Reported Only');
  expect(count(body, /role="radio"/g)).toBe(3);
});
