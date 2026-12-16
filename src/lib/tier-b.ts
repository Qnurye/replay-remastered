import type { TierBEnrichment } from './types';

export async function parseTierBFile(_file: File): Promise<TierBEnrichment> {
  throw new Error('Tier B parser not yet implemented');
}

export function parseTierBCsvText(_csvText: string, _fileName: string): TierBEnrichment {
  throw new Error('Tier B CSV parser not yet implemented');
}
