import { createDockSimulation, pressDock, pullDock, releaseDock, stepDockSimulation, targetDock } from './rida-physics';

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
  | { type: 'down' | 'move'; x: number; y?: number; index?: number; time: number }
  | { type: 'up'; x?: number; y?: number; dragged?: boolean; time: number; index?: number }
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
  | { mode: 'segmented'; count: number; index: number; bgColor: string; inkColor: string; accentColor: string; isDark: boolean; labels: string }
  | { mode: 'handle'; leftColor: string; rightColor: string; dragging: boolean; velocity: number; seamPercent: number };

type Layout = Settings & { width: number; height: number; dpr: number; reducedChroma: boolean };
type Message = LensInput | { type: 'layout'; layout: Layout; canvas?: OffscreenCanvas; labelBitmap?: ImageBitmap };

export function connectLens(canvas: HTMLCanvasElement, makeWorker: () => Worker,
  settings: () => Settings, show: (active: boolean) => void, rasterize?: (dpr: number) => ImageBitmap | undefined) {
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
    const host = canvas.parentElement;
    if (!width || !height || (host && (!host.clientWidth || !host.clientHeight))) return;
    const minPadding = config.mode === 'handle' ? 28 : 48;
    if (width <= minPadding || height <= minPadding) return;
    try {
      const layout = { ...config, width, height, dpr: devicePixelRatio, reducedChroma: transparency.matches };
      const key = JSON.stringify(layout);
      if (key === lastLayout) return;
      const labelBitmap = rasterize?.(layout.dpr);
      if (rasterize && !labelBitmap) return;
      lastLayout = key;
      const transfer: Transferable[] = labelBitmap ? [labelBitmap] : [];
      let surface: OffscreenCanvas | undefined;
      if (!worker) {
        worker = makeWorker();
        worker.onerror = stop;
        worker.onmessage = ({ data }) => {
          if (data === 'ready') show(!motion.matches);
          if (data === 'failed') stop();
        };
        surface = canvas.transferControlToOffscreen();
        transfer.push(surface);
      }
      worker.postMessage({ type: 'layout', layout, canvas: surface, labelBitmap }, transfer);
    } catch {
      stop();
    }
  }
  const resize = new ResizeObserver(update);
  resize.observe(canvas);
  const theme = new MutationObserver(update);
  for (let node = canvas.parentElement; node; node = node.parentElement) {
    theme.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-surface'] });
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
uniform sampler2D labelTexture;
uniform vec2 viewport, center, size, lensCorner, dockCenter, dockSize, pillCenter, pillSize;
uniform vec3 paper, ink, accent;
uniform float pixel, dark, handle, strength, presence, pillAlpha, chroma, light, touchX, fit;
const vec2 glassLightAxis = vec2(0.0, -1.0);
const vec3 glassLight = vec3(0.0, -1.0, 0.0);
const float glassShinePower = 3.0, glassBevel = 1.2, glassBevelCurve = 1.0;
const float glassShade = 0.019, glassShadeStart = 0.0, glassShadePeak = 7.0, glassShadeEnd = 18.0;
const float glassSideShade = 0.019, glassSideShadeStart = 5.0, glassSideShadeEnd = 17.0;
const float glassSheenDepth = 6.0, glassSheenFalloff = 1.0;
const float glassEdge = 0.34, glassEdgeWidth = 0.85, glassEdgeFocus = 1.0;
const float barEdgeFalloff = 8.0, swirlAmount = 0.0, swirlShare = 0.0;
#define glassShine mix(0.125, 0.17, dark)
#define glassGlint glassShine
#define glassSheen mix(0.075, 0.055, dark)
#define glassExitSheen glassSheen
#define glassEdgeCap (0.3 * (1.0 - dark))
#define barBezel (36.0 * fit)
#define shadow (mix(0.06, 0.16, dark) * presence)
#define shadowOffset (6.0 * fit)
#define shadowRadius (9.0 * fit)
#define shadowBand (0.9 * min(lensCorner.x, lensCorner.y))

float capsule(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - (halfSize - radius);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

float scaledCapsule(vec2 p, vec2 halfSize, vec2 corner, out vec2 q) {
  vec2 cap = max(corner, vec2(0.0001));
  q = abs(p) - (halfSize - cap);
  if (q.x > 0.0 && q.y > 0.0) {
    vec2 along = q / cap;
    float reach = length(along);
    return reach * (reach - 1.0) / max(length(along / cap), 0.000001);
  }
  if (q.x > 0.0) return q.x - cap.x;
  if (q.y > 0.0) return q.y - cap.y;
  return max(q.x - cap.x, q.y - cap.y);
}

float bevelGleam(vec2 normal, float tilt, vec3 light) {
  vec3 surface = vec3(normal * sin(tilt), cos(tilt));
  return pow(max(dot(surface, light), 0.0), glassShinePower);
}

void glassFinishAffine(vec2 normal, float within, float amount, out float mul, out float add) {
  mul = 1.0;
  add = 0.0;
  if (amount <= 0.0) return;
  float reach = max(max(glassShadeEnd, glassSideShadeEnd), max(glassBevel, glassSheenDepth));
  if (within >= reach) {
    if (glassLight.z > 0.0) {
      add = (glassShine + glassGlint) * pow(glassLight.z, glassShinePower) * amount;
    }
    return;
  }
  float facing = dot(normal, glassLightAxis);
  float darken = 0.0;
  if (within < glassShadeEnd && facing > 0.0) {
    float bump = smoothstep(glassShadeStart, glassShadePeak, within) * (1.0 - smoothstep(glassShadePeak, glassShadeEnd, within));
    darken += glassShade * facing * bump;
  }
  if (within < glassSideShadeEnd) {
    float flank = 1.0 - abs(facing);
    float flankBand = 1.0 - smoothstep(glassSideShadeStart, glassSideShadeEnd, within);
    darken += glassSideShade * flank * flankBand;
  }
  if (darken > 0.0) {
    mul *= 1.0 - clamp(amount * darken, 0.0, 1.0);
  }
  if (within < glassSheenDepth) {
    float entry = facing > 0.0 ? pow(facing, glassShinePower) : 0.0;
    float exit = facing < 0.0 ? pow(-facing, glassShinePower) : 0.0;
    float carried = pow(1.0 - clamp(within / max(glassSheenDepth, 0.001), 0.0, 1.0), glassSheenFalloff);
    float sheen = (glassSheen * entry + glassExitSheen * exit) * carried;
    float s = clamp(sheen * amount, 0.0, 1.0);
    mul *= (1.0 - s);
    add = add * (1.0 - s) + s;
  }
  float gleam = 0.0;
  if (within < glassBevel) {
    float tilt = pow(1.0 - clamp(within / max(glassBevel, 0.001), 0.0, 1.0), glassBevelCurve) * 1.5707963;
    gleam = glassShine * bevelGleam(normal, tilt, glassLight) + glassGlint * bevelGleam(normal, tilt, vec3(-glassLight.xy, glassLight.z));
  } else if (glassLight.z > 0.0) {
    gleam = (glassShine + glassGlint) * pow(glassLight.z, glassShinePower);
  }
  add += gleam * amount;
}

vec3 glassFinish(vec3 seen, vec2 normal, float within, float amount) {
  if (amount <= 0.0) return seen;
  float mul;
  float add;
  glassFinishAffine(normal, within, amount, mul, add);
  return min(seen * mul + add, vec3(1.0));
}

float glassHairline(vec2 normal, float outside) {
  if (outside <= -0.5 || outside >= max(glassEdgeWidth, 0.001)) return 0.0;
  float flank = 1.0 - abs(dot(normal, glassLightAxis));
  float band = clamp(outside + 0.5, 0.0, 1.0) * (1.0 - smoothstep(0.0, max(glassEdgeWidth, 0.001), outside));
  return clamp(glassEdge * mix(glassEdgeCap, 1.0, pow(flank, glassEdgeFocus)) * band, 0.0, 1.0);
}

float gaussianEdge(float x) {
  float a = abs(x) * 0.70710678;
  float t = 1.0 + a * (0.278393 + a * (0.230389 + a * (0.000972 + a * 0.078108)));
  float e = 1.0 - 1.0 / (t * t * t * t);
  return 0.5 * (1.0 + sign(x) * e);
}

float shapeDistance(vec2 p, vec2 halfSize, float corner, out vec2 normal) {
  float radius = min(min(halfSize.x, halfSize.y), corner);
  vec2 q = abs(p) - (halfSize - radius);
  vec2 spine = max(q, 0.0);
  normal = vec2(0.0, 1.0);
  if (length(spine) > 0.0001) {
    normal = normalize(spine) * sign(p + vec2(0.00001));
  } else if (q.x > q.y) {
    normal = vec2(sign(p.x + 0.00001), 0.0);
  } else {
    normal = vec2(0.0, sign(p.y + 0.00001));
  }
  return length(spine) + min(max(q.x, q.y), 0.0) - radius;
}

vec3 boundedFringe(vec3 split, vec3 middle, float limit) {
  return middle + clamp(split - middle, -limit, limit);
}

void glassRefraction(vec2 p, vec2 normal, float within, float radius, float bend, vec2 lens, out vec2 shiftGreen, out float spread, out float edge) {
  float band = clamp(barBezel, 1.0, radius);
  edge = 1.0 - clamp(within / band, 0.0, 1.0);
  shiftGreen = vec2(0.0);
  spread = 0.0;
  if (edge > 0.0 && bend > 0.0) {
    float curve = pow(edge, barEdgeFalloff);
    float pull = radius * (lens.x - 1.0) * curve * bend;
    spread = lens.y * curve * bend;
    vec2 tangent = vec2(-normal.y, normal.x);
    float swirl = swirlAmount != 0.0 ? swirlAmount * sin(dot(p, tangent) / max(radius, 1.0) * 3.14159) * curve : 0.0;
    shiftGreen = normal * pull + tangent * swirl * pull * swirlShare;
  }
}

float lensShadowAt(vec2 here) {
  if (shadow <= 0.0) return 0.0;
  vec2 halfSize = size * 0.5;
  vec2 corner = min(lensCorner, halfSize);
  if (min(corner.x, corner.y) <= 0.0) return 0.0;
  vec2 p = here - center;
  vec2 dropped;
  float dropDistance = scaledCapsule(p - vec2(0.0, shadowOffset), halfSize, corner, dropped);
  float sigma = max(shadowRadius, 0.001);
  float ring = gaussianEdge((dropDistance + shadowBand) / sigma) - gaussianEdge(dropDistance / sigma);
  return shadow * ring;
}

vec4 over(vec4 topLayer, vec4 base) {
  return topLayer + base * (1.0 - topLayer.a);
}

vec4 pillAt(vec2 at) {
  vec2 halfSize = pillSize * 0.5;
  vec2 q;
  float d = scaledCapsule(at - pillCenter, halfSize, vec2(min(halfSize.x, halfSize.y)), q);
  float lift = 1.0 - 0.17 * clamp((at.y - pillCenter.y) / halfSize.y, -1.0, 1.0);
  float alpha = mix(0.075, 0.16, dark) * lift * pillAlpha * clamp(0.5 - d, 0.0, 1.0);
  return vec4(vec3(dark), 1.0) * alpha;
}

vec3 bodyTone(vec3 seen, float lifted) {
  vec3 lift = vec3(mix(151.0, 40.0, dark) / 255.0);
  float gain = mix(0.4, 0.85, dark);
  float curve = 0.34 * dark;
  float saturation = mix(0.9, 1.2, dark);
  vec3 weights = vec3(0.2126, 0.7152, 0.0722);
  float luma = dot(seen, weights);
  vec3 toned = seen + lift * lifted + luma * (gain - curve * luma) - luma;
  float tonedLuma = dot(toned, weights);
  return clamp(vec3(tonedLuma) + (toned - vec3(tonedLuma)) * saturation, 0.0, 1.0);
}

float barCast(vec2 at) {
  float d = capsule(at - dockCenter - vec2(0.0, 7.0), dockSize * 0.5, dockSize.y * 0.5);
  return 0.012 * (1.0 - gaussianEdge(d / 2.2));
}

vec4 barGround(vec2 at) {
  vec2 normal;
  vec2 p = at - dockCenter;
  float radius = dockSize.y * 0.5;
  float d = shapeDistance(p, dockSize * 0.5, radius, normal);
  float cover = clamp(0.5 - d, 0.0, 1.0);
  float rim = glassHairline(normal, d);
  if (cover <= 0.0) return vec4(rim);
  float within = max(-d, 0.0);
  vec2 shift;
  float spread, edge;
  glassRefraction(p, normal, within, radius, 1.0, vec2(0.68, 0.0), shift, spread, edge);
  vec2 uv = (p + shift) / dockSize + 0.5;
  float glow = light * (1.0 - smoothstep(0.0, 130.0, abs(at.x - touchX)));
  vec3 frost = mix(paper, ink, 0.018 + 0.012 * (1.0 - uv.y));
  frost = mix(frost, accent, 0.015 + 0.035 * glow);
  vec3 tone = bodyTone(frost, 1.0 + mix(0.008, 0.043, dark) * glow);
  vec3 ground = glassFinish(tone, normal, within, 1.0);
  vec4 base = over(pillAt(at), vec4(ground, 1.0));
  vec4 label = SAMPLE(labelTexture, p / dockSize + 0.5);
  return over(vec4(rim), over(label, base) * cover);
}

vec4 lensSource(vec2 at) {
  if (handle > 0.5) {
    float seam = at.x - viewport.x * 0.5;
    float line = 1.0 - smoothstep(0.5 - pixel * 0.5, 0.5 + pixel * 0.5, abs(seam));
    return vec4(mix(mix(paper, ink, step(0.0, seam)), vec3(1.0), line), line);
  }
  vec4 bar = barGround(at);
  return vec4(bar.rgb + paper * (1.0 - bar.a), 1.0);
}

vec4 navColor(vec2 here) {
  vec4 plain = vec4(0.0);
  if (handle < 0.5) plain = over(barGround(here), vec4(0.0, 0.0, 0.0, barCast(here)));
  if (presence <= 0.0) return plain;
  vec2 halfSize = size * 0.5;
  vec2 p = here - center;
  vec2 corner = min(lensCorner, halfSize);
  float radius = min(corner.x, corner.y);
  vec2 q;
  float d = scaledCapsule(p, halfSize, corner, q);
  float coverage = clamp(0.5 - d, 0.0, 1.0);
  vec4 shaded = over(vec4(0.0, 0.0, 0.0, lensShadowAt(here) * (1.0 - coverage)), plain);
  if (d >= 0.85) return shaded;
  float bend = mix(strength, 1.0, handle);
  float within = max(-d, 0.0);
  vec2 spine = max(q, 0.0);
  vec2 normal = vec2(0.0, 1.0);
  if (length(spine) > 0.0001) {
    normal = normalize(spine * (radius * radius) / max(corner * corner, vec2(0.000001))) * sign(p + vec2(0.00001));
  } else if (q.x > q.y) {
    normal = vec2(sign(p.x + 0.00001), 0.0);
  } else {
    normal = vec2(0.0, sign(p.y + 0.00001));
  }
  float band = clamp(barBezel, 1.0, radius);
  float edge = 1.0 - clamp(within / band, 0.0, 1.0);
  float curve = pow(edge, 8.0);
  vec2 inner = p * mix(1.0, 0.903, bend);
  vec2 shiftGreen = normal * band * (0.68 - 1.0) * curve * bend;
  float split = chroma * 0.44 * 6.0 * curve * bend;
  vec2 shiftRed = shiftGreen - normal * split;
  vec2 shiftBlue = shiftGreen + normal * split;
  vec2 base = center + inner;
  vec4 middle = lensSource(base + shiftGreen);
  vec3 seen = middle.rgb;
  if (split > 0.001) {
    vec3 channels = vec3(lensSource(base + shiftRed).r, middle.g, lensSource(base + shiftBlue).b);
    seen = boundedFringe(channels, middle.rgb, 0.44);
  }
  float finish = smoothstep(0.0, 0.35, bend);
  float lineAlpha = (1.0 - smoothstep(0.0, pixel * 0.9, within)) * 0.45 * mix(1.6, 0.4, dark) * finish;
  vec3 edgeColor = mix(vec3(0.7, 0.7, 0.72), vec3(0.75, 0.75, 0.78), dark);
  vec3 lens = mix(glassFinish(seen, normal, within, finish), edgeColor, lineAlpha);
  float alpha = handle > 0.5 ? min(1.0, 0.08 + middle.a * 0.84 + edge * edge * 0.8) : 1.0;
  vec4 resultColor = over(vec4(lens, 1.0) * alpha * coverage * presence, shaded);
  return over(vec4(glassHairline(normal, d) * presence), resultColor);
}

void main() {
  OUTPUT = navColor(vec2(gl_FragCoord.x * pixel, viewport.y - gl_FragCoord.y * pixel));
}
`;

type Frame = ReturnType<typeof stepDockSimulation>;
type Draw = (layout: Layout, frame: Frame, labels?: ImageBitmap) => void;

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
    fragment.replaceAll('SAMPLE', modern ? 'texture' : 'texture2D').replaceAll('OUTPUT', modern ? 'result' : 'gl_FragColor'));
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
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.uniform1i(uniform('labelTexture'), 0);
  let palette = '';
  return (layout, frame, labels) => {
    const colors = layout.mode === 'handle'
      ? [layout.leftColor, layout.rightColor, '#ffffff']
      : [layout.bgColor, layout.inkColor, layout.accentColor];
    if (palette !== colors.join('|')) {
      palette = colors.join('|');
      colors.forEach((css, i) => color(['paper', 'ink', 'accent'][i], css));
    }
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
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
    gl.uniform1f(uniform('fit'), handle ? 1 : Math.min(1, (layout.width - 48) / 382));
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

function renderer(surface: OffscreenCanvas): Draw {
  const attributes = { alpha: true, premultipliedAlpha: true };
  const modern = surface.getContext('webgl2', attributes);
  const gl = modern ?? surface.getContext('webgl', attributes);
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
  let dock: ReturnType<typeof createDockSimulation>;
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

  function configure(data: Extract<Message, { type: 'layout' }>) {
    const previous = layout;
    layout = data.layout;
    const next = layout;
    if (data.canvas) {
      surface = data.canvas;
      draw = renderer(surface);
    }
    const width = Math.round(next.width * next.dpr);
    const height = Math.round(next.height * next.dpr);
    if (surface.width !== width) surface.width = width;
    if (surface.height !== height) surface.height = height;
    labels?.close();
    labels = data.labelBitmap;
    const handle = next.mode === 'handle';
    const padding = handle ? 28 : 48;
    if (!ready || previous.width !== next.width || previous.height !== next.height ||
      (!handle && previous.mode === 'segmented' && previous.count !== next.count)) {
      dock = createDockSimulation(next.width - padding, next.height - padding,
        handle ? 1 : next.count, handle ? 0 : next.index, handle);
    }
    if (handle) {
      if (next.dragging !== dock.pressed) {
        if (next.dragging) pressDock(dock, 0);
        else releaseDock(dock, 0);
      }
      dock.velocity = next.dragging ? next.velocity * 1000 : 0;
      velocityUntil = performance.now() + 60;
    } else if (!dock.pressed && dock.x.target !== dock.start + next.index * dock.extent) {
      targetDock(dock, next.index);
    }
  }

  scope.onmessage = ({ data }: MessageEvent<Message | { type: 'pause' }>) => {
    if (data.type === 'pause') {
      scope.clearTimeout(timer);
      timer = undefined;
      ready = false;
      return;
    }
    if (data.type === 'layout') configure(data);
    else if (!ready || layout.mode !== 'segmented') return;
    else if (data.type === 'down') {
      origin = data.x;
      pressedIndex = data.index ?? layout.index;
      pressDock(dock, pressedIndex);
      pullDock(dock, data.x, data.y ?? dock.height / 2);
    } else if (data.type === 'move' && dock.pressed) {
      targetDock(dock, clamp(pressedIndex + (data.x - origin) / dock.extent, 0, layout.count - 1), true);
      pullDock(dock, data.x, data.y ?? dock.height / 2);
    } else if (data.type === 'up') releaseDock(dock, data.index ?? layout.index, data.dragged);
    else if (data.type === 'select' && !dock.pressed) targetDock(dock, data.index);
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
