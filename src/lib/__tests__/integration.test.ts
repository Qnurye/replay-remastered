import { describe, expect, it } from 'vitest';
import { buildReportState } from '../analytics';
import { DEMO_SCENARIOS, generateSampleTierBCsv, loadDemoScenario } from '../demo/datasets';
import { computePosterLayout } from '../poster/render-poster';
import { parseTierBCsvText } from '../tier-b';

describe('end-to-end demo and report integration', () => {
  it('builds valid reports across all 7 demo scenarios and poster layouts', () => {
    expect(DEMO_SCENARIOS).toHaveLength(7);

    const curator = loadDemoScenario('curator-2026');
    expect(curator.kind).toBe('dataset');
    if (curator.kind === 'dataset') {
      const csv = generateSampleTierBCsv('curator-2026');
      const tierB = parseTierBCsvText(csv, 'sample.csv');
      expect(tierB.totalMinutes).toBeGreaterThan(0);
      expect(tierB.monthlyTop.length).toBeGreaterThan(0);
      expect(tierB.busiestDay.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      const state = buildReportState(curator.dataset, tierB);
      expect(state.kind).toBe('ready');
      if (state.kind === 'ready') {
        expect(state.report.slides).toHaveLength(10);
        expect(state.report.composers.enabled).toBe(true);
        expect(state.report.tierB?.totalMinutes).toBe(tierB.totalMinutes);
        expect(state.report.masterPalette.contrastPrimary).toBeGreaterThanOrEqual(4.5);
        expect(state.report.topSong.palette.contrastPrimary).toBeGreaterThanOrEqual(4.5);

        const ribbonLayout = computePosterLayout(state.report, 'a-front');
        const indexLayout = computePosterLayout(state.report, 'b-front');
        expect(ribbonLayout.width).toBe(1080);
        expect(ribbonLayout.height).toBe(1920);
        expect(indexLayout.width).toBe(1080);
        expect(indexLayout.height).toBe(1920);
      }
    }

    const singles = loadDemoScenario('singles-chaser');
    expect(singles.kind).toBe('dataset');
    if (singles.kind === 'dataset') {
      const state = buildReportState(singles.dataset);
      expect(state.kind).toBe('ready');
      if (state.kind === 'ready') {
        expect(state.report.composers.enabled).toBe(false);
        expect(state.report.slides).toHaveLength(9);
        expect(state.report.slides).not.toContain('composers');
      }
    }

    const empty = loadDemoScenario('edge-empty');
    if (empty.kind === 'dataset') {
      expect(buildReportState(empty.dataset).kind).toBe('empty');
    }

    const sparse = loadDemoScenario('edge-sparse');
    if (sparse.kind === 'dataset') {
      const state = buildReportState(sparse.dataset);
      expect(state.kind).toBe('sparse');
      if (state.kind === 'sparse') {
        expect(state.songCount).toBe(6);
        expect(state.report.topSongs.length).toBe(6);
      }
    }

    const outdated = loadDemoScenario('edge-outdated-year');
    if (outdated.kind === 'dataset') {
      const state = buildReportState(outdated.dataset);
      expect(state.kind).toBe('ready');
      if (state.kind === 'ready') {
        expect(state.warning?.kind).toBe('outdated-year');
        expect(state.warning?.reportedYear).toBe(2024);
      }
    }

    const authErr = loadDemoScenario('edge-auth-error');
    expect(authErr.kind).toBe('error');
  });
});
