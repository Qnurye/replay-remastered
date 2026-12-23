import { RIM_SAMPLES } from './glass-lighting';
import { CRYSTAL_OPTICS_DEFAULTS } from './glass-surface';
import { LENS_BEZEL, LENS_CHROMA, LENS_EDGE_SCALE, LENS_FALLOFF, LENS_INNER_SCALE, LENS_SPLIT } from './lens-optics';

type GlassMode = 'segmented' | 'handle' | 'surface' | 'projection';

const optics = `
precision highp float;
uniform vec2 viewport, lightAxis;
uniform vec3 paper, ink, accent;
uniform float pixel, dark, fit;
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

float refractionCurve(float within, float band, float falloff, out float edge) {
  edge = 1.0 - clamp(within / band, 0.0, 1.0);
  return pow(edge, falloff);
}

vec2 lensSample(vec2 p, vec2 normal, float band, float curve, float bend, float chroma, out float split) {
  split = chroma * ${LENS_SPLIT} * curve * bend;
  return p * mix(1.0, ${LENS_INNER_SCALE}, bend) + normal * band * (barEdgeScale - 1.0) * curve * bend;
}

void glassRefraction(vec2 p, vec2 normal, float within, float radius, float bend, vec2 lens, out vec2 shiftGreen, out float spread, out float edge) {
  float band = clamp(barBezel, 1.0, radius);
  float curve = refractionCurve(within, band, barEdgeFalloff, edge);
  shiftGreen = vec2(0.0);
  spread = 0.0;
  if (edge > 0.0 && bend > 0.0) {
    float pull = radius * (lens.x - 1.0) * curve * bend;
    spread = lens.y * curve * bend;
    vec2 tangent = vec2(-normal.y, normal.x);
    float swirl = swirlAmount != 0.0 ? swirlAmount * sin(dot(p, tangent) / max(radius, 1.0) * 3.14159) * curve : 0.0;
    shiftGreen = normal * pull + tangent * swirl * pull * swirlShare;
  }
}

vec4 over(vec4 topLayer, vec4 base) {
  return topLayer + base * (1.0 - topLayer.a);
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

float barGlow(float x, float touchX, float light) {
  return light * (1.0 - smoothstep(0.0, 130.0, abs(x - touchX)));
}

vec3 barGround(vec2 p, vec2 extent, float radius, vec2 normal, float within, float glow) {
  vec2 shift;
  float spread, edge;
  glassRefraction(p, normal, within, max(1.0, radius), 1.0, vec2(barEdgeScale, 0.0), shift, spread, edge);
  vec2 uv = (p + shift) / extent + 0.5;
  vec3 frost = mix(paper, ink, 0.018 + 0.012 * (1.0 - uv.y));
  frost = mix(frost, accent, 0.015 + 0.035 * glow);
  vec3 tone = bodyTone(frost, 1.0 + mix(0.008, 0.043, dark) * glow);
  return glassFinish(tone, normal, within, 1.0);
}

vec4 pillTint(float y, float amount) {
  float lift = 1.0 - 0.17 * clamp(y, -1.0, 1.0);
  return vec4(vec3(dark), 1.0) * (mix(0.075, 0.16, dark) * lift * amount);
}

float barCast(vec2 p, vec2 halfSize, float radius) {
  float d = capsule(p - vec2(0.0, 7.0), halfSize, radius);
  return 0.012 * (1.0 - gaussianEdge(d / 2.2));
}
`;

const interactive = (mode: 'segmented' | 'handle') => `
uniform sampler2D labelTexture;
uniform vec2 center, size, lensCorner, dockCenter, dockSize, pillCenter, pillSize;
const float handle = ${mode === 'handle' ? '1.0' : '0.0'};
uniform float strength, presence, pillAlpha, chroma, light, touchX, leftLuma, rightLuma;
#define shadow (mix(0.06, 0.16, dark) * presence)
#define shadowOffset (6.0 * fit)
#define shadowRadius (9.0 * fit)
#define shadowBand (0.9 * min(lensCorner.x, lensCorner.y))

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

vec4 pillAt(vec2 at) {
  vec2 halfSize = pillSize * 0.5;
  vec2 q;
  float d = scaledCapsule(at - pillCenter, halfSize, vec2(min(halfSize.x, halfSize.y)), q);
  return pillTint((at.y - pillCenter.y) / halfSize.y, pillAlpha * clamp(0.5 - d, 0.0, 1.0));
}

vec4 barContent(vec2 at) {
  vec2 normal;
  vec2 p = at - dockCenter;
  float radius = dockSize.y * 0.5;
  float d = shapeDistance(p, dockSize * 0.5, radius, normal);
  float cover = clamp(0.5 - d, 0.0, 1.0);
  float rim = glassHairline(normal, d);
  if (cover <= 0.0) return vec4(0.0, 0.0, 0.0, rim);
  float within = max(-d, 0.0);
  vec3 ground = barGround(p, dockSize, radius, normal, within, barGlow(at.x, touchX, light));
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
  return barContent(at);
}

vec4 navColor(vec2 here) {
  vec2 halfSize = size * 0.5;
  vec2 p = here - center;
  vec2 corner = min(lensCorner, halfSize);
  float radius = min(corner.x, corner.y);
  vec2 q;
  float d = scaledCapsule(p, halfSize, corner, q);
  float coverage = clamp(0.5 - d, 0.0, 1.0);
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
  float edge;
  float curve = refractionCurve(within, band, barEdgeFalloff, edge);
  float split;
  vec2 base = center + lensSample(p, normal, band, curve, bend, chroma, split);
  vec4 plain = vec4(0.0);
  vec4 middle = vec4(0.0);
  vec3 channels = vec3(0.0);
  for (int tap = 0; tap < 4; tap++) {
    if (tap == 1 && (presence <= 0.0 || d >= glassEdgeWidth)) break;
    if (tap == 2 && split <= 0.001) break;
    vec2 shift = normal * (tap == 2 ? -split : tap == 3 ? split : 0.0);
    vec4 color = lensSource(tap == 0 ? here : base + shift);
    if (tap == 0) {
      if (handle < 0.5) plain = over(color, vec4(0.0, 0.0, 0.0, barCast(here - dockCenter, dockSize * 0.5, dockSize.y * 0.5)));
      continue;
    }
    if (handle < 0.5) color = vec4(color.rgb + paper * (1.0 - color.a), 1.0);
    if (tap == 1) {
      middle = color;
      channels = color.rgb;
    }
    if (tap == 2) channels.r = color.r;
    if (tap == 3) channels.b = color.b;
  }
  if (presence <= 0.0) return plain;
  vec4 shaded = over(vec4(0.0, 0.0, 0.0, lensShadowAt(here) * (1.0 - coverage)), plain);
  if (d >= glassEdgeWidth) return shaded;
  vec3 seen = boundedFringe(channels, middle.rgb, ${LENS_CHROMA});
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

const projection = `
uniform sampler2D labelTexture;

void main() {
  vec2 halfSize = viewport * 0.5;
  vec2 p = vec2(gl_FragCoord.x * pixel, viewport.y - gl_FragCoord.y * pixel) - halfSize;
  vec2 normal;
  float radius = min(halfSize.x, halfSize.y);
  float within = -shapeDistance(p, halfSize, radius, normal);
  float band = min(radius, barBezel);
  float alpha = smoothstep(-pixel, pixel, within) * (1.0 - smoothstep(1.0, band * 0.85, within));
  if (alpha <= 0.0) {
    OUTPUT = vec4(0.0);
    return;
  }
  float edge, split;
  float curve = refractionCurve(max(within, 0.0), band, barEdgeFalloff, edge);
  vec2 uv = lensSample(p, normal, band, curve, 1.0, 1.0, split) / viewport + 0.5;
  vec2 spread = normal * split / viewport;
  vec4 mid = SAMPLE(labelTexture, uv);
  vec3 channels = vec3(SAMPLE(labelTexture, uv - spread).r, mid.g, SAMPLE(labelTexture, uv + spread).b);
  vec3 seen = boundedFringe(channels, mid.rgb, ${LENS_CHROMA});
  OUTPUT = vec4(seen, 1.0) * (mid.a * alpha);
}
`;

const surface = `
uniform sampler2D backdropTexture;
uniform vec2 pixelSize, cardSize, radii;
uniform float bodyAlpha, selection, light, touchX, refractive;
uniform float bezel, edgeScale, edgeFalloff, chromaticAberration, fringeReach;

float incident(vec2 pos, vec2 normal) {
  vec2 uv = clamp(pos / cardSize + 0.5, 0.0, 1.0);
  uv = (uv * ${RIM_SAMPLES - 1}.0 + 0.5) / ${RIM_SAMPLES}.0;
  vec4 across = SAMPLE(backdropTexture, vec2(uv.x, 0.5));
  vec4 along = SAMPLE(backdropTexture, vec2(uv.y, 0.5));
  float vertical = normal.y < 0.0 ? across.r : across.b;
  float lateral = normal.x < 0.0 ? along.a : along.g;
  return (mix(lateral, vertical, normal.y * normal.y) * 255.0 - 128.0) / 127.0;
}

vec4 crystalColor(vec2 p) {
  vec2 halfSize = cardSize * 0.5;
  float radius = p.y < 0.0 ? radii.x : radii.y;
  vec2 normal;
  float d = shapeDistance(p, halfSize, radius, normal);
  float band = clamp(bezel, 1.0, min(halfSize.x, halfSize.y));
  float cover = clamp(0.5 - d, 0.0, 1.0);
  float hairline = glassHairline(normal, d);
  vec4 baseShadow = vec4(0.0, 0.0, 0.0, barCast(p, halfSize, radius) * (1.0 - cover));
  if (cover <= 0.0) {
    return over(vec4(0.0, 0.0, 0.0, hairline), baseShadow);
  }
  float within = max(-d, 0.0);
  float glow = barGlow(p.x + halfSize.x, touchX, light);
  vec3 ground = barGround(p, cardSize, radius, normal, within, glow);
  vec4 face = over(pillTint(p.y / halfSize.y, max(selection, glow * 0.65)), vec4(ground, 1.0));
  if (within >= band) return face * bodyAlpha;
  float edge;
  float curve = refractionCurve(within, band, edgeFalloff, edge);
  float basePull = band * (1.0 - edgeScale);
  float pull = chromaticAberration > 0.001
    ? max(basePull, min(fringeReach / (chromaticAberration * 2.0), band))
    : basePull;
  vec2 tangent = vec2(-normal.y, normal.x);
  vec2 ray = -normal - tangent * dot(p / halfSize, tangent) * 0.42;
  vec2 shift = ray * pull * curve;
  float localLight = incident(p + shift, normal);
  float spread = chromaticAberration * curve;
  vec3 fringe = vec3(0.0);
  if (spread > 0.01) {
    vec3 split = vec3(incident(p + shift * (1.0 - spread), normal), localLight, incident(p + shift * (1.0 + spread), normal));
    fringe = boundedFringe(split, vec3(localLight), 0.035) - vec3(localLight);
  }
  float fresnel = pow(edge, 3.8);
  float reflection = (0.18 + 0.38 * (1.0 - smoothstep(0.0, glassBevel, within))) * localLight;
  float rimAlpha = mix(${CRYSTAL_OPTICS_DEFAULTS.rimAlphaLight}, ${CRYSTAL_OPTICS_DEFAULTS.rimAlphaDark}, dark) * fresnel;
  float alpha = mix(bodyAlpha, 1.0, rimAlpha);
  vec3 finished = clamp(face.rgb + (vec3(reflection) + fringe) * fresnel, 0.0, 1.0);
  if (refractive > 0.5) {
    vec2 axis = normalize(vec2(-0.48 + light * (touchX / halfSize.x - 0.5), -1.0));
    float incidence = dot(normal, axis);
    float flare = pow(abs(incidence), 3.0);
    vec3 separation = vec3(-1.0, 0.0, 1.0) * chromaticAberration * (1.0 + flare);
    vec3 lip = 1.0 - smoothstep(vec3(0.0), vec3(1.35), vec3(within) + separation);
    float thickness = 1.0 - smoothstep(1.0, 5.5, within);
    float bounce = clamp(0.5 + 0.5 * incidence + localLight * 0.4, 0.0, 1.0);
    vec3 reflected = mix(ink, vec3(1.0), bounce);
    vec3 shade = mix(vec3(0.0), reflected, 0.15 + 0.48 * flare);
    vec3 gleam = mix(vec3(0.4), vec3(1.0), 0.32 + 0.68 * flare);
    finished = mix(finished, mix(shade, gleam, lip), thickness * (0.48 + 0.38 * lip.g));
    alpha = mix(bodyAlpha, 1.0, thickness * (0.18 + 0.5 * lip.g));
  }
  vec4 glassLayer = vec4(finished, 1.0) * (alpha * cover);
  vec4 composited = over(glassLayer, baseShadow);
  return over(vec4(0.0, 0.0, 0.0, hairline), composited);
}

void main() {
  vec2 point = gl_FragCoord.xy * pixelSize - viewport * 0.5;
  OUTPUT = crystalColor(vec2(point.x, -point.y));
}
`;

export function buildGlassShaderSources(modern: boolean, mode: GlassMode) {
  const vertex = (modern ? '#version 300 es\nin' : 'attribute') +
    ' vec2 point; void main() { gl_Position = vec4(point, 0., 1.); }';
  const fragment = (modern ? '#version 300 es\nout highp vec4 result;\n' : '') +
    (optics + (mode === 'surface' ? surface : mode === 'projection' ? projection : interactive(mode)))
      .replaceAll('SAMPLE', modern ? 'texture' : 'texture2D')
      .replaceAll('OUTPUT', modern ? 'result' : 'gl_FragColor');
  return { vertex, fragment };
}

export function createGlassProgram(gl: WebGLRenderingContext | WebGL2RenderingContext, modern: boolean, mode: GlassMode) {
  const program = gl.createProgram()!;
  function compile(type: number, source: string) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) ?? 'Shader');
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  const sources = buildGlassShaderSources(modern, mode);
  compile(gl.VERTEX_SHADER, sources.vertex);
  compile(gl.FRAGMENT_SHADER, sources.fragment);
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
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const count = mode === 'surface' ? RIM_SAMPLES : 1;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, count, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.uniform1i(uniform(mode === 'surface' ? 'backdropTexture' : 'labelTexture'), 0);
  gl.uniform2f(uniform('lightAxis'), 0, -1);
  return uniform;
}
