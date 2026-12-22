import { onFontsReady } from '../styles/font-loading';
import { drawText } from '../ui/dock-projection';

export const HEADLINE_BLEED = 48;

export interface HeadlineLayer {
  readonly canvas: HTMLCanvasElement;
  readonly version: number;
  rect(): DOMRect;
  dispose(): void;
}

export function createHeadlineLayer(element: HTMLElement, onPaint: () => void): HeadlineLayer {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  let version = 0;
  let pending = 0;
  let disposed = false;

  function paint() {
    pending = 0;
    if (disposed || !ctx) return;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil((rect.width + HEADLINE_BLEED * 2) * ratio);
    canvas.height = Math.ceil((rect.height + HEADLINE_BLEED * 2) * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, (HEADLINE_BLEED - rect.left) * ratio, (HEADLINE_BLEED - rect.top) * ratio);
    ctx.shadowColor = 'rgb(9 8 7 / 72%)';
    ctx.shadowBlur = 30 * ratio;
    const style = getComputedStyle(element);
    for (const node of element.childNodes) {
      if (node instanceof Text) drawText(ctx, node, style);
    }
    version++;
    element.dataset.painted = '';
    onPaint();
  }

  function schedule() {
    if (!pending && !disposed) pending = requestAnimationFrame(paint);
  }

  const sizes = new ResizeObserver(schedule);
  sizes.observe(element);
  const mutations = new MutationObserver(schedule);
  mutations.observe(element, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['lang', 'class'] });
  const stopFonts = onFontsReady(schedule);
  void document.fonts.ready.then(schedule);
  window.addEventListener('resize', schedule, { passive: true });

  return {
    canvas,
    get version() {
      return version;
    },
    rect: () => element.getBoundingClientRect(),
    dispose() {
      disposed = true;
      cancelAnimationFrame(pending);
      sizes.disconnect();
      mutations.disconnect();
      stopFonts();
      window.removeEventListener('resize', schedule);
      delete element.dataset.painted;
      canvas.width = 0;
    },
  };
}
