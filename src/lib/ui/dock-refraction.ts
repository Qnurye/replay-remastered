import { GLASS_SCALE } from './glass-optics';
import { createGlassProgram } from './glass-shader';
import { LENS_BEZEL, LENS_INNER_SCALE, roundedRectSdf } from './lens-optics';

type Context = CanvasRenderingContext2D;

function createProjector() {
  const surface = document.createElement('canvas');
  const options: WebGLContextAttributes = { alpha: true, antialias: false, premultipliedAlpha: true };
  const modern = surface.getContext('webgl2', options);
  const gl = modern ?? surface.getContext('webgl', options);
  if (!gl) return;
  const uniform = createGlassProgram(gl, !!modern, 'projection');
  return (output: Context) => {
    const { canvas } = output;
    const { width, height } = canvas;
    if (width > surface.width) surface.width = width;
    if (height > surface.height) surface.height = height;
    gl.viewport(0, 0, width, height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.uniform2f(uniform('viewport'), width / GLASS_SCALE, height / GLASS_SCALE);
    gl.uniform1f(uniform('pixel'), 1 / GLASS_SCALE);
    gl.uniform1f(uniform('fit'), 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.isContextLost()) return false;
    output.drawImage(surface, 0, surface.height - height, width, height, 0, 0, width, height);
    return true;
  };
}

function lensMask(width: number, height: number) {
  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  const ctx = mask.getContext('2d');
  if (!ctx) return;
  const pixels = ctx.createImageData(width, height);
  const radius = Math.min(width, height) / 2;
  const band = Math.min(radius, LENS_BEZEL * GLASS_SCALE) * 0.85;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const { distance } = roundedRectSdf(x + 0.5 - width / 2, y + 0.5 - height / 2, width / 2, height / 2, radius);
      const t = Math.max(0, Math.min(1, 1 + distance / band));
      pixels.data[4 * (y * width + x) + 3] = 255 * t * t * (3 - 2 * t);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return mask;
}

let projector: ReturnType<typeof createProjector> | null = null;
const masks = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

function project(output: Context) {
  try {
    if (projector === null) projector = createProjector();
    return projector?.(output);
  } catch {
    if (projector === null) projector = undefined;
    return false;
  }
}

export function refractDock(output: Context) {
  const { canvas } = output;
  const { width, height } = canvas;
  let mask = masks.get(canvas);
  output.save();
  output.resetTransform();
  output.globalAlpha = 1;
  output.globalCompositeOperation = 'copy';
  try {
    if (!mask && project(output)) return;
    if (!mask || mask.width !== width || mask.height !== height) {
      mask = lensMask(width, height);
      if (!mask) return output.clearRect(0, 0, width, height);
      masks.set(canvas, mask);
    }
    const scale = LENS_INNER_SCALE;
    output.drawImage(canvas, width * (1 - scale) / 2, height * (1 - scale) / 2, width * scale, height * scale, 0, 0, width, height);
    output.globalCompositeOperation = 'destination-in';
    output.drawImage(mask, 0, 0);
  } finally {
    output.restore();
  }
}
