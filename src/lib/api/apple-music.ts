import type { MusicSummaryResponse, ReplayDataset } from '../types';
import type { MusicKitSession } from './musickit';

export async function fetchMusicSummaries(
  _session: MusicKitSession,
  _expectedYear = 2026,
): Promise<ReplayDataset> {
  throw new Error('Apple Music API client stub');
}

export function normalizeMusicSummaryResponse(
  _response: MusicSummaryResponse,
  _options: {
    storefront: string;
    expectedYear: number;
    source: 'apple-music' | 'demo';
    personaId?: string;
    personaLabel?: string;
  },
): ReplayDataset {
  return {
    year: _options.expectedYear,
    expectedYear: _options.expectedYear,
    period: 'year',
    storefront: _options.storefront,
    source: _options.source,
    songs: [],
    albums: [],
    artists: [],
  };
}
