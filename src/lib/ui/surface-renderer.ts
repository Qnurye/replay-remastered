import { RIM_SAMPLES } from './glass-lighting';
import { createGlassProgram } from './glass-shader';
import { lensFit } from './lens-optics';
import {
  CRYSTAL_MARGIN, easeRim, glassContext, parseCssRgb,
  type CrystalGlassConfig, type SurfaceMessage, type SurfaceTarget,
} from './glass-surface';

function resize(canvas: OffscreenCanvas, width: number, height: number) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

function slicePainter(canvas: OffscreenCanvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('No surface context');
  return (frame: ImageBitmap, y: number, height: number) => {
    resize(canvas, frame.width, height);
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(frame, 0, y, frame.width, height, 0, 0, frame.width, height);
  };
}

function presenter(canvas: SurfaceTarget) {
  if (Array.isArray(canvas)) {
    const [top, middle, bottom] = canvas.map(slicePainter);
    return (frame: ImageBitmap, config: CrystalGlassConfig) => {
      const depth = CRYSTAL_MARGIN + Math.max(config.radius, config.bottomRadius, config.bezel);
      const cap = Math.min(Math.ceil(depth * config.dpr), Math.floor((frame.height - 1) / 2));
      top(frame, 0, cap);
      middle(frame, cap, frame.height - 2 * cap);
      bottom(frame, frame.height - cap, cap);
      frame.close();
    };
  }
  const renderer = canvas.getContext('bitmaprenderer');
  if (renderer) return (frame: ImageBitmap) => {
    resize(canvas, frame.width, frame.height);
    renderer.transferFromImageBitmap(frame);
  };
  const paint = slicePainter(canvas);
  return (frame: ImageBitmap) => {
    paint(frame, 0, frame.height);
    frame.close();
  };
}

const colors = ['paper', 'ink', 'accent'] as const;
const levels = ['dark', 'bodyAlpha', 'selection', 'light'] as const;

function material(config: CrystalGlassConfig) {
  return {
    paper: parseCssRgb(config.bgColor),
    ink: parseCssRgb(config.inkColor),
    accent: parseCssRgb(config.accentColor),
    dark: Number(config.isDark),
    bodyAlpha: config.bodyAlpha,
    selection: Number(config.selected),
    light: 0,
  };
}

function surfaceState(canvas: SurfaceTarget, config: CrystalGlassConfig) {
  const rim: Uint8Array = new Uint8Array(RIM_SAMPLES * 4).fill(128);
  return {
    config, present: presenter(canvas), ready: false,
    current: material(config), target: material(config), touchX: 0.5,
    rim, targetRim: rim, dirty: true,
  };
}

type Surface = ReturnType<typeof surfaceState>;

function advance(layer: Surface, amount: number) {
  const { current, target } = layer;
  layer.dirty = easeRim(layer.rim, layer.targetRim, amount);
  for (const name of colors) {
    for (let i = 0; i < 3; i++) {
      const delta = target[name][i] - current[name][i];
      current[name][i] += Math.abs(delta) < 0.5 ? delta : delta * amount;
      layer.dirty ||= current[name][i] !== target[name][i];
    }
  }
  for (const name of levels) {
    const delta = target[name] - current[name];
    current[name] = Math.abs(delta) < 0.004 ? target[name] : current[name] + delta * amount;
    layer.dirty ||= current[name] !== target[name];
  }
}

function surfacePainter(fail: () => void) {
  const surface = new OffscreenCanvas(1, 1);
  const context = glassContext(surface, fail, (gl, modern) => ({ gl, uniform: createGlassProgram(gl, modern, 'surface') }));
  if (!context) return;
  const { gl, uniform } = context;
  return ({ config, present, current, touchX, rim }: Surface) => {
    const width = config.width + CRYSTAL_MARGIN * 2;
    const height = config.height + CRYSTAL_MARGIN * 2;
    const w = Math.round(width * config.dpr);
    const h = Math.round(height * config.dpr);
    resize(surface, w, h);
    gl.viewport(0, 0, w, h);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RIM_SAMPLES, 1, gl.RGBA, gl.UNSIGNED_BYTE, rim);
    gl.uniform2f(uniform('viewport'), width, height);
    gl.uniform2f(uniform('pixelSize'), width / w, height / h);
    gl.uniform2f(uniform('cardSize'), config.width, config.height);
    for (const name of colors) {
      const [r, g, b] = current[name];
      gl.uniform3f(uniform(name), r / 255, g / 255, b / 255);
    }
    for (const name of levels) gl.uniform1f(uniform(name), current[name]);
    gl.uniform1f(uniform('fit'), lensFit(config.width));
    gl.uniform1f(uniform('refractive'), Number(config.refractive));
    gl.uniform1f(uniform('touchX'), config.width * touchX);
    gl.uniform2f(uniform('radii'), config.radius, config.bottomRadius);
    gl.uniform1f(uniform('bezel'), config.bezel);
    gl.uniform1f(uniform('edgeScale'), config.edgeScale);
    gl.uniform1f(uniform('edgeFalloff'), config.edgeFalloff);
    gl.uniform1f(uniform('chromaticAberration'), config.chromaticAberration);
    gl.uniform1f(uniform('fringeReach'), config.fringeReach);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    present(surface.transferToImageBitmap(), config);
  };
}

export function surfaceRenderer(scope: DedicatedWorkerGlobalScope) {
  const layers = new Map<number, Surface>();
  const painter = surfacePainter(() => scope.postMessage('failed'));
  if (!painter) return () => {};
  const draw = painter;
  let timer: number | undefined;
  let last = 0;
  let hidden = false;

  function render() {
    timer = undefined;
    if (hidden) return;
    const now = performance.now();
    const elapsed = Math.max(1, Math.min(40, now - last));
    last = now;
    const amount = 1 - Math.exp(-elapsed / 55);
    let pending = false;
    for (const [id, layer] of layers) {
      if (!layer.dirty) continue;
      advance(layer, amount);
      draw(layer);
      if (!layer.ready) {
        scope.postMessage({ id, type: 'ready' });
        layer.ready = true;
      }
      pending ||= layer.dirty;
    }
    if (pending) timer = scope.setTimeout(render, Math.max(0, 1000 / 120 - (performance.now() - now)));
  }

  return (data: SurfaceMessage) => {
    if (data.type === 'dispose') {
      layers.delete(data.id);
      return;
    }
    if (data.type === 'visibility') hidden = data.hidden;
    else {
      const layer = data.type === 'surface' && data.canvas
        ? surfaceState(data.canvas, data.config)
        : layers.get(data.id);
      if (!layer) return;
      if (data.type === 'surface') {
        layer.config = data.config;
        if (!data.canvas) layer.target = { ...material(data.config), light: layer.target.light };
      }
      if (data.type === 'press') {
        if (data.x !== null) layer.touchX = data.x;
        layer.target.light = Number(data.x !== null);
      } else if (data.rim) {
        layer.targetRim = data.rim;
      }
      layer.dirty = true;
      layers.set(data.id, layer);
    }
    if (!hidden && timer === undefined) {
      last = performance.now();
      timer = scope.setTimeout(render, 0);
    }
  };
}
