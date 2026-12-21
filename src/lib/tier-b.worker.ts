import JSZip from 'jszip';
import { createCsvReader } from './tier-b-csv';
import type { HistoryRequest } from './tier-b';

export { parsePlayHistoryCsvText, parseTierBCsvText, type PlayHistoryImportResult } from './tier-b-csv';

async function extractHistoryBlob(file: File): Promise<Blob> {
  if (!/\.zip$/i.test(file.name)) return file;
  const archive = await file.arrayBuffer().then(buffer => JSZip.loadAsync(buffer)).catch(() => {
    throw new Error('zip-extract');
  });
  const files = archive.file(/\.csv$/i).filter(entry => !entry.name.startsWith('__MACOSX/'));
  const entry =
    files.find(candidate => /play history daily tracks/i.test(candidate.name)) ??
    files.find(candidate => /play activity/i.test(candidate.name)) ??
    files[0];
  if (!entry) throw new Error('missing-csv');
  return entry.async('blob').catch(() => {
    throw new Error('zip-extract');
  });
}

export async function readHistory({ file, includeDataset, year, language }: HistoryRequest) {
  const csv = await extractHistoryBlob(file);
  const reader = createCsvReader(file.name, { includeDataset, year, language });
  const stream = csv.stream().pipeThrough(new TextDecoderStream()).getReader();
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    reader.write(value);
  }
  return includeDataset ? reader.finishFull() : reader.finish();
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }: MessageEvent<HistoryRequest>) => {
    try {
      self.postMessage(await readHistory(data));
    } catch (error) {
      self.postMessage({ error: error instanceof Error ? error.message : '播放记录读取失败。' });
    }
  };
}
