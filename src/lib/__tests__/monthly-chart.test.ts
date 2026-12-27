import { expect, it } from 'vitest';
import { buildReplayReport } from '../analytics';
import { loadDemoScenario } from '../demo/datasets';
import { monthlyChart } from '../monthly-chart';
import type { MonthlyHighlight, ReplayReport } from '../types';

const sample = loadDemoScenario('curator-2026');
if (sample.kind !== 'dataset') throw new Error(sample.kind);
const report = buildReplayReport(sample.dataset);
const [artist] = report.artistsAndAlbums.artists;

function rows(monthly: MonthlyHighlight[], insights?: ReplayReport['insights']) {
  return monthlyChart({
    ...report, insights,
    portrait: { ...report.portrait, pulse: { ...report.portrait.pulse, monthly } },
    analysis: { ...report.analysis, tracks: [] },
  }, 'en');
}

it('keeps a monthly leader’s own portrait and link even outside the annual artist chart', () => {
  const appleMusicUrl = 'https://music.apple.com/us/artist/123';
  const topArtist = { id: '123', name: 'Monthly only', artwork: artist.artwork, appleMusicUrl };
  const [row] = rows([{ month: 4, topArtist, topSong: report.topSong }]);
  expect(row).toMatchObject({ month: 3, artist: { name: 'Monthly only', artwork: artist.artwork, appleMusicUrl }, hours: '' });
});

it('finds yearly artist artwork by ID and retains the monthly name', () => {
  const [row] = rows([{ month: 5, topArtist: { id: artist.id, name: 'Localized' } }]);
  expect(row.artist).toMatchObject({ name: 'Localized', artwork: artist.artwork, appleMusicUrl: artist.appleMusicUrl });
});

it('never substitutes a winning track, its performer or its artwork for missing artist data', () => {
  const monthly = [
    { month: 1, topSong: report.topSong },
    { month: 2, topSong: report.topSong, topArtist: { id: '555', name: 'Missing portrait' } },
  ];
  expect(rows(monthly).map(row => row.month)).toEqual([1]);
  const [jan, feb] = rows(monthly, { ...report.insights!, monthlyMs: [3600000, 7200000] });
  expect(jan).toMatchObject({ artist: undefined, hours: '1 h', fraction: 0.5 });
  expect(feb.artist?.name).toBe('Missing portrait');
  expect(feb.artist?.artwork).toBeUndefined();
  expect(feb.artist?.appleMusicUrl).toBeUndefined();
});

it('matches all twelve monthly artist rankings regardless of how many times they repeat', () => {
  const expected = report.portrait.pulse.monthly.map(entry => entry.topArtist?.name);
  for (const insights of [report.insights, undefined]) {
    const result = monthlyChart({ ...report, insights }, 'zh');
    expect(result.map(row => row.artist?.name)).toEqual(expected);
    expect(result.every(row => !!row.hours === !!insights)).toBe(true);
  }
});
