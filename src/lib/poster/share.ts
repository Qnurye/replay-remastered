import { diagnostics } from '../diagnostics';
import { withTimeout } from '../timeout';
import type { SlideId } from '../types';
import type { ReportAction } from '../metrics';
import { sanitizeDisplayText as posterText } from '../copy/display-text';

export type ShareResult =
  | { method: 'web-share' | 'download' | 'cancelled' | 'preview'; fileName: string }
  | { method: 'failed'; stage: 'download' | 'share'; details: ReturnType<typeof diagnostics> };

export function prefersPhotoSave() {
  const { userAgent, maxTouchPoints } = navigator;
  return /iPhone|iPod|iPad|Android|HarmonyOS/i.test(userAgent)
    || (maxTouchPoints > 1 && /Macintosh/.test(userAgent));
}

export async function canvasToPngBlob(
  canvas: Pick<HTMLCanvasElement, 'toBlob' | 'toDataURL'>,
  active = () => true,
): Promise<Blob> {
  const encoded = new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas PNG export failed'));
    }, 'image/png');
  });
  const stalled = new Error('Canvas PNG export stalled');
  try {
    return await withTimeout(encoded, 2000, () => stalled);
  } catch (error) {
    if (error !== stalled || !active()) throw error;
    const prefix = 'data:image/png;base64,';
    const data = canvas.toDataURL('image/png');
    if (!data.startsWith(prefix) || data.length === prefix.length) throw stalled;
    const binary = atob(data.slice(prefix.length));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: 'image/png' });
  }
}

function shareableFiles(name: string, blob?: Blob) {
  if (typeof navigator === 'undefined' || typeof File === 'undefined'
    || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return;
  const files = [new File(blob ? [blob] : [], name, { type: blob?.type || 'image/png' })];
  return navigator.canShare({ files }) ? files : undefined;
}

export function canNativeShareFiles(blob?: Blob) {
  try {
    return !!shareableFiles(blob?.type === 'video/mp4' ? 'movie.mp4' : 'poster.png', blob);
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

export async function sharePosterBlob(
  blob: Blob, name: string, title: string, fallback: 'download' | 'preview' = 'download',
): Promise<ShareResult> {
  const fileName = posterText(name);
  try {
    const files = shareableFiles(fileName, blob);
    const preview = files ? navigator.userActivation?.isActive === false : blob.type !== 'video/mp4';
    if (fallback === 'preview' && preview) {
      return { method: 'preview', fileName };
    }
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

export function beginExport(
  intent: 'save' | 'share', screen: SlideId, surface: 'chapter' | 'final' | 'preview',
  report: (action: ReportAction) => void,
) {
  const export_id = globalThis.crypto?.randomUUID?.();
  const fields = { intent, screen, surface };
  if (export_id) report({ event: 'poster_intent', export_id, ...fields });
  let finished = false;
  return (outcome: ShareResult['method']) => {
    if (finished || !export_id) return;
    finished = true;
    report({ event: 'poster_result', export_id, ...fields, outcome });
  };
}

export async function exportPoster(
  intent: 'save' | 'share', blob: Blob, fileName: string, title: string, report: (action: ReportAction) => void,
  finish?: ReturnType<typeof beginExport>,
) {
  const mobile = prefersPhotoSave();
  const result = !mobile && intent === 'save'
    ? downloadPosterBlob(blob, fileName)
    : await sharePosterBlob(blob, fileName, title, mobile ? 'preview' : 'download');
  finish?.(result.method);
  if (result.method === 'failed') {
    report({ event: 'poster_export_error', stage: result.stage, ...result.details });
    return mobile ? 'preview' : 'failed';
  }
  if (result.method === 'web-share' && intent === 'share') report('poster_share');
  if (result.method === 'download') report('poster_save');
  return result.method;
}
