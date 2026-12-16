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
export type LensInput =
  | { type: 'down' | 'move'; x: number; time: number }
  | { type: 'up'; time: number; index?: number }
  | { type: 'select'; index: number }
  | { type: 'tick'; seconds: number };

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

type Settings =
  | { mode: 'segmented'; count: number; index: number; bgColor: string; inkColor: string; accentColor: string }
  | { mode: 'handle'; leftColor: string; rightColor: string; dragging: boolean; velocity: number; seamPercent: number };

type Layout = Settings & { width: number; height: number; dpr: number; reducedChroma: boolean };
type Message = LensInput | { type: 'layout'; layout: Layout; canvas?: OffscreenCanvas };

export function connectLens(canvas: HTMLCanvasElement, makeWorker: () => Worker,
  settings: () => Settings, show: (active: boolean) => void) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const transparency = matchMedia('(prefers-reduced-transparency: reduce)');
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  let worker: Worker | undefined;
  let failed = false;
  function stop() {
    worker?.terminate();
    worker = undefined;
    failed = true;
    show(false);
  }
  let lastLayout = '';
  function update() {
    const config = settings();
    if (failed || typeof OffscreenCanvas === 'undefined' || typeof canvas.transferControlToOffscreen !== 'function') return;
    if (motion.matches) {
      lastLayout = '';
      show(false);
      worker?.postMessage({ type: 'pause' });
      return;
    }
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    try {
      const layout = { ...config, width, height, dpr: devicePixelRatio, reducedChroma: transparency.matches };
      const key = JSON.stringify(layout);
      if (key === lastLayout) return;
      lastLayout = key;
      if (!worker) {
        worker = makeWorker();
        worker.onerror = stop;
        worker.onmessage = ({ data }) => {
          if (data === 'ready') show(!motion.matches);
          if (data === 'failed') stop();
        };
        const surface = canvas.transferControlToOffscreen();
        worker.postMessage({ type: 'layout', layout, canvas: surface }, [surface]);
      } else {
        worker.postMessage({ type: 'layout', layout });
      }
    } catch {
      stop();
    }
  }
  const resize = new ResizeObserver(update);
  resize.observe(canvas);
  const theme = new MutationObserver(update);
  for (let node = canvas.parentElement; node; node = node.parentElement) {
    theme.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
  }
  const queries = [motion, transparency, scheme];
  for (const query of queries) query.addEventListener('change', update);
  window.addEventListener('resize', update);
  update();
  return {
    update,
    input(event: LensInput) {
      if (!motion.matches) worker?.postMessage(event);
    },
    destroy() {
      resize.disconnect();
      theme.disconnect();
      for (const query of queries) query.removeEventListener('change', update);
      window.removeEventListener('resize', update);
      stop();
    },
  };
}

const fragment = `
precision highp float;
uniform vec2 center, halfSize;
uniform vec3 paper, ink, accent;
uniform float handle, seam, chroma, speed, lift, pixel;
vec3 backdrop(vec2 uv) {
  if (handle > 0.5) {
    float split = smoothstep(seam - .05, seam + .05, uv.x);
    return mix(paper, ink, split) * (.78 + .12 * uv.y);
  }
  float wave = .5 + .5 * sin(uv.x * 4. + uv.y * 2.);
  return mix(mix(paper, ink, .12 + .06 * uv.y), accent, .08 + .13 * wave);
}
void main() {
  vec2 p = gl_FragCoord.xy * pixel - center;
  float radius = min(halfSize.x, halfSize.y);
  vec2 axis = halfSize - radius;
  vec2 delta = p - clamp(p, -axis, axis);
  float distanceToEdge = length(delta) - radius;
  float coverage = 1. - smoothstep(-pixel, pixel, distanceToEdge);
  float halo = .18 * exp(-max(distanceToEdge, 0.) * .77);
  if (distanceToEdge > pixel) {
    OUTPUT = vec4(accent, halo);
    return;
  }
  float bevel = smoothstep(-radius * .62, 0., distanceToEdge);
  vec2 slope = delta / max(.001, length(delta)) * bevel;
  vec3 normal = normalize(vec3(slope, sqrt(max(.001, 1. - dot(slope, slope)))));
  vec2 uv = (p - slope * radius * .4) / halfSize / (1. + lift * .09);
  vec2 offset = chroma * slope * .047;
  vec3 color = backdrop(uv);
  if (chroma > .5) {
    color.r = backdrop(uv + offset).r;
    color.b = backdrop(uv - offset).b;
  }
  float light = max(0., dot(normal.xy, vec2(-.7071, .7071)));
  float fresnel = pow(1. - normal.z, 2.);
  float rim = exp(-abs(distanceToEdge + .65) * 1.5);
  float glint = pow(max(0., normal.y), 8.);
  float caustic = exp(-7. * length(uv - vec2(speed * .46, -.64)));
  float darkness = 1. - smoothstep(.3, .7, dot(paper, vec3(.2126, .7152, .0722)));
  color *= 1. - bevel * .16 - .13 * (1. - darkness) * rim;
  color += accent * caustic * (.3 + .25 * lift);
  color += (.16 + .48 * light) * (fresnel + rim) + glint * .26;
  OUTPUT = vec4(color, mix(halo, .88 + .1 * bevel, coverage));
}`;

type Frame = { x: number; y: number; w: number; h: number; lift: number; speed: number };
type Draw = (layout: Layout, frame: Frame) => void;

function webgl(gl: WebGLRenderingContext | WebGL2RenderingContext, modern: boolean): Draw {
  const program = gl.createProgram()!;
  function compile(type: number, source: string) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) ?? 'Shader');
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  compile(gl.VERTEX_SHADER, (modern ? '#version 300 es\nin' : 'attribute') +
    ' vec2 point; void main(){ gl_Position = vec4(point, 0., 1.); }');
  compile(gl.FRAGMENT_SHADER, (modern ? '#version 300 es\nout highp vec4 result;\n' : '') +
    fragment.replaceAll('OUTPUT', modern ? 'result' : 'gl_FragColor'));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) ?? 'Link');
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const point = gl.getAttribLocation(program, 'point');
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
  const locations = new Map<string, WebGLUniformLocation | null>();
  function uniform(name: string) {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name)!;
  }
  const parser = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  function color(name: string, css: string) {
    parser.fillStyle = css;
    const normalized = parser.fillStyle;
    if (normalized.startsWith('#') && normalized.length === 7) {
      const rgb = Number.parseInt(normalized.slice(1), 16);
      gl.uniform3f(uniform(name), (rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255);
      return;
    }
    parser.clearRect(0, 0, 1, 1);
    parser.fillRect(0, 0, 1, 1);
    const [r, g, b] = parser.getImageData(0, 0, 1, 1).data;
    gl.uniform3f(uniform(name), r / 255, g / 255, b / 255);
  }
  let palette = '';
  return (layout, frame) => {
    const colors = layout.mode === 'handle'
      ? [layout.leftColor, layout.rightColor, '#ffffff']
      : [layout.bgColor, layout.inkColor, layout.accentColor];
    if (palette !== colors.join('|')) {
      palette = colors.join('|');
      colors.forEach((css, i) => color(['paper', 'ink', 'accent'][i], css));
    }
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(uniform('center'), frame.x, frame.y);
    gl.uniform2f(uniform('halfSize'), frame.w / 2, frame.h / 2);
    gl.uniform1f(uniform('pixel'), 1 / layout.dpr);
    gl.uniform1f(uniform('handle'), Number(layout.mode === 'handle'));
    gl.uniform1f(uniform('seam'), layout.mode === 'handle' ? (layout.seamPercent - 50) / 100 : 0);
    gl.uniform1f(uniform('chroma'), Number(!layout.reducedChroma));
    gl.uniform1f(uniform('speed'), frame.speed);
    gl.uniform1f(uniform('lift'), frame.lift);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

function renderer(surface: OffscreenCanvas): Draw {
  const attributes = { alpha: true, premultipliedAlpha: false };
  const modern = surface.getContext('webgl2', attributes);
  const gl = modern ?? surface.getContext('webgl', attributes);
  if (gl) {
    surface.addEventListener('webglcontextlost', () => self.postMessage('failed'));
    return webgl(gl, Boolean(modern));
  }
  const ctx = surface.getContext('2d');
  if (!ctx) throw Error('Canvas unavailable');
  return (layout, { x, y, w, h }) => {
    ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    ctx.clearRect(0, 0, layout.width, layout.height);
    const gradient = ctx.createLinearGradient(x - w / 2, y, x + w / 2, y);
    if (layout.mode === 'handle') {
      const seam = clamp(layout.seamPercent / 100, 0.08, 0.92);
      gradient.addColorStop(seam - 0.08, layout.leftColor);
      gradient.addColorStop(seam + 0.08, layout.rightColor);
    } else {
      gradient.addColorStop(0, layout.accentColor);
      gradient.addColorStop(0.1, layout.bgColor);
      gradient.addColorStop(0.9, layout.bgColor);
      gradient.addColorStop(1, layout.accentColor);
    }
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, Math.min(w, h) / 2);
    ctx.globalAlpha = 0.84;
    ctx.fillStyle = gradient;
    ctx.fill();
    const sheen = ctx.createLinearGradient(x, y - h / 2, x, y + h / 2);
    sheen.addColorStop(0, '#ffffff88');
    sheen.addColorStop(0.45, '#ffffff12');
    sheen.addColorStop(1, '#00000022');
    ctx.fillStyle = sheen;
    ctx.fill();
    ctx.strokeStyle = '#ffffffaa';
    ctx.stroke();
  };
}

function run(scope: DedicatedWorkerGlobalScope) {
  let surface: OffscreenCanvas;
  let draw: Draw;
  let layout: Layout;
  let state = createLensMachine(1);
  let timer: number | undefined;
  let last = 0;
  let deadline = 0;
  let ready = false;

  function render() {
    timer = undefined;
    const now = performance.now();
    const seconds = (now - last) / 1000;
    last = now;
    const { width, height } = layout;
    let moving: boolean;
    let frame: Frame;
    if (layout.mode === 'handle') {
      const lift = Number(layout.dragging);
      const stretch = layout.dragging ? clamp(layout.velocity * 0.055, -0.15, 0.15) : 0;
      state.lift += (lift - state.lift) * (1 - Math.exp(-28 * seconds));
      state.stretch += (stretch - state.stretch) * (1 - Math.exp(-36 * seconds));
      moving = Math.abs(state.lift - lift) + Math.abs(state.stretch - stretch) > 0.001;
      const scale = 1 + state.lift * 0.09;
      frame = { x: 22, y: 29, w: 34 * scale * (1 + Math.abs(state.stretch)),
        h: 48 * scale * (1 - Math.abs(state.stretch) * 0.42), lift: state.lift, speed: state.stretch / 0.15 };
    } else {
      state = stepLensMachine(state, { type: 'tick', seconds });
      if (state.settledIndex !== undefined) scope.postMessage({ settledIndex: state.settledIndex });
      moving = state.pressed ? state.lift < 0.999 || Math.abs(state.velocity) > 0.002 : !state.settled;
      const extent = (width - 18) / layout.count;
      const scale = 1 + state.lift * 0.09;
      const w = Math.min(width - 2, extent * (scale + Math.abs(state.stretch) * 0.55));
      const center = 9 + (state.position + 0.5 + state.stretch * 0.18) * extent;
      frame = { x: clamp(center, w / 2 + 1, width - w / 2 - 1), y: height / 2,
        w, h: (height - 18) * scale * (1 - Math.abs(state.stretch) * 0.24),
        lift: state.lift, speed: state.stretch / 0.35 };
    }
    draw(layout, frame);
    if (!ready) {
      ready = true;
      scope.postMessage('ready');
    }
    if (moving) {
      deadline = Math.max(now, deadline + interval);
      timer = scope.setTimeout(render, Math.max(0, deadline - performance.now()));
    }
  }

  scope.onmessage = ({ data }: MessageEvent<Message | { type: 'pause' }>) => {
    if (data.type === 'pause') {
      scope.clearTimeout(timer);
      timer = undefined;
      ready = false;
      return;
    }
    if (data.type === 'layout') {
      layout = data.layout;
      if (data.canvas) {
        surface = data.canvas;
        draw = renderer(surface);
      }
      const width = Math.round(layout.width * layout.dpr);
      const height = Math.round(layout.height * layout.dpr);
      if (surface.width !== width) surface.width = width;
      if (surface.height !== height) surface.height = height;
      if (layout.mode === 'segmented') {
        if (!ready || state.count !== layout.count) state = createLensMachine(layout.count, layout.index);
        else if (!state.pressed && state.target !== layout.index) {
          state = stepLensMachine(state, { type: 'select', index: layout.index });
        }
      }
    } else {
      if (!layout || !ready) return;
      state = stepLensMachine(state, data);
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
