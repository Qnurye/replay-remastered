import JSZip from 'jszip';
import { createCsvReader } from './tier-b-csv';
import type { TierBEnrichment } from './types';

export { parseTierBCsvText } from './tier-b-csv';

export async function readHistoryFile(file: File): Promise<TierBEnrichment> {
  let csv: Blob = file;
  if (/\.zip$/i.test(file.name)) {
    const archive = await JSZip.loadAsync(await file.arrayBuffer());
    const files = archive.file(/\.csv$/i).filter(entry => !entry.name.startsWith('__MACOSX/'));
    const entry = files.find(file => /play history daily tracks/i.test(file.name)) ?? files[0];
    if (!entry) throw new Error('压缩包中没有 CSV 文件。');
    csv = await entry.async('blob');
  }
  const reader = createCsvReader(file.name);
  const stream = csv.stream().pipeThrough(new TextDecoderStream()).getReader();
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    reader.write(value);
  }
  return reader.finish();
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }: MessageEvent<File>) => {
    try {
      self.postMessage(await readHistoryFile(data));
    } catch (error) {
      self.postMessage({ error: error instanceof Error ? error.message : '播放记录读取失败。' });
    }
  };
}
