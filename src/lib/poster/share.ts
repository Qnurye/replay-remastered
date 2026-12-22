import { diagnostics } from '../diagnostics';
import { sanitizeDisplayText as posterText } from '../copy/display-text';

export type ShareResult =
  | { method: 'web-share' | 'download' | 'cancelled'; fileName: string }
  | { method: 'failed'; stage: 'download' | 'share'; details: ReturnType<typeof diagnostics> };

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas PNG export failed'));
    }, 'image/png');
  });
}

function shareablePng(name: string, blob?: Blob) {
  if (typeof navigator === 'undefined' || typeof File === 'undefined'
    || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return;
  const files = [new File(blob ? [blob] : [], name, { type: 'image/png' })];
  return navigator.canShare({ files }) ? files : undefined;
}

export function canNativeShareFiles() {
  try {
    return !!shareablePng('poster.png');
  } catch {
    return false;
  }
}

function downloadBlob(blob: Blob, fileName: string): ShareResult {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    return { method: 'download', fileName };
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    link.remove();
  }
}

export function downloadPosterBlob(blob: Blob, fileName: string): ShareResult {
  try {
    return downloadBlob(blob, posterText(fileName));
  } catch (error) {
    return { method: 'failed', stage: 'download', details: diagnostics('poster', error) };
  }
}

export async function sharePosterBlob(blob: Blob, name: string, title: string): Promise<ShareResult> {
  const fileName = posterText(name);
  try {
    const files = shareablePng(fileName, blob);
    if (!files) return downloadPosterBlob(blob, fileName);
    await navigator.share({ files, title: posterText(title) });
    return { method: 'web-share', fileName };
  } catch (error) {
    if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') {
      return { method: 'cancelled', fileName };
    }
    return { method: 'failed', stage: 'share', details: diagnostics('poster', error) };
  }
}
