import { onFontsReady } from '../styles/font-loading';
import { FRAME_SETTLED, framePose, isFlying } from '../motion/stage-flight';
import { GLASS_SCALE } from './glass-optics';

type Context = CanvasRenderingContext2D;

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

function snapshot(ctx: Context, root: Element, left: number, top: number) {
  const bottom = top + ctx.canvas.height / GLASS_SCALE;
  const right = left + ctx.canvas.width / GLASS_SCALE;
  ctx.resetTransform();
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = getComputedStyle(root).getPropertyValue('--bg').trim();
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(GLASS_SCALE, 0, 0, GLASS_SCALE, -left * GLASS_SCALE, -top * GLASS_SCALE);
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
      const radius = css.borderTopLeftRadius;
      const factor = radius.endsWith('%') ? Math.min(rect.width, rect.height) / 100 : 1;
      ctx.roundRect(rect.x, rect.y, rect.width, rect.height, (parseFloat(radius) || 0) * factor);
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

  for (const child of root.children) visit(child);
}

function strip(canvas: HTMLCanvasElement) {
  const output = canvas.getContext('2d');
  const cache = document.createElement('canvas').getContext('2d');
  if (!output || !cache || !cache.roundRect) return;
  let coverage: { origin: number; top: number; bottom: number } | undefined;

  const draw = () => {
    if (!coverage) return;
    const offset = Math.round((window.scrollY - coverage.origin) * GLASS_SCALE);
    const bottom = offset + canvas.height;
    if (offset < 0 || bottom > cache.canvas.height || bottom <= coverage.top || offset >= coverage.bottom) {
      delete canvas.dataset.painted;
      return;
    }
    output.globalCompositeOperation = 'copy';
    output.drawImage(cache.canvas, 0, -offset);
    if (canvas.dataset.painted === undefined) canvas.dataset.painted = '';
  };

  return {
    draw,
    hide() {
      coverage = undefined;
      delete canvas.dataset.painted;
    },
    capture(slide: Element, bounds: DOMRect) {
      const box = canvas.getBoundingClientRect();
      const overscan = 160;
      if (!box.width || !box.height || box.left < bounds.left || box.right > bounds.right || box.top >= bounds.bottom || box.bottom <= bounds.top) {
        this.hide();
        return;
      }
      const height = canvas.height + 2 * overscan * GLASS_SCALE;
      if (cache.canvas.width !== canvas.width) cache.canvas.width = canvas.width;
      if (cache.canvas.height !== height) cache.canvas.height = height;
      const top = box.top - overscan;
      snapshot(cache, slide, box.left, top);
      coverage = {
        origin: window.scrollY - overscan,
        top: (bounds.top - top) * GLASS_SCALE,
        bottom: (bounds.bottom - top) * GLASS_SCALE,
      };
      draw();
    },
  };
}

export function projectDock(nav: HTMLElement, source: HTMLElement) {
  const events = new AbortController();
  const listen = { passive: true, capture: true, signal: events.signal };
  const strips = new Map<HTMLCanvasElement, NonNullable<ReturnType<typeof strip>>>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const movement = new MutationObserver(invalidate);

  function invalidate() {
    movement.disconnect();
    for (const lens of strips.values()) lens.hide();
    refresh();
  }

  function refresh() {
    clearTimeout(timer);
    if (document.hidden || !strips.size) return;
    timer = setTimeout(() => {
      const slide = source.querySelector<HTMLElement>('.slide-frame:only-child:not([inert])');
      if (!slide || isFlying(slide)) return;
      const pose = framePose(slide);
      if (pose.x !== 0 || pose.opacity !== 1) return;
      movement.observe(slide, { attributeFilter: ['style'] });
      const bounds = slide.getBoundingClientRect();
      for (const lens of strips.values()) lens.capture(slide, bounds);
    }, 110);
  }

  function sync() {
    for (const canvas of strips.keys()) if (!nav.contains(canvas)) strips.delete(canvas);
    for (const canvas of nav.querySelectorAll<HTMLCanvasElement>('canvas[data-refraction]')) {
      if (strips.has(canvas)) continue;
      const lens = strip(canvas);
      if (lens) strips.set(canvas, lens);
    }
    refresh();
  }

  const changes = new MutationObserver(records => {
    if (records.some(record => record.target === source || record.attributeName === 'inert')) invalidate();
    else refresh();
  });
  changes.observe(source, { childList: true, subtree: true, characterData: true, attributeFilter: ['inert', 'src', 'aria-expanded', 'aria-current'] });
  const controls = new MutationObserver(sync);
  controls.observe(nav, { childList: true, subtree: true });
  const sizes = new ResizeObserver(invalidate);
  sizes.observe(source);
  sizes.observe(nav);
  const stopFonts = onFontsReady(refresh);
  for (const event of [FRAME_SETTLED, 'load', 'transitionend', 'animationend', 'scroll']) source.addEventListener(event, refresh, listen);
  window.addEventListener('scroll', () => {
    for (const lens of strips.values()) lens.draw();
    refresh();
  }, { signal: events.signal, passive: true });
  window.addEventListener('resize', invalidate, listen);
  document.addEventListener('visibilitychange', invalidate, listen);
  sync();
  return () => {
    clearTimeout(timer);
    stopFonts();
    movement.disconnect();
    changes.disconnect();
    controls.disconnect();
    sizes.disconnect();
    events.abort();
    strips.clear();
  };
}
