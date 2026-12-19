import JSZip from 'jszip';
import { createCsvReader, type PlayHistoryImportResult } from './tier-b-csv';
import type { TierBEnrichment } from './types';

export { parsePlayHistoryCsvText, parseTierBCsvText, type PlayHistoryImportResult } from './tier-b-csv';

async function extractHistoryBlob(file: File): Promise<Blob> {
  if (!/\.zip$/i.test(file.name)) return file;
  const archive = await JSZip.loadAsync(await file.arrayBuffer());
  const files = archive.file(/\.csv$/i).filter(entry => !entry.name.startsWith('__MACOSX/'));
  const entry =
    files.find(candidate => /play history daily tracks/i.test(candidate.name)) ??
    files.find(candidate => /play activity/i.test(candidate.name)) ??
    files[0];
  if (!entry) throw new Error('压缩包中没有 CSV 文件。');
  return entry.async('blob');
}

async function readCsvIntoReader(file: File, includeDataset: boolean) {
  const csv = await extractHistoryBlob(file);
  const reader = createCsvReader(file.name, { includeDataset });
  const stream = csv.stream().pipeThrough(new TextDecoderStream()).getReader();
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    reader.write(value);
  }
  return reader;
}

export async function readHistoryFile(file: File): Promise<TierBEnrichment> {
  return (await readCsvIntoReader(file, false)).finish();
}

export async function readHistoryImportFile(file: File): Promise<PlayHistoryImportResult> {
  return (await readCsvIntoReader(file, true)).finishFull();
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }: MessageEvent<File | { file: File; includeDataset?: boolean }>) => {
    try {
      if (data instanceof File) {
        self.postMessage(await readHistoryFile(data));
      } else if (data.includeDataset) {
        self.postMessage(await readHistoryImportFile(data.file));
      } else {
        self.postMessage(await readHistoryFile(data.file));
      }
    } catch (error) {
      self.postMessage({ error: error instanceof Error ? error.message : '播放记录读取失败。' });
    }
  };
}
