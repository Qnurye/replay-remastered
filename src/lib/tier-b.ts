import { REPORT_YEAR } from './season';
import { withTimeout } from './timeout';
import type { PlayHistoryImportResult } from './tier-b-csv';
import type { TierBEnrichment } from './types';

export { historySources } from './history-merge';
export { parsePlayHistoryCsvText, parseTierBCsvText, type PlayHistoryImportResult } from './tier-b-csv';

export type CatalogLookup = 'offline' | 'id' | 'title';

const workerLoadTimeoutMs = 15_000;

export interface HistoryRequest {
  file: File;
  year: number;
  includeDataset: boolean;
  language?: string;
}

async function parseHistory(request: HistoryRequest): Promise<TierBEnrichment | PlayHistoryImportResult> {
  if (typeof Worker === 'undefined') {
    const { readHistory } = await withTimeout(import('./tier-b.worker'), workerLoadTimeoutMs).catch(cause => {
      throw new Error('history-load-failed', { cause });
    });
    return readHistory(request);
  }
  let worker: Worker;
  try {
    worker = new Worker(new URL('./tier-b.worker.ts', import.meta.url), { type: 'module' });
  } catch (cause) {
    throw new Error('history-load-failed', { cause });
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<TierBEnrichment | PlayHistoryImportResult>((resolve, reject) => {
      timer = setTimeout(() => {
        const cause = new DOMException('History worker startup timed out', 'TimeoutError');
        reject(new Error('history-load-failed', { cause }));
      }, workerLoadTimeoutMs);
      worker.onmessage = ({ data }: MessageEvent<'reading' | TierBEnrichment | PlayHistoryImportResult | { error: string }>) => {
        if (data === 'reading') return clearTimeout(timer);
        if ('error' in data) reject(new Error(data.error));
        else resolve(data);
      };
      worker.onerror = () => reject(new Error('history-load-failed'));
      worker.postMessage(request);
    });
  } finally {
    clearTimeout(timer);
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
