import { describe, expect, it } from 'vitest';
import { buildReportState } from '../analytics';
import { DEMO_SCENARIOS, generateSampleTierBCsv, loadDemoScenario } from '../demo/datasets';
import { computePosterLayout } from '../poster/render-poster';
import { parseTierBCsvText } from '../tier-b';

describe('end-to-end demo and v0.2 portrait integration', () => {
  it('builds valid reports, portraits, facts, and double-sided posters for the original examples', () => {
    expect(DEMO_SCENARIOS).toHaveLength(16);

    const curator = loadDemoScenario('curator-2026');
    expect(curator.kind).toBe('dataset');
    if (curator.kind === 'dataset') {
      const csv = generateSampleTierBCsv('curator-2026');
      const tierB = parseTierBCsvText(csv, 'sample.csv');
      expect(tierB.totalMinutes).toBeGreaterThan(0);

      const state = buildReportState(curator.dataset, tierB);
      expect(state.kind).toBe('ready');
      if (state.kind === 'ready') {
        expect(state.report.slides).toHaveLength(13);
        expect(state.report.portrait.pulse.available).toBe(true);
        expect(state.report.composers.enabled).toBe(true);
        expect(state.report.portrait.age.listeningAge).toBe(30);
        expect(state.report.portrait.sides.b).toBe(91);
        expect(state.report.portrait.verdict.archetypeKey).toBe('album-balanced-open');
        expect(state.report.portrait.verdict.title).toBe('让我想想先放哪首');
        expect(state.report.portrait.facts.length).toBeGreaterThan(0);
        expect(state.report.masterPalette.contrastPrimary).toBeGreaterThanOrEqual(4.5);

        const aFront = computePosterLayout(state.report, 'a-front');
        const bFront = computePosterLayout(state.report, 'b-front');
        expect(aFront.width).toBe(1080);
        expect(aFront.height).toBe(1920);
        expect(bFront.width).toBe(1080);
        expect(bFront.height).toBe(1920);
      }
    }

    const classical = loadDemoScenario('classical-archivist');
    if (classical.kind === 'dataset') {
      const state = buildReportState(classical.dataset);
      expect(state.kind).toBe('ready');
      if (state.kind === 'ready') {
        expect(state.report.portrait.pulse.available).toBe(true);
        expect(state.report.portrait.age.listeningAge).toBe(105);
        expect(state.report.portrait.sides.b).toBe(63);
        expect(state.report.portrait.verdict.title).toBe('先看是谁演奏的');
      }
    }

    const singles = loadDemoScenario('singles-chaser');
    if (singles.kind === 'dataset') {
      const state = buildReportState(singles.dataset);
      expect(state.kind).toBe('ready');
      if (state.kind === 'ready') {
        expect(state.report.composers.enabled).toBe(false);
        expect(state.report.slides).toHaveLength(12);
        expect(state.report.portrait.pulse.available).toBe(true);
        expect(state.report.portrait.age.listeningAge).toBe(20);
        expect(state.report.portrait.sides.b).toBe(20);
        expect(state.report.portrait.verdict.title).toBe('就等巡演了');
      }
    }

    const empty = loadDemoScenario('edge-empty');
    if (empty.kind === 'dataset') {
      expect(buildReportState(empty.dataset).kind).toBe('empty');
    }

    const oldies = loadDemoScenario('catalog-favorites');
    expect(oldies.kind).toBe('dataset');
    if (oldies.kind === 'dataset') {
      const state = buildReportState(oldies.dataset);
      expect(state.kind).toBe('ready');
      if (state.kind === 'ready') {
        expect(state.report.identity.label).toBe('别重制了，这样挺好');
        expect(computePosterLayout(state.report, 'a-front').edition).toBe('vinyl');
      }
    }

    const sparse = loadDemoScenario('edge-sparse');
    if (sparse.kind === 'dataset') {
      const state = buildReportState(sparse.dataset);
      expect(state.kind).toBe('sparse');
      if (state.kind === 'sparse') {
        expect(state.songCount).toBe(6);
        expect(state.report.portrait.sides.b).toBe(3);
        expect(state.report.portrait.verdict.archetypeKey).toBeNull();
      }
    }

    const outdated = loadDemoScenario('edge-outdated-year');
    if (outdated.kind === 'dataset') {
      const state = buildReportState(outdated.dataset);
      expect(state.kind).toBe('ready');
      if (state.kind === 'ready') {
        expect(state.warning?.kind).toBe('outdated-year');
        expect(state.report.portrait.cues['top-song']?.line).toContain('40');
        expect(state.report.portrait.cues['top-song']?.line).not.toContain('100');
      }
    }

    expect(loadDemoScenario('edge-auth-error').kind).toBe('error');
  });
});
