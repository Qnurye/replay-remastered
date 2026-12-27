import type { DemoScenarioId } from './types';
import { channelLink } from './short-links';

export const REPORT_YEAR = 2026;
export const RIBBON_ALBUMS = 24;
export const OVERVIEW_TRACKS = 100;
export const APP_NAME = `Replay ’${String(REPORT_YEAR).slice(-2)}`;
export const APP_EDITION = 'Remastered';
export const APP_TITLE = `${APP_NAME} ${APP_EDITION}`;
export const SITE_ORIGIN = 'https://replay.qnury.es';
export const GITHUB_REPO = 'https://github.com/Qnurye/replay-remastered';
export const POSTER_PATH = '/26';
const entry = channelLink(globalThis.location?.pathname);
export const COPY_PATH = entry?.path ?? (globalThis.location?.hash === '#26' ? POSTER_PATH : '/');
export const POSTER_ADDRESS = new URL(SITE_ORIGIN).host + (entry?.path ?? POSTER_PATH);

export function isChristmasSeason(date: Date, search: string) {
  return (date.getMonth() === 11 && date.getDate() >= 20)
    || new URLSearchParams(search).get('theme') === 'christmas';
}

export const sampleVariants = {
  'curator-2026': 'crate',
  'classical-archivist': 'classical',
  'singles-chaser': 'singles',
  'catalog-favorites': 'oldies',
  rock: 'rock',
  jazz: 'jazz',
  hiphop: 'hiphop',
  electronic: 'electronic',
  kpop: 'kpop',
  rnb: 'rnb',
  soundtrack: 'soundtrack',
  cantopop: 'cantopop',
} as const satisfies Partial<Record<DemoScenarioId, string>>;

export type SampleId = keyof typeof sampleVariants;
export type DemoVariant = typeof sampleVariants[SampleId];
const sampleIds = Object.keys(sampleVariants) as SampleId[];

export function linkedSample(search: string) {
  const keys = new URLSearchParams(search).getAll('demo');
  return keys.length === 1 ? sampleIds.find(id => sampleVariants[id] === keys[0]) : undefined;
}
