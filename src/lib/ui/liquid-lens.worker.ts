import { lumaOfRgb, seamLighting } from './glass-lighting';
import { createGlassProgram } from './glass-shader';
import { LENS_CONTEXT, type SurfaceMessage } from './glass-surface';
import { surfaceRenderer } from './surface-renderer';
import { lensFit } from './lens-optics';
import { settleOn, type LensInput, type LensLayout as Layout, type LensMessage as Message } from './liquid-lens-client';
import { fitDockSimulation, pressDock, pullDock, releaseDock, stepDockSimulation, targetDock } from './rida-physics';

export type { LensInput } from './liquid-lens-client';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const interval = 1000 / 120;

export function createLensMachine(count: number, index = 0) {
  const position = clamp(index, 0, count - 1);
  return {
    position, target: position, velocity: 0, lift: 0, targetLift: 0, stretch: 0,
    pressed: false, dragOffset: 0, count, settled: true, settledIndex: undefined as number | undefined,
    lastMove: 0, overscroll: 0,
  };
}

type Machine = ReturnType<typeof createLensMachine>;

export function stepLensMachine(previous: Machine, input: LensInput, reducedMotion = false): Machine {
  const state = { ...previous, settledIndex: undefined } as Machine;
  const bound = (x: number) => clamp(x, 0, state.count - 1);
  if (input.type === 'down') {
    state.pressed = true;
    state.targetLift = 1;
    state.dragOffset = input.x - state.position;
    state.velocity = 0;
    state.lastMove = input.time;
    state.settled = false;
  } else if (input.type === 'move' && state.pressed) {
    const x = input.x - state.dragOffset;
    state.overscroll = x - bound(x);
    state.position = bound(x) + state.overscroll * 0.28;
    const elapsed = Math.max(interval, input.time - state.lastMove);
    state.velocity = clamp((state.position - previous.position) * 1000 / elapsed, -12, 12);
    state.lastMove = input.time;
    state.stretch = clamp(state.velocity * 0.025 + state.overscroll * 0.25, -0.35, 0.35);
  } else if (input.type === 'select' || input.type === 'up') {
    if (input.type === 'up' && input.time - state.lastMove > 70) state.velocity = 0;
    const projected = state.position + clamp(state.velocity * 0.035, -0.4, 0.4);
    state.target = bound(input.index ?? Math.round(projected));
    state.pressed = false;
    state.targetLift = state.overscroll = 0;
    state.settled = false;
  } else if (input.type === 'tick' && !state.settled) {
    let remaining = Math.min(0.05, input.seconds);
    while (remaining > 0) {
      const dt = Math.min(1 / 120, remaining);
      remaining -= dt;
      state.lift += (state.targetLift - state.lift) * (1 - Math.exp(-25 * dt));
      if (state.pressed) {
        state.velocity *= Math.exp(-18 * dt);
      } else {
        state.velocity += (340 * (state.target - state.position) - 26 * state.velocity) * dt;
        state.position += state.velocity * dt;
      }
      const stretch = clamp(state.velocity * 0.025 + state.overscroll * 0.25, -0.35, 0.35);
      state.stretch += (stretch - state.stretch) * (1 - Math.exp(-32 * dt));
    }
  }
  if (reducedMotion) {
    state.lift = state.targetLift;
    state.stretch = state.velocity = 0;
  }
  if (!state.pressed && !state.settled && (reducedMotion ||
    (Math.abs(state.position - state.target) < 0.002 && Math.abs(state.velocity) < 0.002 && state.lift < 0.01))) {
    state.position = state.settledIndex = state.target;
    state.velocity = state.stretch = state.lift = 0;
    state.settled = true;
  }
  return state;
}

type Frame = ReturnType<typeof stepDockSimulation>;
type Draw = (layout: Layout, frame: Frame, labels?: ImageBitmap) => void;

function webgl(gl: WebGLRenderingContext | WebGL2RenderingContext, modern: boolean): Draw {
  const uniform = createGlassProgram(gl, modern, 'interactive');
  const parser = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  function rgbOf(css: string): [number, number, number] {
    parser.fillStyle = css;
    const normalized = parser.fillStyle;
    if (normalized.startsWith('#') && normalized.length === 7) {
      const rgb = Number.parseInt(normalized.slice(1), 16);
      return [rgb >> 16, (rgb >> 8) & 255, rgb & 255];
    }
    parser.clearRect(0, 0, 1, 1);
    parser.fillRect(0, 0, 1, 1);
    const [r, g, b] = parser.getImageData(0, 0, 1, 1).data;
    return [r, g, b];
  }
  let palette = '';
  let lumas = [0.5, 0.5];
  return (layout, frame, labels) => {
    const colors = layout.mode === 'handle'
      ? [layout.leftColor, layout.rightColor, '#ffffff']
      : [layout.bgColor, layout.inkColor, layout.accentColor];
    if (palette !== colors.join('|')) {
      palette = colors.join('|');
      const channels = colors.map(rgbOf);
      channels.forEach(([r, g, b], i) => gl.uniform3f(uniform(['paper', 'ink', 'accent'][i]), r / 255, g / 255, b / 255));
      lumas = channels.map(([r, g, b]) => lumaOfRgb(r, g, b));
    }
    const lighting = layout.mode === 'handle' ? seamLighting(lumas[0], lumas[1], layout.seamPercent) : undefined;
    const [axisX, axisY] = lighting?.axis ?? [0, -1];
    gl.uniform2f(uniform('lightAxis'), axisX, axisY);
    gl.uniform1f(uniform('leftLuma'), lighting?.left ?? 1);
    gl.uniform1f(uniform('rightLuma'), lighting?.right ?? 1);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (labels) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, labels);
      labels.close();
    }
    const handle = layout.mode === 'handle';
    const margin = handle ? 14 : 24;
    const { lens, bar, pill } = frame;
    const radius = Math.min(lens.width / frame.aspect, lens.height) / 2;
    gl.uniform2f(uniform('viewport'), layout.width, layout.height);
    gl.uniform2f(uniform('center'), margin + lens.x, margin + lens.y);
    gl.uniform2f(uniform('size'), lens.width, lens.height);
    gl.uniform2f(uniform('lensCorner'), radius * frame.aspect, radius);
    gl.uniform2f(uniform('dockCenter'), margin + bar.x, margin + bar.y);
    gl.uniform2f(uniform('dockSize'), bar.width, bar.height);
    gl.uniform2f(uniform('pillCenter'), margin + pill.x, margin + pill.y);
    gl.uniform2f(uniform('pillSize'), pill.width, pill.height);
    gl.uniform1f(uniform('pixel'), 1 / layout.dpr);
    gl.uniform1f(uniform('fit'), handle ? 1 : lensFit(layout.width - 48));
    gl.uniform1f(uniform('handle'), Number(handle));
    gl.uniform1f(uniform('dark'), Number(handle || layout.isDark));
    gl.uniform1f(uniform('chroma'), Number(!layout.reducedChroma));
    gl.uniform1f(uniform('strength'), frame.lift);
    gl.uniform1f(uniform('presence'), frame.lensAlpha);
    gl.uniform1f(uniform('pillAlpha'), frame.pillAlpha);
    gl.uniform1f(uniform('light'), frame.light);
    gl.uniform1f(uniform('touchX'), margin + frame.touchX);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

export { LENS_CONTEXT };

function renderer(surface: OffscreenCanvas): Draw {
  const modern = surface.getContext('webgl2', LENS_CONTEXT);
  const gl = modern ?? surface.getContext('webgl', LENS_CONTEXT);
  if (gl) {
    surface.addEventListener('webglcontextlost', () => self.postMessage('failed'));
    return webgl(gl, Boolean(modern));
  }
  const ctx = surface.getContext('2d');
  if (!ctx) throw Error('Canvas unavailable');
  let bitmap: ImageBitmap | undefined;
  return (layout, frame, labels) => {
    if (labels) {
      bitmap?.close();
      bitmap = labels;
    }
    const margin = layout.mode === 'handle' ? 14 : 24;
    ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    ctx.clearRect(0, 0, layout.width, layout.height);
    ctx.translate(margin, margin);
    const shape = (box: Frame['bar'], fill: string, alpha: number) => {
      ctx.beginPath();
      ctx.roundRect(box.x - box.width / 2, box.y - box.height / 2, box.width, box.height, 100);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = '#ffffff66';
      ctx.stroke();
    };
    const { bar, pill, lens } = frame;
    if (layout.mode === 'segmented') {
      shape(bar, layout.bgColor, 0.92);
      shape(pill, layout.isDark ? '#ffffff33' : '#00000014', frame.pillAlpha);
    }
    shape(lens, '#ffffff22', frame.lensAlpha);
    ctx.globalAlpha = 1;
    if (bitmap) ctx.drawImage(bitmap, bar.x - bar.width / 2, bar.y - bar.height / 2, bar.width, bar.height);
  };
}

function run(scope: DedicatedWorkerGlobalScope) {
  let surface: OffscreenCanvas;
  let draw: Draw;
  let layout: Layout;
  let dock: ReturnType<typeof fitDockSimulation>;
  let labels: ImageBitmap | undefined;
  let timer: number | undefined;
  let last = 0;
  let deadline = 0;
  let ready = false;
  let velocityUntil = 0;
  let origin = 0;
  let pressedIndex = 0;

  function render() {
    timer = undefined;
    const now = performance.now();
    if (now > velocityUntil) dock.velocity = 0;
    let seconds = clamp((now - last) / 1000, 0.001, 0.05);
    last = now;
    const steps = Math.ceil(seconds * 120);
    seconds /= steps;
    let frame = stepDockSimulation(dock, seconds);
    for (let i = 1; i < steps; i++) frame = stepDockSimulation(dock, seconds);
    draw(layout, frame, labels);
    labels = undefined;
    if (!ready) {
      ready = true;
      scope.postMessage('ready');
    }
    if (frame.moving || dock.velocity) {
      deadline = Math.max(now, deadline + interval);
      timer = scope.setTimeout(render, Math.max(0, deadline - performance.now()));
    }
  }

  function fitDock(next: Layout, index: number) {
    const handle = next.mode === 'handle';
    const padding = handle ? 28 : 48;
    dock = fitDockSimulation(ready ? dock : null, next.width - padding, next.height - padding,
      handle ? 1 : next.count, index, handle);
  }

  function configure(data: Extract<Message, { type: 'layout' }>) {
    const next = data.layout;
    layout = next;
    if (data.canvas) {
      surface = data.canvas;
      draw = renderer(surface);
    }
    fit(next);
    adoptLabels(data.labelBitmap);
    fitDock(next, next.mode === 'handle' ? 0 : next.index);
    if (next.mode === 'handle') {
      if (next.dragging !== dock.pressed) {
        if (next.dragging) pressDock(dock, 0);
        else releaseDock(dock, 0);
      }
      dock.velocity = next.dragging ? next.velocity * 1000 : 0;
      velocityUntil = performance.now() + 60;
    } else {
      settleOn(dock, next.index);
    }
  }

  function fit(next: Layout) {
    const width = Math.max(1, Math.round(next.width * next.dpr));
    const height = Math.max(1, Math.round(next.height * next.dpr));
    if (surface.width !== width) surface.width = width;
    if (surface.height !== height) surface.height = height;
  }

  function adoptLabels(bitmap: ImageBitmap | undefined) {
    if (!bitmap) return;
    labels?.close();
    labels = bitmap;
  }

  let paintSurface: ReturnType<typeof surfaceRenderer> | undefined;
  scope.onmessage = ({ data }: MessageEvent<Message | SurfaceMessage>) => {
    if (data.type === 'visibility' || 'id' in data) {
      paintSurface ??= surfaceRenderer(scope);
      paintSurface(data);
      return;
    }
    if (data.type === 'pause') {
      scope.clearTimeout(timer);
      timer = undefined;
      ready = false;
      return;
    }
    if (data.type === 'layout') configure(data);
    else if (data.type === 'labels') {
      adoptLabels(data.labelBitmap);
      if (!ready) return;
    } else if (!ready || layout.mode !== 'segmented') return;
    else if (data.type === 'down') {
      origin = data.x;
      pressedIndex = data.index ?? layout.index;
      pressDock(dock, pressedIndex);
      pullDock(dock, data.x, data.y ?? dock.height / 2);
    } else if (data.type === 'move' && dock.pressed) {
      targetDock(dock, clamp(pressedIndex + (data.x - origin) / dock.extent, 0, dock.count - 1), true);
      pullDock(dock, data.x, data.y ?? dock.height / 2);
    } else if (data.type === 'up') {
      const index = clamp(data.index ?? layout.index, 0, layout.count - 1);
      releaseDock(dock, index, data.dragged);
      fitDock(layout, index);
    } else if (data.type === 'select') {
      layout = { ...layout, index: data.index };
      settleOn(dock, data.index);
    }
    if (timer === undefined) {
      deadline = performance.now();
      last = deadline - interval;
      render();
    }
  };
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') {
  run(self as unknown as DedicatedWorkerGlobalScope);
}
