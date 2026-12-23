import { onFontsReady } from '../styles/font-loading';
import { FRAME_SETTLED, framePose, isFlying } from '../motion/stage-flight';
import { GLASS_SCALE } from './glass-optics';
import { refractDock } from './dock-refraction';

type Context = CanvasRenderingContext2D;

interface Layer {
  cache: Context;
  background: string;
  offset: number;
  height: number;
  width: number;
  left: number;
  top: number;
}

const OVERSCAN = 240;
const QUIET_MS = 110;
const STALE_MS = 320;
const SCROLL_MS = 48;
const TURN_MS = 16;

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
      const src = element.currentSrc || element.src;
      if (element.crossOrigin === null && src && !src.startsWith('data:') && new URL(src, document.baseURI).origin !== location.origin) {
        const color = element.dataset.artworkColor;
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
        }
      } else if (element.complete && element.naturalWidth) {
        ctx.drawImage(element, rect.x, rect.y, rect.width, rect.height);
      }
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

function restingPlace(slide: HTMLElement) {
  const bounds = slide.getBoundingClientRect();
  return {
    left: bounds.left - bounds.width * framePose(slide).x / 100,
    top: bounds.top + window.scrollY,
  };
}

function capture(cache: Context, slide: HTMLElement, boxes: DOMRect[]): Layer | undefined {
  const bounds = slide.getBoundingClientRect();
  const top = Math.min(...boxes.map(box => box.top));
  const bottom = Math.max(...boxes.map(box => box.bottom));
  if (!bounds.width || top >= bounds.bottom || bottom <= bounds.top) return;

  const width = Math.ceil(bounds.width * GLASS_SCALE);
  const height = Math.ceil((bottom - top + 2 * OVERSCAN) * GLASS_SCALE);
  if (cache.canvas.width !== width) cache.canvas.width = width;
  if (cache.canvas.height !== height) cache.canvas.height = height;
  snapshot(cache, slide, bounds.left, top - OVERSCAN);
  return {
    cache,
    background: getComputedStyle(slide.firstElementChild ?? slide).getPropertyValue('--bg').trim(),
    offset: top - OVERSCAN - bounds.top,
    height: bounds.height,
    width: bounds.width,
    ...restingPlace(slide),
  };
}

export function projectDock(nav: HTMLElement, source: HTMLElement) {
  const first = document.createElement('canvas').getContext('2d');
  if (!first?.roundRect) return () => {};
  const events = new AbortController();
  const listen = { passive: true, capture: true, signal: events.signal };
  const layers = new Map<HTMLElement, Layer>();
  const spares: Context[] = [first];
  let slides: HTMLElement[] = [];
  let outputs: Context[] = [];
  let boxes: DOMRect[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline = Infinity;
  let scroll = window.scrollY;
  let frame = 0;

  const activeSlide = () => slides.find(slide => !slide.hasAttribute('inert'));

  function unpaint() {
    for (const { canvas } of outputs) delete canvas.dataset.painted;
  }

  function paint() {
    const visible = slides.flatMap(slide => {
      const layer = layers.get(slide);
      return layer ? [{ ...layer, pose: framePose(slide), top: layer.top - scroll }] : [];
    });
    if (!visible.length) return;

    for (const [index, output] of outputs.entries()) {
      const { canvas } = output;
      const box = boxes[index];
      if (!box.width || !box.height || !visible.some(({ top, height }) => box.top < top + height && box.bottom > top)) {
        delete canvas.dataset.painted;
        continue;
      }
      let weight = 0;
      for (const { background, pose } of visible) {
        weight += pose.opacity;
        output.globalAlpha = weight ? pose.opacity / weight : 1;
        output.fillStyle = background;
        output.fillRect(0, 0, canvas.width, canvas.height);
      }
      for (const { cache, pose, left, top, width, offset } of visible) {
        if (!pose.opacity) continue;
        const x = Math.round((left + width * pose.x / 100 - box.left) * GLASS_SCALE);
        const y = Math.round((top + offset - box.top) * GLASS_SCALE);
        output.globalAlpha = pose.opacity;
        output.drawImage(cache.canvas, x, y);
      }
      refractDock(output);
      if (canvas.dataset.painted === undefined) canvas.dataset.painted = '';
    }
  }

  function follow() {
    cancelAnimationFrame(frame);
    paint();
    if (slides.some(isFlying)) frame = requestAnimationFrame(follow);
  }

  function measure() {
    scroll = window.scrollY;
    boxes = outputs.map(({ canvas }) => canvas.getBoundingClientRect());
    for (const [slide, layer] of layers) Object.assign(layer, restingPlace(slide));
  }

  function captureSlides() {
    timer = undefined;
    deadline = Infinity;
    if (document.hidden || !outputs.length) return;
    measure();
    const active = activeSlide();
    for (const slide of slides) {
      const previous = layers.get(slide);
      if (previous && slide !== active) continue;
      const cache = previous?.cache ?? spares.pop() ?? document.createElement('canvas').getContext('2d');
      if (!cache) continue;
      const layer = capture(cache, slide, boxes);
      if (layer) layers.set(slide, layer);
      else {
        layers.delete(slide);
        spares.push(cache);
      }
    }
    if (layers.size) follow();
    else unpaint();
  }

  function schedule(limit: number) {
    if (document.hidden || !outputs.length) return;
    const now = performance.now();
    deadline = Math.min(deadline, now + limit);
    clearTimeout(timer);
    timer = setTimeout(captureSlides, Math.max(0, Math.min(QUIET_MS, deadline - now)));
  }

  const refresh = () => schedule(STALE_MS);

  function realign() {
    measure();
    follow();
    refresh();
  }

  const movement = new MutationObserver(follow);

  function turn() {
    slides = Array.from(source.querySelectorAll<HTMLElement>('.slide-frame'));
    movement.disconnect();
    for (const slide of slides) movement.observe(slide, { attributeFilter: ['style'] });
    for (const [slide, { cache }] of layers) {
      if (slides.includes(slide)) continue;
      layers.delete(slide);
      spares.push(cache);
    }
    measure();
    follow();
    schedule(slides.every(slide => layers.has(slide)) ? STALE_MS : TURN_MS);
  }

  function followScroll() {
    scroll = window.scrollY;
    paint();
    const active = activeSlide();
    const layer = active && layers.get(active);
    if (!layer) return refresh();
    const start = layer.top + layer.offset - scroll;
    const end = start + layer.cache.canvas.height / GLASS_SCALE;
    const exposed = boxes.some(box => box.top - start < OVERSCAN / 2 || end - box.bottom < OVERSCAN / 2);
    schedule(exposed ? SCROLL_MS : STALE_MS);
  }

  function sync(records: MutationRecord[] = []) {
    const canvases = nav.querySelectorAll<HTMLCanvasElement>('canvas[data-refraction]');
    const same = canvases.length === outputs.length && outputs.every(({ canvas }, i) => canvas === canvases[i]);
    if (same && !records.some(record => outputs.some(({ canvas }) => canvas === record.target))) return;
    if (!same) outputs = Array.from(canvases, canvas => canvas.getContext('2d')).filter(output => output !== null);
    realign();
  }

  const changes = new MutationObserver(records => {
    const turned = records.some(record => record.target === source
      || record.attributeName === 'inert' && slides.includes(record.target as HTMLElement));
    if (turned) turn();
    else refresh();
  });
  changes.observe(source, { childList: true, subtree: true, characterData: true, attributeFilter: ['inert', 'src', 'aria-expanded', 'aria-current'] });
  const controls = new MutationObserver(sync);
  controls.observe(nav, { childList: true, subtree: true, attributeFilter: ['width', 'height'] });
  const sizes = new ResizeObserver(realign);
  sizes.observe(source);
  sizes.observe(nav);
  const stopFonts = onFontsReady(refresh);
  for (const event of [FRAME_SETTLED, 'load', 'transitionend', 'animationend', 'scroll']) source.addEventListener(event, refresh, listen);
  window.addEventListener('scroll', followScroll, { signal: events.signal, passive: true });
  window.addEventListener('resize', realign, listen);
  document.addEventListener('visibilitychange', realign, listen);
  sync();
  turn();
  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    stopFonts();
    unpaint();
    movement.disconnect();
    changes.disconnect();
    controls.disconnect();
    sizes.disconnect();
    events.abort();
  };
}
