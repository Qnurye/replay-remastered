export interface ShareResult {
  method: 'web-share' | 'download';
  fileName: string;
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

export async function downloadPosterPng(
  _canvas: HTMLCanvasElement,
  fileName: string,
): Promise<ShareResult> {
  return { method: 'download', fileName };
}

export async function sharePosterPng(
  _canvas: HTMLCanvasElement,
  fileName: string,
  _title: string,
): Promise<ShareResult> {
  return { method: 'download', fileName };
}
