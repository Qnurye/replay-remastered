import { hexToRgb } from '../color';
import { landingCovers } from './covers';
import { RIBBON_CELLS, type RibbonCover } from './ribbon-artwork';
import { createWebGLFrameLoop } from '../ui/webgl-frame-loop';
import type { RibbonLayout, RibbonMessage, RibbonRect, RibbonReply, RibbonSettings } from './ribbon-messages';
import { createRibbon, landingKnot, VERTEX_FLOATS, type RibbonPose } from './ribbon-geometry';
import { createRibbonMotion, projectPointer } from './ribbon-motion';
import {
  compositeFragment,
  compositeVertex,
  lightsFragment,
  lightsVertex,
  MAX_COVERS,
  ribbonFragment,
  ribbonVertex,
} from './ribbon-shaders';

const FOV = (34 * Math.PI) / 180;
const CAMERA = 1 / Math.tan(FOV / 2);
const SUBDIVISIONS = 10;
const GAP = 0.035;
const FADE_MS = 520;
const TEXTURE_SIZES = [256, 320];
const BACKDROP = [0.067, 0.063, 0.059] as const;
const SCALE = 0.92;
const HOLE_MARGIN = 0.74;
const TOP_FADE = 120;
const SHADE = { reach: 0.42, strength: 0.62 };

type GL = WebGL2RenderingContext;

interface RibbonCanvas {
  width: number;
  height: number;
  getContext(type: 'webgl2', options: WebGLContextAttributes): GL | null;
}

export class RibbonShaderError extends Error {
  constructor(readonly program: 'ribbon' | 'composite' | 'lights', readonly stage: 'allocation' | 'vertex' | 'fragment' | 'link', log?: string | null) {
    super(log ?? program + ' ' + stage);
  }
}

function link(gl: GL, name: RibbonShaderError['program'], vertex: string, fragment: string) {
  const program = gl.createProgram();
  if (!program) return new RibbonShaderError(name, 'allocation');
  const shaders: WebGLShader[] = [];
  const build = () => {
    for (const [stage, type, source] of [['vertex', gl.VERTEX_SHADER, vertex], ['fragment', gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) return new RibbonShaderError(name, 'allocation');
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return new RibbonShaderError(name, stage, gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return new RibbonShaderError(name, 'link', gl.getProgramInfoLog(program));
  };
  const failure = build();
  for (const shader of shaders) gl.deleteShader(shader);
  if (!failure) return program;
  gl.deleteProgram(program);
  return failure;
}

function createRibbonLights(gl: GL, vertices: WebGLBuffer) {
  const program = link(gl, 'lights', lightsVertex, lightsFragment);
  if (program instanceof RibbonShaderError) return;
  const vao = gl.createVertexArray();
  const indices = gl.createBuffer();
  if (!vao || !indices) {
    gl.deleteVertexArray(vao);
    gl.deleteBuffer(indices);
    gl.deleteProgram(program);
    return;
  }
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  const stride = VERTEX_FLOATS * Float32Array.BYTES_PER_ELEMENT;
  for (const side of [0, 1]) {
    gl.enableVertexAttribArray(side);
    gl.vertexAttribPointer(side, 3, gl.FLOAT, false, stride * 2, stride * side);
  }
  const rowsPerCover = SUBDIVISIONS + 1;
  const bulbsPerCover = 2;
  const bulbs = Uint16Array.from({ length: RIBBON_CELLS * bulbsPerCover }, (_, i) =>
    Math.floor((i + 0.5) * rowsPerCover / bulbsPerCover));
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, bulbs, gl.STATIC_DRAW);
  const projection = gl.getUniformLocation(program, 'uProjection');
  const size = gl.getUniformLocation(program, 'uSize');
  const shade = gl.getUniformLocation(program, 'uShade');
  const bulb = gl.getUniformLocation(program, 'uBulb');
  return {
    resize(matrix: Float32Array, pixelSize: number) {
      gl.useProgram(program);
      gl.uniformMatrix4fv(projection, false, matrix);
      gl.uniform1f(size, pixelSize);
    },
    draw(bounds: number[]) {
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.depthMask(false);
      gl.uniform4fv(shade, bounds);
      gl.uniform1i(bulb, 0);
      gl.drawArrays(gl.LINE_LOOP, 0, RIBBON_CELLS * rowsPerCover);
      gl.uniform1i(bulb, 1);
      gl.drawElements(gl.POINTS, bulbs.length, gl.UNSIGNED_SHORT, 0);
      gl.depthMask(true);
    },
    destroy() {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(indices);
      gl.deleteProgram(program);
    },
  };
}

function createPrograms(gl: GL) {
  try {
    const ribbonProgram = link(gl, 'ribbon', ribbonVertex, ribbonFragment);
    if (ribbonProgram instanceof RibbonShaderError) return ribbonProgram;
    const compositeProgram = link(gl, 'composite', compositeVertex, compositeFragment);
    if (!(compositeProgram instanceof RibbonShaderError)) return { ribbonProgram, compositeProgram };
    gl.deleteProgram(ribbonProgram);
    return compositeProgram;
  } finally {
    if (gl.isContextLost()) return undefined;
  }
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

function placement(anchor: RibbonRect | undefined, width: number, height: number) {
  const aspect = width / height;
  const halfWidth = anchor ? anchor.width / height : 0;
  const shape = landingKnot(aspect * 0.95, (halfWidth * HOLE_MARGIN + 0.04) / SCALE);
  return {
    shape,
    stretch: shape.stretch,
    x: anchor ? ((anchor.left + anchor.width / 2) / width * 2 - 1) * aspect : 0,
    y: anchor ? 1 - ((anchor.top + anchor.height / 2) / height) * 2 : 0,
  };
}

function createTarget(gl: GL) {
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
  const multisample = gl.createFramebuffer();
  const color = gl.createRenderbuffer();
  const depth = gl.createRenderbuffer();
  const resolve = gl.createFramebuffer();
  const scene = gl.createTexture();
  let width = 0;
  let height = 0;

  return {
    scene,
    multisample,
    resolve,
    size(nextWidth: number, nextHeight: number) {
      if (nextWidth === width && nextHeight === height) return;
      width = nextWidth;
      height = nextHeight;
      gl.bindRenderbuffer(gl.RENDERBUFFER, color);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, width, height);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, multisample);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, scene);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, resolve);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, scene, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    blit() {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, multisample);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolve);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    dispose() {
      gl!.deleteFramebuffer(multisample);
      gl!.deleteFramebuffer(resolve);
      gl!.deleteRenderbuffer(color);
      gl!.deleteRenderbuffer(depth);
      gl!.deleteTexture(scene);
    },
  };
}

export function createRibbonRenderer(
  canvas: RibbonCanvas,
  { animated, covers: personal }: RibbonSettings,
  reply: (message: RibbonReply) => void,
  onShaderError: (error: RibbonShaderError) => void = error => { throw error; },
) {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: true,
    premultipliedAlpha: true,
    depth: false,
  });
  if (!gl) return;
  const programs = createPrograms(gl);
  if (!programs) return;
  if (programs instanceof RibbonShaderError) {
    onShaderError(programs);
    return;
  }
  const { ribbonProgram, compositeProgram } = programs;
  const covers = personal?.length ? personal.slice(0, RIBBON_CELLS) : landingCovers;
  const count = covers.length;
  const ribbon = createRibbon(RIBBON_CELLS, SUBDIVISIONS, count);
  let painted = false;
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
  const target = createTarget(gl);
  let layout: RibbonLayout | undefined;
  let nextLayout: RibbonLayout | undefined;

  const ribbonVao = gl.createVertexArray();
  gl.bindVertexArray(ribbonVao);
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

  let lights: ReturnType<typeof createRibbonLights>;
  let lightsOn = false;
  const compositeVao = gl.createVertexArray();
  gl.bindVertexArray(null);

  const ribbonUniform = (name: string) => gl.getUniformLocation(ribbonProgram, name);
  gl.useProgram(ribbonProgram);
  gl.uniform1i(ribbonUniform('uCovers'), 0);
  gl.uniform3f(ribbonUniform('uCamera'), 0, 0, CAMERA);
  gl.uniform3f(ribbonUniform('uBackdrop'), ...BACKDROP);
  gl.uniform2f(ribbonUniform('uDepth'), 0.6, 2.6 * SCALE);
  const ribbonProjection = ribbonUniform('uProjection');
  const tonesUniform = ribbonUniform('uTones');
  const shadeUniform = ribbonUniform('uShade');
  const shadeStyleUniform = ribbonUniform('uShadeStyle');

  const compositeUniform = (name: string) => gl.getUniformLocation(compositeProgram, name);
  gl.useProgram(compositeProgram);
  gl.uniform1i(compositeUniform('uScene'), 2);
  gl.uniform1f(compositeUniform('uFade'), TOP_FADE);
  const sizeUniform = compositeUniform('uSize');
  const ratioUniform = compositeUniform('uRatio');
  const countUniform = compositeUniform('uCount');
  const boxUniform = compositeUniform('uBox');
  const shapeUniform = compositeUniform('uShape');

  const tones = new Float32Array(MAX_COVERS * 4);
  covers.forEach((cover, index) => {
    const { r, g, b } = hexToRgb(cover.tone);
    tones.set([r / 255, g / 255, b / 255, 0], index * 4);
  });
  const arrivals = new Float64Array(count);

  let texture: WebGLTexture | null = null;
  let size = 0;
  const decoded = new Map<number, ImageBitmap>();
  let loader: AbortController | null = null;

  function allocate(cellPixels: number) {
    const next = TEXTURE_SIZES.find((side) => side >= cellPixels) ?? TEXTURE_SIZES[TEXTURE_SIZES.length - 1];
    if (next <= size) return;
    loader?.abort();
    clearDecoded();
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
    if (covers.some(cover => !cover.art)) reply({ type: 'rasterize', side: size });
    covers.forEach((cover, index) => {
      if (cover.art) void load(cover, index, size, controller.signal);
    });
  }

  async function load(cover: RibbonCover, index: number, side: number, signal: AbortSignal) {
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
      decoded.set(index, bitmap);
      loop.request();
    } catch {
      return;
    }
  }

  function clearDecoded() {
    for (const bitmap of decoded.values()) bitmap.close();
    decoded.clear();
  }

  function uploadCovers(now: number) {
    if (!decoded.size) return;
    for (const [index, bitmap] of decoded) {
      gl!.texSubImage3D(gl!.TEXTURE_2D_ARRAY, 0, 0, 0, index, size, size, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, bitmap);
      arrivals[index] = now;
    }
    clearDecoded();
    gl!.generateMipmap(gl!.TEXTURE_2D_ARRAY);
  }

  let width = 1;
  let height = 1;
  let ratio = 1;
  let point: { x: number; y: number } | undefined;
  let pointerX = 0;
  let pointerY = 0;
  let leanX = 0;
  let leanY = 0;
  const motion = createRibbonMotion();
  let place = placement(undefined, width, height);
  let flowPerRadian = 1;

  let last: number | undefined;

  function updatePointer() {
    const projected = projectPointer(point, layout, place);
    pointerX = animated ? projected.x : 0;
    pointerY = animated ? projected.y : 0;
    return projected.angle;
  }

  function resizeLights(projection = perspective(width / height)) {
    lights?.resize(projection, Math.min(48, Math.max(28, height * 0.044)) * ratio);
  }

  function resize(next: RibbonLayout) {
    layout = next;
    ({ width, height, ratio } = next);
    place = placement(next.anchor, width, height);
    motion.rebase(updatePointer());
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    const changed = canvas.width !== pixelWidth || canvas.height !== pixelHeight;
    if (changed) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    target.size(pixelWidth, pixelHeight);
    const projection = perspective(width / height);
    resizeLights(projection);
    gl!.useProgram(ribbonProgram);
    gl!.uniformMatrix4fv(ribbonProjection, false, projection);
    gl!.useProgram(compositeProgram);
    gl!.uniform2f(sizeUniform, width, height);
    gl!.uniform1f(ratioUniform, pixelWidth / width);
  }

  function advance(now: number) {
    const dt = Math.max(now - (last ?? now), 0) / 1000;
    last = Math.max(last ?? now, now);
    if (animated) motion.coast(dt);
    const ease = animated ? 1 - Math.exp(-dt * 5) : 1;
    leanX += (pointerX - leanX) * ease;
    leanY += (pointerY - leanY) * ease;
  }

  function shade() {
    const rect = layout?.headline;
    if (!rect?.width) return [0, 0, 0, 0];
    return [rect.left / width * 2 - 1, 1 - rect.bottom / height * 2, rect.right / width * 2 - 1, 1 - rect.top / height * 2];
  }

  function draw(now: number) {
    if (nextLayout) {
      resize(nextLayout);
      nextLayout = undefined;
    }
    if (!layout) return 0;
    advance(now);
    const spin = motion.flow * 0.045;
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
    flowPerRadian = built.length / SCALE / (Math.PI * 2 * place.shape.windings);
    allocate((built.pitch * canvas.height) / 2);

    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D_ARRAY, texture);
    uploadCovers(now);
    for (let index = 0; index < count; index++) {
      tones[index * 4 + 3] = animated
        ? Math.min(1, Math.max(0, (now - arrivals[index]) / FADE_MS))
        : Number(arrivals[index] <= now);
    }

    gl!.bindFramebuffer(gl!.FRAMEBUFFER, target.multisample);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    gl!.enable(gl!.DEPTH_TEST);
    gl!.enable(gl!.BLEND);
    gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);

    gl!.useProgram(ribbonProgram);
    gl!.bindVertexArray(ribbonVao);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, vertexBuffer);
    gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, built.vertices);
    gl!.uniform4fv(tonesUniform, tones);
    const bounds = shade();
    gl!.uniform4fv(shadeUniform, bounds);
    gl!.uniform3f(shadeStyleUniform, SHADE.reach, SHADE.strength, width / height);
    gl!.drawElements(gl!.TRIANGLES, ribbon.indices.length, gl!.UNSIGNED_SHORT, 0);
    if (lightsOn) lights?.draw(bounds);
    target.blit();

    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.disable(gl!.DEPTH_TEST);
    gl!.disable(gl!.BLEND);
    gl!.useProgram(compositeProgram);
    gl!.bindVertexArray(compositeVao);
    gl!.activeTexture(gl!.TEXTURE2);
    gl!.bindTexture(gl!.TEXTURE_2D, target.scene);
    gl!.uniform1i(countUniform, layout.lenses.count);
    gl!.uniform4fv(boxUniform, layout.lenses.boxes);
    gl!.uniform4fv(shapeUniform, layout.lenses.shapes);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    gl!.bindVertexArray(null);
    if (!painted) {
      painted = true;
      reply('painted');
    }
    const moving = animated && (motion.coasting
      || Math.abs(pointerX - leanX) + Math.abs(pointerY - leanY) > 0.001
      || arrivals.some(time => time <= now && now - time < FADE_MS));
    return moving ? 120 : motion.cruising ? 60 : 0;
  }

  const loop = createWebGLFrameLoop(gl, draw, typeof document === 'undefined');

  function receive(message: RibbonMessage) {
    switch (message.type) {
      case 'lights':
        lightsOn = message.value;
        if (lightsOn && !lights && vertexBuffer) {
          lights = createRibbonLights(gl!, vertexBuffer);
          resizeLights();
        }
        break;
      case 'artwork':
        if (message.bitmap.width !== size || message.bitmap.height !== size) {
          message.bitmap.close();
          return;
        }
        decoded.set(message.index, message.bitmap);
        break;
      case 'awake':
        motion.setCruising(animated && message.value);
        last = undefined;
        if (!message.value) {
          motion.stop();
          point = undefined;
          updatePointer();
        }
        loop.setAwake(message.value);
        return;
      case 'layout':
        nextLayout = message.layout;
        break;
      default: {
        advance(performance.now());
        const resting = message.type === 'cancel' || (message.touch && message.type === 'up');
        point = resting ? undefined : message;
        const angle = updatePointer();
        if (message.type === 'down') motion.grab(message.id, angle, message.time);
        if (message.type === 'move') motion.drag(message.id, angle, message.time, flowPerRadian);
        if (message.type === 'up') motion.release(message.id, message.time);
        if (message.type === 'cancel') motion.stop();
      }
    }
    loop.request();
  }

  function destroy() {
    loop.destroy();
    loader?.abort();
    clearDecoded();
    target.dispose();
    lights?.destroy();
    gl!.deleteTexture(texture);
    gl!.deleteBuffer(vertexBuffer);
    gl!.deleteBuffer(indexBuffer);
    gl!.deleteVertexArray(ribbonVao);
    gl!.deleteVertexArray(compositeVao);
    gl!.deleteProgram(ribbonProgram);
    gl!.deleteProgram(compositeProgram);
  }

  return { receive, destroy };
}
