type FullscreenDocument = Partial<Pick<Document, 'exitFullscreen'>> & {
  webkitFullscreenElement?: Element;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenRoot = Partial<Pick<HTMLElement, 'requestFullscreen'>> & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export type FullscreenAction = 'fullscreen' | 'exitFullscreen';

function inFullscreen() {
  return Boolean(document.fullscreenElement || (document as FullscreenDocument).webkitFullscreenElement);
}

function standalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone;
}

function iPhoneOrIPod() {
  return /iPhone|iPod/i.test(navigator.userAgent);
}

export function showToolbarTip() {
  return iPhoneOrIPod() && !inFullscreen() && !standalone();
}

export function fullscreenAction(): FullscreenAction | undefined {
  const doc = document as FullscreenDocument;
  if (inFullscreen()) return doc.exitFullscreen || doc.webkitExitFullscreen ? 'exitFullscreen' : undefined;
  if (iPhoneOrIPod() || standalone()) return;
  const root = document.documentElement as FullscreenRoot;
  if (root.requestFullscreen && document.fullscreenEnabled !== false) return 'fullscreen';
  if (root.webkitRequestFullscreen && doc.webkitFullscreenEnabled !== false) return 'fullscreen';
}

export async function applyFullscreen(action: FullscreenAction) {
  const doc = document as FullscreenDocument;
  const root = document.documentElement as FullscreenRoot;
  try {
    if (action === 'exitFullscreen') {
      if (doc.exitFullscreen) await doc.exitFullscreen();
      else await doc.webkitExitFullscreen?.();
    } else if (root.requestFullscreen && document.fullscreenEnabled !== false) {
      await root.requestFullscreen({ navigationUI: 'hide' });
    } else {
      await root.webkitRequestFullscreen?.();
    }
  } catch {}
}
