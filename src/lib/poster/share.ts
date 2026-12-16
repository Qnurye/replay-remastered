export interface ShareResult {
  method: 'web-share' | 'download';
  fileName: string;
  cancelled?: true;
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Canvas PNG export failed'));
      }
    }, 'image/png');
  });
}

export function canNativeShareFiles(): boolean {
  return typeof navigator !== 'undefined'
    && typeof navigator.share === 'function'
    && typeof navigator.canShare === 'function'
    && typeof File !== 'undefined';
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
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function downloadPosterPng(
  canvas: HTMLCanvasElement,
  fileName: string,
): Promise<ShareResult> {
  return downloadBlob(await canvasToPngBlob(canvas), fileName);
}

export async function sharePosterPng(
  canvas: HTMLCanvasElement,
  fileName: string,
  title: string,
): Promise<ShareResult> {
  if (!canNativeShareFiles()) return downloadPosterPng(canvas, fileName);

  const blob = await canvasToPngBlob(canvas);
  const files = [new File([blob], fileName, { type: 'image/png' })];
  if (!navigator.canShare({ files })) return downloadBlob(blob, fileName);
  try {
    await navigator.share({ files, title });
    return { method: 'web-share', fileName };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return { method: 'web-share', fileName, cancelled: true };
    }
    throw error;
  }
}
