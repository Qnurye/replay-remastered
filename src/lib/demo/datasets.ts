import type { DemoScenarioId, DemoScenarioMeta, MusicSummaryResponse, ReplayDataset } from '../types';

export const DEMO_SCENARIOS: DemoScenarioMeta[] = [];

export function loadDemoScenario(_id: DemoScenarioId):
  | { kind: 'dataset'; dataset: ReplayDataset; rawResponse: MusicSummaryResponse }
  | {
      kind: 'error';
      code: 'auth-cancelled' | 'auth-unavailable' | 'network' | 'no-developer-token';
      message: string;
      detail: string;
    } {
  return {
    kind: 'error',
    code: 'auth-unavailable',
    message: 'Demo data stub',
    detail: 'Replaced by demo-data-media slice.',
  };
}

export function generateSampleTierBCsv(_scenarioId: DemoScenarioId): string {
  return '';
}
