import type { DemoScenarioId } from './types';

export const REPORT_YEAR = 2026;
export const SITE_ORIGIN = 'https://replay.qnury.es';
export const POSTER_PATH = '/26';
export const POSTER_ADDRESS = new URL(SITE_ORIGIN).host + POSTER_PATH;

const samples = new Map<string, DemoScenarioId>([
  ['crate', 'curator-2026'],
  ['classical', 'classical-archivist'],
  ['singles', 'singles-chaser'],
]);

export function linkedSample(search: string) {
  const keys = new URLSearchParams(search).getAll('demo');
  return keys.length === 1 ? samples.get(keys[0]) : undefined;
}
