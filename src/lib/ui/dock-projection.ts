import { DOCK_HEIGHT, DOCK_SCALE } from './dock-optics';

type Context = CanvasRenderingContext2D;

interface Strip {
  output: Context;
  paint: Context;
  left: number;
  right: number;
}

function stripFor(canvas: HTMLCanvasElement): Strip | null {
  const output = canvas.getContext('2d');
  const buffer = document.createElement('canvas');
  buffer.width = canvas.width;
  const paint = buffer.getContext('2d');
  if (!output || !paint || !paint.roundRect) return null;
  return { output, paint, left: 0, right: 0 };
}

function drawText(ctx: Context, node: Text, style: CSSStyleDeclaration) {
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

function drawIcon(ctx: Context, icon: SVGSVGElement, rect: DOMRect) {
  const view = icon.viewBox.baseVal;
  if (!view.width || !view.height) return;
  ctx.translate(rect.left, rect.top);
  ctx.scale(rect.width / view.width, rect.height / view.height);
  ctx.translate(-view.x, -view.y);
  for (const path of icon.querySelectorAll('path[d]')) {
    const shape = new Path2D(path.getAttribute('d')!);
    const style = getComputedStyle(path);
    if (style.fill !== 'none') {
      ctx.fillStyle = style.fill;
      ctx.fill(shape);
    }
    if (style.stroke !== 'none') {
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = parseFloat(style.strokeWidth);
      ctx.lineCap = style.strokeLinecap as CanvasLineCap;
      ctx.stroke(shape);
    }
  }
}

function paintStrip(strip: Strip, root: Element, top: number, bottom: number, color: string) {
  const { paint: ctx, left, right } = strip;
  const height = Math.ceil((bottom - top) * DOCK_SCALE);
  if (ctx.canvas.height !== height) ctx.canvas.height = height;
  ctx.resetTransform();
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(DOCK_SCALE, 0, 0, DOCK_SCALE, -left * DOCK_SCALE, -top * DOCK_SCALE);

  function visit(element: Element) {
    const rect = element.getBoundingClientRect();
    if (rect.width && (rect.right <= left || rect.left >= right || rect.bottom <= top || rect.top >= bottom)) return;
    const css = getComputedStyle(element);
    if (css.display === 'none' || css.visibility !== 'visible' || css.opacity === '0') return;
    ctx.save();
    ctx.globalAlpha *= Number(css.opacity);
    const image = element instanceof HTMLImageElement;
    const clip = image || css.overflow !== 'visible';
    if (rect.width && (clip || css.backgroundColor !== 'rgba(0, 0, 0, 0)')) {
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.width, rect.height, parseFloat(css.borderTopLeftRadius) || 0);
      ctx.fillStyle = css.backgroundColor;
      ctx.fill();
      if (clip) ctx.clip();
    }
    if (image) {
      if (element.complete && element.naturalWidth) ctx.drawImage(element, rect.x, rect.y, rect.width, rect.height);
    } else if (element instanceof SVGSVGElement) {
      drawIcon(ctx, element, rect);
    } else {
      for (const child of element.childNodes) {
        if (child instanceof Text) drawText(ctx, child, css);
        else if (child instanceof Element) visit(child);
      }
    }
    ctx.restore();
  }

  visit(root);
}

export function projectDock(nav: HTMLElement, source: HTMLElement, color: string) {
  const strips = Array.from(nav.querySelectorAll<HTMLCanvasElement>('canvas[data-refraction]'), stripFor)
    .filter(strip => strip !== null);
  if (!strips.length) return;
  const events = new AbortController();
  const { signal } = events;
  let start = Infinity;
  let end = -Infinity;
  let frame = 0;
  let dirty = true;

  function paint() {
    frame = 0;
    const scroll = window.scrollY;
    if (dirty || scroll < start || scroll > end) {
      dirty = false;
      const bounds = source.getBoundingClientRect();
      start = Math.max(0, Math.floor(scroll) - 256);
      end = Math.min(start + 1024, Math.ceil(bounds.bottom + scroll));
      for (const strip of strips) {
        const { output } = strip;
        const rect = output.canvas.getBoundingClientRect();
        strip.left = rect.left;
        strip.right = rect.right;
        const top = rect.top + start - scroll;
        const bottom = Math.min(bounds.bottom, rect.top + end - scroll) + DOCK_HEIGHT;
        if (!rect.width || bounds.bottom <= top || source.childElementCount !== 1) {
          strip.paint.canvas.height = 0;
          output.clearRect(0, 0, output.canvas.width, output.canvas.height);
        } else {
          paintStrip(strip, source, top, bottom, color);
        }
      }
    }
    for (const { output, paint } of strips) {
      if (!paint.canvas.height) continue;
      const y = Math.round((scroll - start) * DOCK_SCALE);
      output.clearRect(0, 0, output.canvas.width, output.canvas.height);
      output.drawImage(paint.canvas, 0, -y);
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function refresh() {
    dirty = true;
    schedule();
  }

  const changes = new MutationObserver(refresh);
  changes.observe(source, {
    childList: true,
    subtree: true,
    characterData: true,
    attributeFilter: ['class', 'src', 'hidden', 'open'],
  });
  const sizes = new ResizeObserver(refresh);
  sizes.observe(source);
  sizes.observe(nav);
  source.addEventListener('load', refresh, { capture: true, signal });
  source.addEventListener('scroll', refresh, { capture: true, passive: true, signal });
  source.addEventListener('transitionend', refresh, { signal });
  document.fonts.addEventListener('loadingdone', refresh, { signal });
  window.addEventListener('resize', refresh, { signal });
  window.addEventListener('scroll', schedule, { passive: true, signal });
  refresh();
  return () => {
    events.abort();
    changes.disconnect();
    sizes.disconnect();
    cancelAnimationFrame(frame);
  };
}
