import { expect, it } from 'vitest';
import { buildReportState } from '../analytics';
import { buildSlidePalette, relativeLuminance } from '../color';
import { loadDemoScenario } from '../demo/datasets';
import { distinctColors, toneDistance, toneFor } from '../genre-tones';
import { trackAt } from '../report-tracks';
import type { DemoScenarioId } from '../types';

function genresOf(id: DemoScenarioId) {
  const scenario = loadDemoScenario(id);
  if (scenario.kind !== 'dataset') throw new Error(id);
  const state = buildReportState(structuredClone(scenario.dataset));
  if (!('report' in state)) throw new Error(state.message);
  const { analysis } = state.report;
  return analysis.territories.groups.slice(0, 6).map(({ name, ranks }) => {
    const songs = ranks.map(rank => trackAt(analysis, rank)!);
    return { key: name, songs, color: buildSlidePalette(songs[0].artwork).bg };
  });
}

it.each([
  ['curator-2026', 0], ['classical-archivist', 1], ['singles-chaser', 1],
] as const)('separates lookalike frame colors in %s with the genre’s own covers', (id, replaced) => {
  const genres = genresOf(id);
  const palette = buildSlidePalette(genres[0].songs[0].artwork);
  const colors = distinctColors([...genres, { key: 'other', songs: [], color: 'var(--text-muted)' }], palette);
  const fills = [...colors.values()].map(color => toneFor(color, palette).fill);
  for (const [i, fill] of fills.entries()) {
    expect(Math.abs(relativeLuminance(fill) - relativeLuminance(palette.bg))).toBeGreaterThan(0.17);
    for (const other of fills.slice(i + 1)) expect(toneDistance(fill, other), `${fill} ${other}`).toBeGreaterThanOrEqual(60);
  }
  for (const genre of genres) {
    expect(genre.songs.map(song => buildSlidePalette(song.artwork).bg)).toContain(colors.get(genre.key));
  }
  expect(genres.filter(genre => colors.get(genre.key) !== genre.color)).toHaveLength(replaced);
});

it('keeps a repeated color when the covers offer no alternative', () => {
  const [genre] = genresOf('curator-2026');
  const palette = buildSlidePalette(genre.songs[0].artwork);
  const twins = ['a', 'b'].map(key => ({ key, color: genre.color, songs: [genre.songs[0]] }));
  expect([...distinctColors(twins, palette).values()]).toEqual([genre.color, genre.color]);
});
