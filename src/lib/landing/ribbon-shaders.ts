import { LENS_CHROMA, LENS_FALLOFF } from '../ui/lens-optics';
import { MAX_LENSES } from './ribbon-messages';

export const MAX_COVERS = 64;

export const ribbonVertex = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aCell;
uniform mat4 uProjection;
out vec3 vNormal;
out vec2 vUv;
out vec3 vWorld;
out vec2 vScreen;
flat out int vCell;
void main() {
  vNormal = aNormal;
  vUv = aUv;
  vWorld = aPosition;
  vCell = int(aCell + 0.5);
  gl_Position = uProjection * vec4(aPosition, 1.0);
  vScreen = gl_Position.xy / gl_Position.w;
}`;

export const ribbonFragment = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uCovers;
uniform vec4 uTones[${MAX_COVERS}];
uniform vec3 uCamera;
uniform vec3 uBackdrop;
uniform vec2 uDepth;
uniform vec4 uShade;
uniform vec3 uShadeStyle;
in vec3 vNormal;
in vec2 vUv;
in vec3 vWorld;
in vec2 vScreen;
flat in int vCell;
out vec4 outColor;

float corner(vec2 uv, float radius) {
  vec2 q = abs(uv - 0.5) * 2.0 - (1.0 - radius);
  float d = length(max(q, 0.0)) - radius;
  float edge = max(fwidth(d) * 0.75, 0.00001);
  return 1.0 - smoothstep(-edge, edge, d);
}

void main() {
  float alpha = corner(vUv, 0.07);
  if (alpha < 0.01) discard;
  vec4 tone = uTones[vCell];
  vec3 art = texture(uCovers, vec3(vUv, float(vCell))).rgb;
  vec3 color = mix(tone.rgb, art, tone.a);
  vec3 view = normalize(uCamera - vWorld);
  vec3 normal = normalize(gl_FrontFacing ? vNormal : -vNormal);
  vec3 light = normalize(vec3(-0.45, 0.7, 0.9));
  float diffuse = 0.78 + 0.22 * max(dot(normal, light), 0.0);
  float sheen = pow(max(dot(reflect(-light, normal), view), 0.0), 28.0) * 0.16;
  float facing = smoothstep(0.0, 0.55, abs(dot(normal, view)));
  if (!gl_FrontFacing) color = mix(color, tone.rgb, 0.55) * 0.42;
  color = color * diffuse * mix(0.62, 1.0, facing) + sheen;
  float depth = clamp((uDepth.x - vWorld.z) / uDepth.y, 0.0, 1.0);
  color = mix(color, uBackdrop, depth * depth * 0.82);
  vec2 center = (uShade.xy + uShade.zw) * 0.5;
  vec2 reach = max(abs(vScreen - center) - abs(uShade.zw - uShade.xy) * 0.5, 0.0) * vec2(uShadeStyle.z, 1.0);
  float near = 1.0 - smoothstep(0.0, uShadeStyle.x, length(reach));
  color *= 1.0 - uShadeStyle.y * near;
  outColor = vec4(color * alpha, alpha);
}`;

export const lightsVertex = `#version 300 es
layout(location = 0) in vec3 aInside;
layout(location = 1) in vec3 aOutside;
uniform mat4 uProjection;
uniform vec4 uShade;
uniform float uSize;
out float vBrightness;
out float vWarmth;
void main() {
  float index = float(gl_VertexID);
  vec3 pos = mix(aInside, aOutside, -0.04 + 0.05 * cos(index * 0.357));
  gl_Position = uProjection * vec4(pos, 1.0);
  gl_Position.z -= 0.0025;
  vec2 screen = gl_Position.xy / gl_Position.w;
  vec2 reach = max(abs(screen - (uShade.xy + uShade.zw) * 0.5) - abs(uShade.zw - uShade.xy) * 0.5, 0.0);
  float clear = smoothstep(0.0, 0.23, length(reach));
  float depth = smoothstep(-0.75, 0.6, pos.z);
  vWarmth = 0.5 + 0.5 * sin(index * 1.68);
  vBrightness = mix(0.22, 1.0, clear) * mix(0.55, 1.0, depth);
  gl_PointSize = uSize * (0.75 + depth * 0.35 + 0.1 * vWarmth);
}`;

export const lightsFragment = `#version 300 es
precision highp float;
uniform bool uBulb;
in float vBrightness;
in float vWarmth;
out vec4 outColor;
void main() {
  if (!uBulb) {
    outColor = vec4(0.54, 0.36, 0.16, 0.7) * vBrightness;
    return;
  }
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float glow = exp(-5.0 * d) * (1.0 - smoothstep(0.7, 1.0, d));
  float core = 1.0 - smoothstep(0.1, 0.17, d);
  vec3 amber = mix(vec3(1.0, 0.31, 0.06), vec3(1.0, 0.73, 0.28), vWarmth);
  vec3 light = mix(amber, vec3(1.0, 0.98, 0.83), core);
  outColor = vec4(light, 1.0) * max(core, glow * 0.94) * vBrightness;
}`;

export const compositeVertex = `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

export const compositeFragment = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform vec2 uSize;
uniform float uRatio;
uniform float uFade;
uniform int uCount;
uniform vec4 uBox[${MAX_LENSES}];
uniform vec4 uShape[${MAX_LENSES}];
out vec4 outColor;

const float CHROMA = ${LENS_CHROMA.toFixed(4)};
const float FALLOFF = ${LENS_FALLOFF.toFixed(1)};

vec4 scene(vec2 css) {
  return texture(uScene, vec2(css.x / uSize.x, 1.0 - css.y / uSize.y));
}

vec4 frost(vec2 css) {
  vec4 sum = scene(css) * 0.2;
  for (int k = 0; k < 8; k++) {
    float angle = float(k) * 0.7853982 + 0.3926991;
    vec2 ray = vec2(cos(angle), sin(angle));
    sum += scene(css + ray * 3.5) * 0.06 + scene(css + ray * 7.0) * 0.04;
  }
  return sum;
}

void main() {
  vec2 css = vec2(gl_FragCoord.x, uSize.y * uRatio - gl_FragCoord.y) / uRatio;
  vec4 color = scene(css);
  for (int i = 0; i < ${MAX_LENSES}; i++) {
    if (i >= uCount) break;
    vec2 p = css - uBox[i].xy;
    vec2 halfSize = uBox[i].zw;
    if (abs(p.x) > halfSize.x + 1.0 || abs(p.y) > halfSize.y + 1.0) continue;
    float radius = min(uShape[i].x, min(halfSize.x, halfSize.y));
    vec2 q = abs(p) - (halfSize - radius);
    vec2 spine = max(q, 0.0);
    float reach = length(spine);
    vec2 side = sign(p + 0.00001);
    vec2 normal = reach > 0.0001 ? spine / reach * side : (q.x > q.y ? vec2(side.x, 0.0) : vec2(0.0, side.y));
    float distance = reach + min(max(q.x, q.y), 0.0) - radius;
    float coverage = clamp(0.5 - distance * uRatio, 0.0, 1.0);
    if (coverage <= 0.0) continue;
    float depth = max(0.0, -distance);
    vec2 shift = normal * pow(max(0.0, 1.0 - depth / uShape[i].y), FALLOFF);
    float pull = uShape[i].z;
    float split = uShape[i].w;
    vec4 red = scene(css - shift * (pull + split));
    vec4 green = scene(css - shift * pull);
    vec4 blue = scene(css - shift * (pull - split));
    vec4 rim = vec4(
      CHROMA * red.r + (1.0 - CHROMA) * green.r,
      green.g,
      (1.0 - CHROMA) * green.b + CHROMA * blue.b,
      max(green.a, max(red.a, blue.a))
    );
    float core = smoothstep(0.0, 1.0, clamp((depth - 1.0) / 5.0, 0.0, 1.0)) * 0.96;
    color = mix(color, mix(rim, frost(css), core), coverage);
  }
  color *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, uFade, css.y));
  outColor = color;
}`;
