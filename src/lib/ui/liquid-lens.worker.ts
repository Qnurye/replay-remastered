import { lumaOfRgb, seamLighting } from './glass-lighting';
import { LENS_BEZEL, LENS_CHROMA, LENS_EDGE_SCALE, LENS_FALLOFF, LENS_SPLIT, lensFit } from './lens-optics';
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

const fragment = `
precision highp float;
uniform sampler2D labelTexture;
uniform vec2 viewport, center, size, lensCorner, dockCenter, dockSize, pillCenter, pillSize;
uniform vec3 paper, ink, accent;
uniform vec2 lightAxis;
uniform float pixel, dark, handle, strength, presence, pillAlpha, chroma, light, touchX, fit, leftLuma, rightLuma;
#define glassLightAxis lightAxis
#define glassLight vec3(lightAxis, 0.0)
const float glassShinePower = 3.0, glassBevel = 1.2, glassBevelCurve = 1.0;
const float glassShadeStart = 0.0, glassShadePeak = 7.0, glassShadeEnd = 18.0;
const float glassSideShadeStart = 5.0, glassSideShadeEnd = 17.0;
const float glassSheenFalloff = 1.0;
const float glassEdge = 0.34, glassEdgeWidth = 0.67, glassEdgeFocus = 1.0;
const float barEdgeFalloff = float(${LENS_FALLOFF}), barEdgeScale = ${LENS_EDGE_SCALE};
const float swirlAmount = 0.0, swirlShare = 0.0;
#define glassShade mix(0.019, 0.017, dark)
#define glassSideShade glassShade
#define glassShine (mix(31.0, 44.0, dark) / 255.0)
#define glassGlint glassShine
#define glassSheen (mix(10.0, 12.0, dark) / 255.0)
#define glassExitSheen glassSheen
#define glassSheenDepth mix(6.0, 5.5, dark)
#define glassEdgeCap ((24.0 / 78.0) * (1.0 - dark))
#define barBezel (float(${LENS_BEZEL}) * fit)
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
  vec3 lift = vec3(mix(132.5, 32.0, dark) / 255.0);
  float gain = mix(0.474, 0.99, dark);
  float curve = 0.395 * dark;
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
  if (cover <= 0.0) return vec4(0.0, 0.0, 0.0, rim);
  float within = max(-d, 0.0);
  vec2 shift;
  float spread, edge;
  glassRefraction(p, normal, within, radius, 1.0, vec2(barEdgeScale, 0.0), shift, spread, edge);
  vec2 uv = (p + shift) / dockSize + 0.5;
  float glow = light * (1.0 - smoothstep(0.0, 130.0, abs(at.x - touchX)));
  vec3 frost = mix(paper, ink, 0.018 + 0.012 * (1.0 - uv.y));
  frost = mix(frost, accent, 0.015 + 0.035 * glow);
  vec3 tone = bodyTone(frost, 1.0 + mix(0.008, 0.043, dark) * glow);
  vec3 ground = glassFinish(tone, normal, within, 1.0);
  vec4 base = over(pillAt(at), vec4(ground, 1.0));
  vec4 label = SAMPLE(labelTexture, p / dockSize + 0.5);
  return over(vec4(0.0, 0.0, 0.0, rim), over(label, base) * cover);
}

float sideLuma(vec2 normal) {
  return mix(leftLuma, rightLuma, smoothstep(-0.55, 0.55, normal.x));
}

vec3 prismaticRim(vec3 lens, vec2 normal, float within) {
  float side = sideLuma(normal);
  float facing = pow(max(dot(normal, lightAxis), 0.0), 1.4);
  vec3 depth = (vec3(within) - (1.3 + vec3(-0.7, 0.0, 0.7) * chroma)) / 1.1;
  vec3 fringe = exp(-depth * depth) * facing * side * 0.5;
  float bloom = exp(-within / 6.0) * facing * max(side - 1.0, 0.0) * 0.4;
  float recede = (1.0 - smoothstep(0.0, 9.0, within)) * clamp(1.0 - side, 0.0, 1.0) * (1.0 - facing) * 0.3;
  return min(lens * (1.0 - recede) + fringe + bloom, vec3(1.0));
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
  if (d >= glassEdgeWidth) return shaded;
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
  float curve = pow(edge, barEdgeFalloff);
  vec2 inner = p * mix(1.0, 0.903, bend);
  vec2 shiftGreen = normal * band * (barEdgeScale - 1.0) * curve * bend;
  float split = chroma * ${LENS_SPLIT} * curve * bend;
  vec2 shiftRed = shiftGreen - normal * split;
  vec2 shiftBlue = shiftGreen + normal * split;
  vec2 base = center + inner;
  vec4 middle = lensSource(base + shiftGreen);
  vec3 seen = middle.rgb;
  if (split > 0.001) {
    vec3 channels = vec3(lensSource(base + shiftRed).r, middle.g, lensSource(base + shiftBlue).b);
    seen = boundedFringe(channels, middle.rgb, ${LENS_CHROMA});
  }
  float finish = smoothstep(0.0, 0.35, bend);
  float lineAlpha = (1.0 - smoothstep(0.0, pixel * 0.9, within)) * 0.45 * mix(1.6, 0.4, dark) * finish;
  vec3 edgeColor = mix(vec3(0.7, 0.7, 0.72), vec3(0.75, 0.75, 0.78), dark);
  vec3 lens = mix(glassFinish(seen, normal, within, finish), edgeColor, lineAlpha);
  if (handle > 0.5) lens = prismaticRim(lens, normal, within);
  float alpha = handle > 0.5 ? min(1.0, 0.08 + middle.a * 0.84 + edge * edge * 0.8) : 1.0;
  vec4 resultColor = over(vec4(lens, 1.0) * alpha * coverage * presence, shaded);
  return over(vec4(0.0, 0.0, 0.0, glassHairline(normal, d) * presence), resultColor);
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
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.uniform1i(uniform('labelTexture'), 0);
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

export const LENS_CONTEXT: WebGLContextAttributes = Object.freeze({
  alpha: true,
  premultipliedAlpha: true,
  preserveDrawingBuffer: true,
  antialias: true,
  powerPreference: 'high-performance',
});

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

  scope.onmessage = ({ data }: MessageEvent<Message>) => {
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
