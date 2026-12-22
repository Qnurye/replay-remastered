import { hexToRgb } from '../color';
import type { LandingCover } from './covers';
import { createLensReader } from './glass-lenses';
import { createHeadlineLayer, HEADLINE_BLEED, type HeadlineLayer } from './headline-layer';
import { createRibbon, VERTEX_FLOATS, type KnotShape, type RibbonPose } from './ribbon-geometry';
import { angleAround, createRibbonMotion, type RibbonCenter } from './ribbon-motion';
import {
  compositeFragment,
  compositeVertex,
  headlineFragment,
  headlineVertex,
  MAX_COVERS,
  ribbonFragment,
  ribbonVertex,
} from './ribbon-shaders';

export interface RibbonOptions {
  covers: readonly LandingCover[];
  anchor: () => DOMRect | undefined;
  surface: HTMLElement;
  headline?: HTMLElement;
  animated: boolean;
}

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
const HOLE_MARGIN = 0.74;
const TOP_FADE = 120;
const SHADE = { reach: 0.42, strength: 0.62 };

const KNOT: KnotShape = { windings: 2, undulations: 3, radius: 1, tube: 0.28, lift: 0.7, facing: 1.5, stretch: 1 };

type GL = WebGL2RenderingContext;

function compile(gl: GL, type: number, source: string) {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
  return shader;
}

function link(gl: GL, vertex: string, fragment: string) {
  const program = gl.createProgram()!;
  const shaders = [compile(gl, gl.VERTEX_SHADER, vertex), compile(gl, gl.FRAGMENT_SHADER, fragment)];
  for (const shader of shaders) gl.attachShader(program, shader);
  gl.linkProgram(program);
  for (const shader of shaders) gl.deleteShader(shader);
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
      gl.deleteFramebuffer(multisample);
      gl.deleteFramebuffer(resolve);
      gl.deleteRenderbuffer(color);
      gl.deleteRenderbuffer(depth);
      gl.deleteTexture(scene);
    },
  };
}

export function mountCoverRibbon(canvas: HTMLCanvasElement, options: RibbonOptions) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false });
  if (!gl) return () => {};
  const { surface } = options;
  const covers = options.covers.slice(0, MAX_COVERS);
  const count = covers.length;
  const ribbon = createRibbon(count, SUBDIVISIONS);
  const ribbonProgram = link(gl, ribbonVertex, ribbonFragment);
  const headlineProgram = link(gl, headlineVertex, headlineFragment);
  const compositeProgram = link(gl, compositeVertex, compositeFragment);
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
  const target = createTarget(gl);
  const lenses = createLensReader(surface);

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

  const headlineVao = gl.createVertexArray();
  gl.bindVertexArray(headlineVao);
  const headlineBuffer = gl.createBuffer();
  const headlineVertices = new Float32Array(4 * 5);
  gl.bindBuffer(gl.ARRAY_BUFFER, headlineBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, headlineVertices.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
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

  gl.useProgram(headlineProgram);
  gl.uniform1i(gl.getUniformLocation(headlineProgram, 'uHeadline'), 1);
  const headlineProjection = gl.getUniformLocation(headlineProgram, 'uProjection');

  const compositeUniform = (name: string) => gl.getUniformLocation(compositeProgram, name);
  gl.useProgram(compositeProgram);
  gl.uniform1i(compositeUniform('uScene'), 2);
  gl.uniform1f(compositeUniform('uFade'), TOP_FADE);
  const sizeUniform = compositeUniform('uSize');
  const ratioUniform = compositeUniform('uRatio');
  const countUniform = compositeUniform('uCount');
  const boxUniform = compositeUniform('uBox');
  const shapeUniform = compositeUniform('uShape');

  const headlineTexture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, headlineTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  let headlineVersion = 0;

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
      gl!.activeTexture(gl!.TEXTURE0);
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
  let ratio = 1;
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
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(canvas.clientWidth, 1);
    height = Math.max(canvas.clientHeight, 1);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    const changed = canvas.width !== pixelWidth || canvas.height !== pixelHeight;
    if (changed) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    target.size(pixelWidth, pixelHeight);
    const projection = perspective(width / height);
    gl!.useProgram(ribbonProgram);
    gl!.uniformMatrix4fv(ribbonProjection, false, projection);
    gl!.useProgram(headlineProgram);
    gl!.uniformMatrix4fv(headlineProjection, false, projection);
    gl!.useProgram(compositeProgram);
    gl!.uniform2f(sizeUniform, width, height);
    gl!.uniform1f(ratioUniform, pixelWidth / width);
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

  function world(x: number, y: number) {
    return [(x / width * 2 - 1) * (width / height), 1 - (y / height) * 2];
  }

  function drawHeadline() {
    if (!headline?.version) return false;
    if (headline.version !== headlineVersion) {
      headlineVersion = headline.version;
      gl!.activeTexture(gl!.TEXTURE1);
      gl!.bindTexture(gl!.TEXTURE_2D, headlineTexture);
      gl!.pixelStorei(gl!.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, headline.canvas);
      gl!.pixelStorei(gl!.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    const rect = headline.rect();
    const [left, top] = world(rect.left - HEADLINE_BLEED, rect.top - HEADLINE_BLEED);
    const [right, bottom] = world(rect.right + HEADLINE_BLEED, rect.bottom + HEADLINE_BLEED);
    headlineVertices.set([
      left, top, 0, 0, 0,
      right, top, 0, 1, 0,
      left, bottom, 0, 0, 1,
      right, bottom, 0, 1, 1,
    ]);
    gl!.useProgram(headlineProgram);
    gl!.bindVertexArray(headlineVao);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, headlineBuffer);
    gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, headlineVertices);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  function shade() {
    const rect = options.headline?.getBoundingClientRect();
    if (!rect?.width) return [0, 0, 0, 0];
    return [rect.left / width * 2 - 1, 1 - rect.bottom / height * 2, rect.right / width * 2 - 1, 1 - rect.top / height * 2];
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
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D_ARRAY, texture);
    if (mipmapsDirty) {
      gl!.generateMipmap(gl!.TEXTURE_2D_ARRAY);
      mipmapsDirty = false;
    }
    gl!.uniform4fv(tonesUniform, tones);
    gl!.uniform4fv(shadeUniform, shade());
    gl!.uniform3f(shadeStyleUniform, SHADE.reach, headline?.version ? SHADE.strength : 0, width / height);
    gl!.drawElements(gl!.TRIANGLES, ribbon.indices.length, gl!.UNSIGNED_SHORT, 0);
    drawHeadline();
    target.blit();

    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.disable(gl!.DEPTH_TEST);
    gl!.disable(gl!.BLEND);
    gl!.useProgram(compositeProgram);
    gl!.bindVertexArray(compositeVao);
    gl!.activeTexture(gl!.TEXTURE2);
    gl!.bindTexture(gl!.TEXTURE_2D, target.scene);
    const lensCount = lenses.read();
    gl!.uniform1i(countUniform, lensCount);
    gl!.uniform4fv(boxUniform, lenses.boxes);
    gl!.uniform4fv(shapeUniform, lenses.shapes);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    gl!.bindVertexArray(null);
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

  const headline: HeadlineLayer | undefined = options.headline && createHeadlineLayer(options.headline, () => {
    if (!options.animated) requestDraw();
  });

  const onPointer = (event: PointerEvent) => {
    if (event.pointerType === 'touch' && !motion.held) return;
    pointerX = (event.clientX / width) * 2 - 1;
    pointerY = (event.clientY / height) * 2 - 1;
  };
  const angleOf = (event: PointerEvent) => {
    const [x, y] = world(event.clientX, event.clientY);
    return angleAround(x, y, center);
  };
  const onGrab = (event: PointerEvent) => {
    if (motion.held || !event.isPrimary || event.button !== 0) return;
    if ((event.target as Element).closest('button, a, input, select, textarea, label, [role="button"], [data-interactive]')) return;
    surface.setPointerCapture(event.pointerId);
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

  resize();
  observer.observe(canvas);
  surface.dataset.optics = 'scene';
  window.addEventListener('pointermove', onPointer, { passive: true });
  surface.addEventListener('pointerdown', onGrab);
  surface.addEventListener('pointermove', onDrag, { passive: true });
  surface.addEventListener('pointerup', onRelease);
  surface.addEventListener('pointercancel', onRelease);
  document.addEventListener('visibilitychange', onVisibility);
  start();

  return () => {
    stop();
    loader?.abort();
    headline?.dispose();
    observer.disconnect();
    delete surface.dataset.optics;
    window.removeEventListener('pointermove', onPointer);
    surface.removeEventListener('pointerdown', onGrab);
    surface.removeEventListener('pointermove', onDrag);
    surface.removeEventListener('pointerup', onRelease);
    surface.removeEventListener('pointercancel', onRelease);
    document.removeEventListener('visibilitychange', onVisibility);
    target.dispose();
    gl.deleteTexture(texture);
    gl.deleteTexture(headlineTexture);
    gl.deleteBuffer(vertexBuffer);
    gl.deleteBuffer(indexBuffer);
    gl.deleteBuffer(headlineBuffer);
    gl.deleteVertexArray(ribbonVao);
    gl.deleteVertexArray(headlineVao);
    gl.deleteVertexArray(compositeVao);
    gl.deleteProgram(ribbonProgram);
    gl.deleteProgram(headlineProgram);
    gl.deleteProgram(compositeProgram);
  };
}
