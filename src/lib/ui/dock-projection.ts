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

function snapshot(ctx: Context, root: Element, left: number, top: number, background: string) {
  const bottom = top + ctx.canvas.height / GLASS_SCALE;
  const right = left + ctx.canvas.width / GLASS_SCALE;
  ctx.resetTransform();
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = background;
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

function capture(cache: Context, slide: HTMLElement, outputs: Context[]) {
  const bounds = slide.getBoundingClientRect();
  const lenses = outputs.map(output => ({ output, box: output.canvas.getBoundingClientRect() }));
  const top = Math.min(...lenses.map(({ box }) => box.top));
  const bottom = Math.max(...lenses.map(({ box }) => box.bottom));
  if (!bounds.width || top >= bounds.bottom || bottom <= bounds.top) return;

  const overscan = 160;
  const origin = window.scrollY;
  const width = Math.ceil(bounds.width * GLASS_SCALE);
  const height = Math.ceil((bottom - top + 2 * overscan) * GLASS_SCALE);
  if (cache.canvas.width !== width) cache.canvas.width = width;
  if (cache.canvas.height !== height) cache.canvas.height = height;
  const background = getComputedStyle(slide).getPropertyValue('--bg').trim();
  snapshot(cache, slide, bounds.left, top - overscan, background);

  return (scroll: number) => {
    const pose = framePose(slide);
    const left = bounds.left + bounds.width * pose.x / 100;
    const dy = scroll - origin;
    for (const { output, box } of lenses) {
      const { canvas } = output;
      const x = Math.round((left - box.left) * GLASS_SCALE);
      const y = Math.round((box.top - top + overscan + dy) * GLASS_SCALE);
      const outside = box.top + dy >= bounds.bottom || box.bottom + dy <= bounds.top;
      if (!box.width || !box.height || outside || y < 0 || y + canvas.height > height) {
        delete canvas.dataset.painted;
        continue;
      }
      output.globalAlpha = 1;
      output.fillStyle = background;
      output.fillRect(0, 0, canvas.width, canvas.height);
      output.globalAlpha = pose.opacity;
      output.drawImage(cache.canvas, x, -y);
      if (canvas.dataset.painted === undefined) canvas.dataset.painted = '';
    }
  };
}

export function projectDock(nav: HTMLElement, source: HTMLElement) {
  const cache = document.createElement('canvas').getContext('2d');
  if (!cache?.roundRect) return () => {};
  const events = new AbortController();
  const listen = { passive: true, capture: true, signal: events.signal };
  let outputs: Context[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let paint: ReturnType<typeof capture>;
  let scroll = window.scrollY;
  let frame = 0;

  const movement = new MutationObserver(([record]) => {
    const slide = record.target as HTMLElement;
    const follow = () => {
      paint?.(scroll);
      if (isFlying(slide)) frame = requestAnimationFrame(follow);
    };
    cancelAnimationFrame(frame);
    follow();
  });

  function clear() {
    movement.disconnect();
    cancelAnimationFrame(frame);
    paint = undefined;
    for (const { canvas } of outputs) delete canvas.dataset.painted;
  }

  function invalidate() {
    clear();
    refresh();
  }

  const refresh = () => {
    clearTimeout(timer);
    if (document.hidden || !outputs.length) return;
    timer = setTimeout(() => {
      const slide = source.querySelector<HTMLElement>('.slide-frame:only-child:not([inert])');
      if (!slide || isFlying(slide)) return;
      const pose = framePose(slide);
      if (pose.x !== 0 || pose.opacity !== 1) return;
      paint = capture(cache, slide, outputs);
      if (!paint) return clear();
      movement.observe(slide, { attributeFilter: ['style'] });
      scroll = window.scrollY;
      paint(scroll);
    }, 110);
  };

  function sync() {
    const canvases = nav.querySelectorAll<HTMLCanvasElement>('canvas[data-refraction]');
    if (canvases.length === outputs.length && outputs.every(({ canvas }, i) => canvas === canvases[i])) return;
    clear();
    outputs = Array.from(canvases, canvas => canvas.getContext('2d')).filter(output => output !== null);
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
    scroll = window.scrollY;
    paint?.(scroll);
    refresh();
  }, { signal: events.signal, passive: true });
  window.addEventListener('resize', invalidate, listen);
  document.addEventListener('visibilitychange', invalidate, listen);
  sync();
  return () => {
    clearTimeout(timer);
    stopFonts();
    clear();
    changes.disconnect();
    controls.disconnect();
    sizes.disconnect();
    events.abort();
  };
}
