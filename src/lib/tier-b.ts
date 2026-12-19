import type { PlayHistoryImportResult } from './tier-b-csv';
import type { TierBEnrichment } from './types';

export { parsePlayHistoryCsvText, parseTierBCsvText, type PlayHistoryImportResult } from './tier-b-csv';

export async function parseTierBFile(file: File): Promise<TierBEnrichment> {
  if (typeof Worker === 'undefined') {
    const { readHistoryFile } = await import('./tier-b.worker');
    return readHistoryFile(file);
  }
  const worker = new Worker(new URL('./tier-b.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<TierBEnrichment>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<TierBEnrichment | { error: string }>) => {
        if ('error' in data) reject(new Error(data.error));
        else resolve(data);
      };
      worker.onerror = event => reject(new Error(event.message));
      worker.postMessage(file);
    });
  } finally {
    worker.terminate();
  }
}

export async function parsePlayHistoryImport(file: File): Promise<PlayHistoryImportResult> {
  if (typeof Worker === 'undefined') {
    const { readHistoryImportFile } = await import('./tier-b.worker');
    return readHistoryImportFile(file);
  }
  const worker = new Worker(new URL('./tier-b.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<PlayHistoryImportResult>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<PlayHistoryImportResult | { error: string }>) => {
        if ('error' in data) reject(new Error(data.error));
        else resolve(data);
      };
      worker.onerror = event => reject(new Error(event.message));
      worker.postMessage({ file, includeDataset: true });
    });
  } finally {
    worker.terminate();
  }
}
