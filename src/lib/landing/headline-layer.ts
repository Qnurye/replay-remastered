import { onFontsReady } from '../styles/font-loading';
import { HEADLINE_BLEED } from './ribbon-messages';

function drawText(ctx: CanvasRenderingContext2D, node: Text, style: CSSStyleDeclaration) {
  if (!node.data.trim()) return;
  const range = document.createRange();
  range.selectNodeContents(node);
  const lines = range.getClientRects();
  ctx.fillStyle = style.color;
  ctx.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
  let start = 0;
  for (const [index, line] of Array.from(lines).entries()) {
    let end = node.length;
    if (index + 1 < lines.length) {
      let lo = start;
      while (lo + 1 < end) {
        const mid = (lo + end) >>> 1;
        range.setStart(node, start);
        range.setEnd(node, mid);
        if (range.getClientRects().length > 1) end = mid;
        else lo = mid;
      }
      end = lo;
    }
    const text = node.data.slice(start, end).replace(/\s+/g, ' ').trim();
    if (text && line.width) ctx.fillText(text, line.left, line.top + line.height / 2, line.width);
    start = end;
  }
}

export function createHeadlineLayer(element: HTMLElement, onPaint: (canvas: HTMLCanvasElement) => void) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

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
    onPaint(canvas);
  }

  function schedule() {
    if (!pending && !disposed) pending = window.setTimeout(paint, 0);
  }

  const sizes = new ResizeObserver(schedule);
  sizes.observe(element);
  const mutations = new MutationObserver(schedule);
  mutations.observe(element, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['lang', 'class'] });
  const stopFonts = onFontsReady(schedule);
  void document.fonts.ready.then(schedule);
  window.addEventListener('resize', schedule, { passive: true });

  return () => {
    disposed = true;
    clearTimeout(pending);
    sizes.disconnect();
    mutations.disconnect();
    stopFonts();
    window.removeEventListener('resize', schedule);
    canvas.width = 0;
  };
}
