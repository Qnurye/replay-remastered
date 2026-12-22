import { REPORT_YEAR } from './season';
import type { PlayHistoryImportResult } from './tier-b-csv';
import type { TierBEnrichment } from './types';

export { historySources } from './history-merge';
export { parsePlayHistoryCsvText, parseTierBCsvText, type PlayHistoryImportResult } from './tier-b-csv';

export type CatalogLookup = 'offline' | 'id' | 'title';

export interface HistoryRequest {
  file: File;
  year: number;
  includeDataset: boolean;
  language?: string;
}

async function parseHistory(request: HistoryRequest): Promise<TierBEnrichment | PlayHistoryImportResult> {
  if (typeof Worker === 'undefined') {
    const { readHistory } = await import('./tier-b.worker');
    return readHistory(request);
  }
  const worker = new Worker(new URL('./tier-b.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<TierBEnrichment | PlayHistoryImportResult>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<TierBEnrichment | PlayHistoryImportResult | { error: string }>) => {
        if ('error' in data) reject(new Error(data.error));
        else resolve(data);
      };
      worker.onerror = () => reject(new Error('history-load-failed'));
      worker.postMessage(request);
    });
  } finally {
    worker.terminate();
  }
}

export async function parseTierBFile(file: File, year = REPORT_YEAR): Promise<TierBEnrichment> {
  const result = await parseHistory({ file, year, includeDataset: false });
  return 'tierB' in result ? result.tierB : result;
}

export async function parsePlayHistoryImport(file: File, year = REPORT_YEAR): Promise<PlayHistoryImportResult> {
  const language = globalThis.document?.documentElement?.lang;
  const result = await parseHistory({ file, year, includeDataset: true, language });
  if (!('dataset' in result)) throw new Error('missing-history-dataset');
  return result;
}
