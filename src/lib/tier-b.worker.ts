import { readHistoryArchive } from './tier-b-archive';
import { createCsvReader } from './tier-b-csv';
import type { HistoryRequest } from './tier-b';

export { parsePlayHistoryCsvText, parseTierBCsvText, type PlayHistoryImportResult } from './tier-b-csv';

export async function readHistory(request: HistoryRequest) {
  const { file, includeDataset } = request;
  if (/\.zip$/i.test(file.name)) return readHistoryArchive(request);
  const reader = createCsvReader(file.name, request);
  const stream = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    reader.write(value);
  }
  return includeDataset ? reader.finishFull() : reader.finish();
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }: MessageEvent<HistoryRequest>) => {
    self.postMessage('reading');
    try {
      self.postMessage(await readHistory(data));
    } catch (error) {
      self.postMessage({ error: error instanceof Error ? error.message : '播放记录读取失败。' });
    }
  };
}
