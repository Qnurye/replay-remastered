import { hexToRgb } from '../color';
import type { LandingCover } from './covers';
import { createRibbon, VERTEX_FLOATS, type KnotShape, type RibbonPose } from './ribbon-geometry';
import { angleAround, createRibbonMotion, type RibbonCenter } from './ribbon-motion';

export interface RibbonOptions {
  covers: readonly LandingCover[];
  anchor: () => DOMRect | undefined;
  surface?: HTMLElement;
  animated: boolean;
}

const MAX_COVERS = 64;
const FOV = (34 * Math.PI) / 180;
const CAMERA = 1 / Math.tan(FOV / 2);
const SUBDIVISIONS = 10;
const GAP = 0.035;
const FLOW_SPEED = 0.085;
const SPIN_SPEED = (Math.PI * 2) / 150;
const FADE_MS = 520;
const TEXTURE_SIZES = [256, 320];
const BACKDROP = [0.067, 0.063, 0.059] as const;
const SCALE = 0.92;
const HOLE_MARGIN = 1.1;

const KNOT: KnotShape = { windings: 2, undulations: 3, radius: 1, tube: 0.28, lift: 0.7, facing: 1.5, stretch: 1 };

const vertexShader = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aCell;
uniform mat4 uProjection;
out vec3 vNormal;
out vec2 vUv;
out vec3 vWorld;
flat out int vCell;
void main() {
  vNormal = aNormal;
  vUv = aUv;
  vWorld = aPosition;
  vCell = int(aCell + 0.5);
  gl_Position = uProjection * vec4(aPosition, 1.0);
}`;

const fragmentShader = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uCovers;
uniform vec4 uTones[${MAX_COVERS}];
uniform vec3 uCamera;
uniform vec3 uBackdrop;
uniform vec2 uDepth;
in vec3 vNormal;
in vec2 vUv;
in vec3 vWorld;
flat in int vCell;
out vec4 outColor;

float corner(vec2 uv, float radius) {
  vec2 q = abs(uv - 0.5) * 2.0 - (1.0 - radius);
  float d = length(max(q, 0.0)) - radius;
  float edge = fwidth(d) * 0.75;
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
  outColor = vec4(color * alpha, alpha);
}`;

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
  return shader;
}

function link(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexShader));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentShader));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'program');
  return program;
}

function perspective(aspect: number) {
  const near = 0.1;
  const far = 40;
  const f = 1 / Math.tan(FOV / 2);
  const depth = (far + near) / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, depth, -1,
    0, 0, (2 * far * near) / (near - far) - CAMERA * depth, CAMERA,
  ]);
}

function placement(anchor: DOMRect | undefined, width: number, height: number) {
  const aspect = width / height;
  const halfWidth = anchor ? anchor.width / height : 0;
  const hole = (halfWidth * HOLE_MARGIN + 0.04) / ((KNOT.radius - KNOT.tube) * SCALE);
  return {
    shape: { ...KNOT, stretch: Math.max(aspect * 0.95, hole) },
    x: anchor ? ((anchor.left + anchor.width / 2) / width * 2 - 1) * aspect : 0,
    y: anchor ? 1 - ((anchor.top + anchor.height / 2) / height) * 2 : 0,
  };
}

export function mountCoverRibbon(canvas: HTMLCanvasElement, options: RibbonOptions) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return () => {};
  const covers = options.covers.slice(0, MAX_COVERS);
  const count = covers.length;
  const ribbon = createRibbon(count, SUBDIVISIONS);
  const program = link(gl);
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vertexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, ribbon.vertices.byteLength, gl.DYNAMIC_DRAW);
  const stride = VERTEX_FLOATS * 4;
  for (const [location, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 1, 32]]) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
  }
  const indexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ribbon.indices, gl.STATIC_DRAW);

  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, 'uCovers'), 0);
  gl.uniform3f(gl.getUniformLocation(program, 'uCamera'), 0, 0, CAMERA);
  gl.uniform3f(gl.getUniformLocation(program, 'uBackdrop'), ...BACKDROP);
  gl.uniform2f(gl.getUniformLocation(program, 'uDepth'), 0.6, 2.6 * SCALE);
  const projectionUniform = gl.getUniformLocation(program, 'uProjection');
  const tonesUniform = gl.getUniformLocation(program, 'uTones');

  const tones = new Float32Array(MAX_COVERS * 4);
  covers.forEach((cover, index) => {
    const { r, g, b } = hexToRgb(cover.tone);
    tones.set([r / 255, g / 255, b / 255, 0], index * 4);
  });
  const arrivals = new Float64Array(count);

  let texture: WebGLTexture | null = null;
  let size = 0;
  let mipmapsDirty = false;
  let loader: AbortController | null = null;

  function allocate(cellPixels: number) {
    const next = TEXTURE_SIZES.find((side) => side >= cellPixels) ?? TEXTURE_SIZES[TEXTURE_SIZES.length - 1];
    if (next <= size) return;
    loader?.abort();
    if (texture) gl!.deleteTexture(texture);
    size = next;
    texture = gl!.createTexture();
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D_ARRAY, texture);
    gl!.texStorage3D(gl!.TEXTURE_2D_ARRAY, Math.log2(size) + 1, gl!.RGBA8, size, size, count);
    gl!.texParameteri(gl!.TEXTURE_2D_ARRAY, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D_ARRAY, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D_ARRAY, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    if (anisotropy) {
      const limit = gl!.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
      gl!.texParameterf(gl!.TEXTURE_2D_ARRAY, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, limit));
    }
    arrivals.fill(Number.POSITIVE_INFINITY);
    const controller = new AbortController();
    loader = controller;
    covers.forEach((cover, index) => void load(cover, index, size, controller.signal));
  }

  async function load(cover: LandingCover, index: number, side: number, signal: AbortSignal) {
    try {
      const response = await fetch(cover.art.replace('{w}x{h}', `${side}x${side}`), { signal, priority: 'low', referrerPolicy: 'no-referrer' });
      if (!response.ok) return;
      const bitmap = await createImageBitmap(await response.blob(), {
        resizeWidth: side,
        resizeHeight: side,
        resizeQuality: 'high',
      });
      if (signal.aborted) {
        bitmap.close();
        return;
      }
      gl!.bindTexture(gl!.TEXTURE_2D_ARRAY, texture);
      gl!.texSubImage3D(gl!.TEXTURE_2D_ARRAY, 0, 0, 0, index, side, side, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, bitmap);
      bitmap.close();
      mipmapsDirty = true;
      arrivals[index] = performance.now();
      if (!options.animated) requestDraw();
    } catch {
      return;
    }
  }

  let width = 1;
  let height = 1;
  let pointerX = 0;
  let pointerY = 0;
  let leanX = 0;
  let leanY = 0;
  const motion = createRibbonMotion(FLOW_SPEED);
  let center: RibbonCenter = { x: 0, y: 0, stretch: 1 };
  let flowPerRadian = 1;
  let spin = 0;
  let last = performance.now();
  let frame = 0;

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(canvas.clientWidth, 1);
    height = Math.max(canvas.clientHeight, 1);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    const changed = canvas.width !== pixelWidth || canvas.height !== pixelHeight;
    if (changed) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    gl!.viewport(0, 0, pixelWidth, pixelHeight);
    gl!.uniformMatrix4fv(projectionUniform, false, perspective(width / height));
    return changed;
  }

  function advance(now: number) {
    const dt = Math.min(Math.max(now - last, 0) / 1000, 1 / 20);
    last = now;
    motion.coast(dt);
    spin += SPIN_SPEED * dt;
    const ease = 1 - Math.exp(-dt * 2.4);
    leanX += (pointerX - leanX) * ease;
    leanY += (pointerY - leanY) * ease;
  }

  function draw(now: number) {
    const place = placement(options.anchor(), width, height);
    const pose: RibbonPose = {
      spin,
      pitch: -0.25 + leanY * 0.08 + Math.sin(spin * 1.7) * 0.05,
      yaw: 0.1 + leanX * 0.1,
      roll: -0.1 + Math.sin(spin * 1.1) * 0.04,
      scale: SCALE,
      x: place.x,
      y: place.y,
      z: 0,
    };
    const built = ribbon.build(place.shape, pose, motion.flow, GAP);
    center = { x: place.x, y: place.y, stretch: place.shape.stretch };
    flowPerRadian = built.length / SCALE / (Math.PI * 2 * KNOT.windings);
    allocate((built.pitch * canvas.height) / 2);

    for (let index = 0; index < count; index++) {
      tones[index * 4 + 3] = Math.min(1, Math.max(0, (now - arrivals[index]) / FADE_MS));
    }

    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, built.vertices);
    if (mipmapsDirty) {
      gl!.generateMipmap(gl!.TEXTURE_2D_ARRAY);
      mipmapsDirty = false;
    }
    gl!.uniform4fv(tonesUniform, tones);
    gl!.drawElements(gl!.TRIANGLES, ribbon.indices.length, gl!.UNSIGNED_SHORT, 0);
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    advance(now);
    draw(now);
  }

  function requestDraw() {
    if (frame) return;
    frame = requestAnimationFrame((now) => {
      frame = 0;
      draw(now);
      if (arrivals.some((time) => time <= now && now - time < FADE_MS)) requestDraw();
    });
  }

  function start() {
    if (document.hidden) return;
    last = performance.now();
    if (!options.animated) requestDraw();
    else if (!frame) frame = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  const onPointer = (event: PointerEvent) => {
    if (event.pointerType === 'touch' && !motion.held) return;
    pointerX = (event.clientX / width) * 2 - 1;
    pointerY = (event.clientY / height) * 2 - 1;
  };
  const angleOf = (event: PointerEvent) => {
    const aspect = width / height;
    return angleAround(((event.clientX / width) * 2 - 1) * aspect, 1 - (event.clientY / height) * 2, center);
  };
  const onGrab = (event: PointerEvent) => {
    if (motion.held || !event.isPrimary || event.button !== 0) return;
    if ((event.target as Element).closest('button, a, input, select, textarea, label, [role="button"], [data-interactive]')) return;
    options.surface!.setPointerCapture(event.pointerId);
    motion.grab(event.pointerId, angleOf(event), event.timeStamp);
    onPointer(event);
  };
  const onDrag = (event: PointerEvent) => {
    if (!motion.held) return;
    motion.drag(event.pointerId, angleOf(event), event.timeStamp, flowPerRadian);
    onPointer(event);
    if (!options.animated) requestDraw();
  };
  const onRelease = (event: PointerEvent) => {
    motion.release(event.pointerId, event.timeStamp);
    if (event.pointerType === 'touch') {
      pointerX = 0;
      pointerY = 0;
    }
  };
  const onVisibility = () => (document.hidden ? stop() : start());
  const observer = new ResizeObserver(() => {
    if (resize()) draw(performance.now());
  });

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  resize();
  observer.observe(canvas);
  window.addEventListener('pointermove', onPointer, { passive: true });
  options.surface?.addEventListener('pointerdown', onGrab);
  options.surface?.addEventListener('pointermove', onDrag, { passive: true });
  options.surface?.addEventListener('pointerup', onRelease);
  options.surface?.addEventListener('pointercancel', onRelease);
  document.addEventListener('visibilitychange', onVisibility);
  start();

  return () => {
    stop();
    loader?.abort();
    observer.disconnect();
    window.removeEventListener('pointermove', onPointer);
    options.surface?.removeEventListener('pointerdown', onGrab);
    options.surface?.removeEventListener('pointermove', onDrag);
    options.surface?.removeEventListener('pointerup', onRelease);
    options.surface?.removeEventListener('pointercancel', onRelease);
    document.removeEventListener('visibilitychange', onVisibility);
    gl.deleteTexture(texture);
    gl.deleteBuffer(vertexBuffer);
    gl.deleteBuffer(indexBuffer);
    gl.deleteVertexArray(vao);
    gl.deleteProgram(program);
  };
}
