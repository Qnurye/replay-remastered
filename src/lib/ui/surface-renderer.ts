import { RIM_SAMPLES } from './glass-lighting';
import { createGlassProgram } from './glass-shader';
import { lensFit } from './lens-optics';
import {
  CRYSTAL_MARGIN, easeRim, glassContext, parseCssRgb, resizeCanvas, surfacePixels,
  type CrystalGlassConfig, type SurfaceFrame, type SurfaceMessage, type SurfaceReply,
} from './glass-surface';

function presenter(canvas: OffscreenCanvas) {
  const renderer = canvas.getContext('bitmaprenderer');
  if (renderer) return (frame: ImageBitmap) => {
    resizeCanvas(canvas, frame.width, frame.height);
    renderer.transferFromImageBitmap(frame);
  };
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('No surface context');
  return (frame: ImageBitmap) => {
    resizeCanvas(canvas, frame.width, frame.height);
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(frame, 0, 0);
    frame.close();
  };
}

function stretchFrame(frame: ImageBitmap, { radius, bottomRadius, bezel, dpr }: CrystalGlassConfig): SurfaceFrame {
  const depth = CRYSTAL_MARGIN + Math.max(radius, bottomRadius, bezel);
  return { frame, cap: Math.min(Math.ceil(depth * dpr), Math.floor((frame.height - 1) / 2)), dpr };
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

function surfaceState(config: CrystalGlassConfig, canvas?: OffscreenCanvas) {
  const rim: Uint8Array = new Uint8Array(RIM_SAMPLES * 4).fill(128);
  return {
    config, present: canvas && presenter(canvas), ready: false, waiting: false,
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
  return ({ config, current, touchX, rim }: Surface) => {
    const width = config.width + CRYSTAL_MARGIN * 2;
    const height = config.height + CRYSTAL_MARGIN * 2;
    const w = surfacePixels(config.width, config.dpr);
    const h = surfacePixels(config.height, config.dpr);
    resizeCanvas(surface, w, h);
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
    return surface.transferToImageBitmap();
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

  function post(message: SurfaceReply, transfer: Transferable[] = []) {
    scope.postMessage(message, transfer);
  }

  function deliver(id: number, layer: Surface) {
    const frame = draw(layer);
    if (layer.present) return layer.present(frame);
    layer.waiting = true;
    post({ type: 'frame', id, ...stretchFrame(frame, layer.config) }, [frame]);
  }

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
      pending ||= layer.dirty;
      if (layer.waiting) {
        layer.dirty = true;
        continue;
      }
      deliver(id, layer);
      if (!layer.ready) {
        post({ type: 'ready', id });
        layer.ready = true;
      }
    }
    if (pending) timer = scope.setTimeout(render, Math.max(0, 1000 / 120 - (performance.now() - now)));
  }

  return (data: SurfaceMessage) => {
    if (data.type === 'dispose') {
      layers.delete(data.id);
      return;
    }
    if (data.type === 'presented') {
      const layer = layers.get(data.id);
      if (!layer) return;
      layer.waiting = false;
      if (!layer.dirty) return;
    } else if (data.type === 'visibility') hidden = data.hidden;
    else {
      const layer = layers.get(data.id)
        ?? (data.type === 'surface' ? surfaceState(data.config, data.canvas) : undefined);
      if (!layer) return;
      if (data.type === 'surface') {
        layer.config = data.config;
        layer.target = { ...material(data.config), light: layer.target.light };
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
