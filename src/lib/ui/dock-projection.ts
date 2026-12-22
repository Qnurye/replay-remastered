import { onFontsReady } from '../styles/font-loading';
import { DOCK_HEIGHT, DOCK_SCALE, type DockBackground } from './dock-optics';

type Context = CanvasRenderingContext2D;

interface SlideLayer {
  paint: Context;
  top: number;
  height: number;
  dirty: boolean;
  contents: WeakSet<Node>;
}

interface Projection {
  canvas: HTMLCanvasElement;
  left: number;
  top: number;
  opacity: number;
}

interface Backdrop {
  base: string;
  top: string;
  opacity: number;
}

const MAX_LAYER_PIXELS = 1024 * 768;

function createLayer(): SlideLayer | undefined {
  const paint = document.createElement('canvas').getContext('2d');
  if (paint) return { paint, top: 0, height: 0, dirty: true, contents: new WeakSet() };
}

export function drawText(ctx: Context, node: Text, style: CSSStyleDeclaration) {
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

function paintLayer(layer: SlideLayer, root: Element, rect: DOMRect, from: number, to: number, moving: boolean) {
  const { paint: ctx } = layer;
  const { left, right, height } = rect;
  const w = Math.round(rect.width * DOCK_SCALE);
  const frameHeight = Math.round(height * DOCK_SCALE);
  const start = Math.max(0, from - rect.top);
  const end = Math.min(height, to - rect.top);
  const cached = w === ctx.canvas.width && start >= layer.top && end <= layer.top + ctx.canvas.height / DOCK_SCALE;
  if (cached && (root.hasAttribute('inert') || (!layer.dirty && layer.height === frameHeight))) return;

  const span = moving ? DOCK_HEIGHT : Math.floor(MAX_LAYER_PIXELS / w / DOCK_SCALE);
  const overscan = moving ? 0 : Math.min(Math.max(0, window.scrollY), span / 4);
  layer.top = Math.max(0, Math.floor(start - overscan));
  layer.height = frameHeight;
  layer.contents = new WeakSet();
  layer.dirty = false;
  const top = rect.top + layer.top;
  const bottom = Math.min(rect.bottom, Math.max(top + span, to));
  const h = Math.ceil((bottom - top) * DOCK_SCALE);
  if (ctx.canvas.width !== w) ctx.canvas.width = w;
  if (ctx.canvas.height !== h) ctx.canvas.height = h;
  ctx.resetTransform();
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(DOCK_SCALE, 0, 0, DOCK_SCALE, -left * DOCK_SCALE, -top * DOCK_SCALE);

  function visit(element: Element) {
    const rect = element.getBoundingClientRect();
    if (rect.width && (rect.right <= left || rect.left >= right || rect.bottom <= top || rect.top >= bottom)) return;
    layer.contents.add(element);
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

function drawLens(ctx: Context, rect: DOMRect, layers: Projection[], background: Backdrop | null) {
  const { width, height } = ctx.canvas;
  ctx.globalAlpha = 1;
  if (!background) {
    ctx.clearRect(0, 0, width, height);
    return;
  }
  ctx.fillStyle = background.opacity === 1 ? background.top : background.base;
  ctx.fillRect(0, 0, width, height);
  if (background.opacity > 0 && background.opacity < 1) {
    ctx.globalAlpha = background.opacity;
    ctx.fillStyle = background.top;
    ctx.fillRect(0, 0, width, height);
  }
  for (const layer of layers) {
    if (layer.opacity <= 0) continue;
    const x = Math.round((layer.left - rect.left) * DOCK_SCALE);
    const y = Math.round((layer.top - rect.top) * DOCK_SCALE);
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const w = Math.min(width, layer.canvas.width + x) - left;
    const h = Math.min(height, layer.canvas.height + y) - top;
    if (w <= 0 || h <= 0) continue;
    ctx.globalAlpha = layer.opacity;
    ctx.drawImage(layer.canvas, left - x, top - y, w, h, left, top, w, h);
  }
}

function inMotion(node: Element) {
  return node.getAnimations().some(animation => animation.playState === 'running' || animation.pending);
}

export function projectDock(nav: HTMLElement, source: HTMLElement, [base, tint]: DockBackground) {
  const canvases = nav.querySelectorAll<HTMLCanvasElement>('canvas[data-refraction]');
  const outputs = Array.from(canvases, canvas => canvas.getContext('2d')).filter(ctx => ctx !== null);
  if (!outputs.length || !outputs[0].roundRect) return;
  const events = new AbortController();
  const { signal } = events;
  const layers = new Map<Element, SlideLayer>();
  let frame = 0;

  function paint() {
    frame = 0;
    for (const [node, layer] of layers) {
      if (node.parentElement === source) continue;
      layer.paint.canvas.width = 0;
      layers.delete(node);
    }
    const lenses = outputs.map(ctx => ({ ctx, rect: ctx.canvas.getBoundingClientRect() }));
    const top = Math.min(...lenses.map(lens => lens.rect.top));
    const bottom = Math.max(...lenses.map(lens => lens.rect.bottom));
    const visible: Projection[] = [];
    for (const node of source.children) {
      const rect = node.getBoundingClientRect();
      if (!rect.width || rect.bottom <= top || rect.top >= bottom) continue;
      let layer = layers.get(node);
      if (!layer) {
        layer = createLayer();
        if (!layer) continue;
        layers.set(node, layer);
        changes.observe(node, { attributeFilter: ['style'] });
      }
      const moving = inMotion(node);
      paintLayer(layer, node, rect, top, bottom, moving);
      visible.push({
        canvas: layer.paint.canvas,
        left: rect.left,
        top: rect.top + layer.top,
        opacity: Number(getComputedStyle(node).opacity),
      });
      if (moving) schedule();
    }

    const background = visible.length ? {
      base: base.style.backgroundColor,
      top: tint.style.backgroundColor,
      opacity: Number(getComputedStyle(tint).opacity),
    } : null;
    if (background && inMotion(tint)) schedule();
    for (const { ctx, rect } of lenses) drawLens(ctx, rect, visible, background);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function refresh() {
    for (const layer of layers.values()) layer.dirty = true;
    schedule();
  }

  function invalidate(target: Node, onlyPainted = false) {
    if (target === source) return schedule();
    for (const [slide, layer] of layers) {
      if (onlyPainted ? layer.contents.has(target) : slide.contains(target)) {
        layer.dirty = true;
        schedule();
      }
    }
  }

  const changes = new MutationObserver(records => {
    for (const { target, attributeName } of records) {
      if (target === source.parentElement) refresh();
      else if (attributeName === 'style') schedule();
      else invalidate(target);
    }
  });
  changes.observe(source, {
    childList: true,
    subtree: true,
    characterData: true,
    attributeFilter: ['class', 'src', 'hidden', 'open'],
  });
  if (source.parentElement) changes.observe(source.parentElement, { attributeFilter: ['style'] });
  const sizes = new ResizeObserver(schedule);
  sizes.observe(source);
  sizes.observe(nav);
  const listen = { capture: true, passive: true, signal };
  for (const type of ['introstart', 'outrostart', 'transitionrun']) {
    source.addEventListener(type, ({ target }) => {
      if (target instanceof Node && target.parentElement === source) schedule();
    }, listen);
  }
  for (const type of ['load', 'scroll', 'transitionend', 'transitioncancel', 'animationend', 'introend']) {
    source.addEventListener(type, ({ target }) => {
      if (!(target instanceof Node)) return;
      if (target.parentElement === source && type !== 'introend') schedule();
      else invalidate(target, type !== 'scroll' && type !== 'introend');
    }, listen);
  }
  const stopFonts = onFontsReady(refresh);
  window.addEventListener('resize', refresh, { signal });
  window.addEventListener('scroll', schedule, { passive: true, signal });
  schedule();
  return () => {
    stopFonts();
    events.abort();
    changes.disconnect();
    sizes.disconnect();
    cancelAnimationFrame(frame);
    for (const layer of layers.values()) layer.paint.canvas.width = 0;
    layers.clear();
  };
}
