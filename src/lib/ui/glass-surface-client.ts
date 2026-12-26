import {
  normalizeCrystalConfig, surfaceDpr, surfaceRadius,
  type GlassPalette, type SurfaceFrame, type SurfaceMessage, type SurfaceReply,
} from './glass-surface';
import { stretchCanvas } from './stretch-canvas';
import { trackGlassPress } from './track-press';

export function createGlassWorker() {
  return new Worker(new URL('./liquid-lens.worker.ts', import.meta.url), { type: 'module' });
}

export function glassPalette(source: HTMLElement, style = getComputedStyle(source)): GlassPalette {
  const tone = source.dataset.glassTone;
  const isDark = (tone ?? source.closest<HTMLElement>('[data-surface]')?.dataset.surface) !== 'light';
  return {
    isDark,
    bgColor: style.getPropertyValue(tone ? '--lg-base' : '--bg').trim() || (isDark ? '#11100f' : '#ffffff'),
    inkColor: style.getPropertyValue(tone ? '--lg-ink' : '--text-primary').trim() || (isDark ? '#f4efe8' : '#101013'),
    accentColor: style.getPropertyValue('--accent').trim() || '#d9a066',
  };
}

let probe: CanvasRenderingContext2D | null | undefined;

function painted(sample: ImageBitmap) {
  if (probe === undefined) {
    const pixel = document.createElement('canvas');
    pixel.width = pixel.height = 1;
    probe = pixel.getContext('2d', { willReadFrequently: true });
  }
  if (!probe) return true;
  probe.globalCompositeOperation = 'copy';
  probe.drawImage(sample, 0, 0);
  return probe.getImageData(0, 0, 1, 1).data[3] > 0;
}

async function presented(canvas: HTMLCanvasElement) {
  const sample = await createImageBitmap(canvas, Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1);
  try {
    return canvas.dataset.glassRenderer === 'handle' || painted(sample);
  } finally {
    sample.close();
  }
}

export function onGlassPaint(canvas: HTMLCanvasElement, show: (ready: boolean) => void) {
  let revision = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  return (ready: boolean) => {
    const current = ++revision;
    clearTimeout(retry);
    if (!ready || typeof createImageBitmap !== 'function') return show(ready);
    const mounted = () => current === revision && canvas.isConnected;
    const deadline = performance.now() + 1500;
    let attempts = 0;
    async function reveal() {
      if (!mounted()) return;
      if (canvas.dataset.glassRenderer !== 'surface' && (canvas.width <= 1 || canvas.height <= 1)) {
        if (performance.now() < deadline) requestAnimationFrame(reveal);
        else show(false);
        return;
      }
      const visible = await presented(canvas).catch(() => false);
      if (!mounted()) return;
      if (visible) {
        requestAnimationFrame(() => { if (mounted()) show(true); });
        return;
      }
      const remaining = deadline - performance.now();
      if (remaining <= 0) return show(false);
      if (++attempts <= 2) return requestAnimationFrame(reveal);
      const delay = Math.min(16 * 2 ** (attempts - 3), 250, remaining);
      retry = setTimeout(() => { if (mounted()) requestAnimationFrame(reveal); }, delay);
    }
    requestAnimationFrame(reveal);
  };
}

interface SurfaceClient {
  present(ready: boolean): void;
  receive(frame: SurfaceFrame): void;
}

const clients = new Map<number, SurfaceClient>();
let worker: Worker | undefined;
let serial = 0;
let failed = false;

function post(message: SurfaceMessage) {
  const canvas = message.type === 'surface' && message.canvas;
  worker?.postMessage(message, canvas ? [canvas] : []);
}

function visibility() {
  post({ type: 'visibility', hidden: document.hidden });
}

function releaseWorker() {
  document.removeEventListener('visibilitychange', visibility);
  worker?.terminate();
  worker = undefined;
}

function fail() {
  failed = true;
  releaseWorker();
  for (const client of clients.values()) client.present(false);
  clients.clear();
}

function startWorker() {
  if (worker || failed) return;
  worker = createGlassWorker();
  worker.onmessage = ({ data }: MessageEvent<'failed' | SurfaceReply>) => {
    if (data === 'failed') return fail();
    const client = clients.get(data.id);
    if (data.type === 'ready') client?.present(true);
    else if (client) client.receive(data);
    else data.frame.close();
  };
  worker.onerror = fail;
  document.addEventListener('visibilitychange', visibility);
  if (document.hidden) visibility();
}

export function connectSurface(
  canvas: HTMLCanvasElement,
  show: (ready: boolean) => void,
  options: { bezel?: number; rim?: Uint8Array; stretch?: boolean },
) {
  if (failed) return;
  const stretched = options.stretch ? stretchCanvas(canvas) : undefined;
  if (options.stretch && !stretched) return;
  const id = ++serial;
  const host = canvas.parentElement!;
  const owner = host.parentElement!;
  const source = owner.hasAttribute('data-glass-lens') ? owner.parentElement! : owner;
  const scene = owner.closest<HTMLElement>('[data-surface]');
  const primeCard = owner.classList.contains('lg-card');
  let visible = false;
  let width = 0;
  let height = 0;
  let rim = options.rim;
  let timer: number | undefined;
  let previous = '';
  let stopPress: (() => void) | undefined;

  function present(ready: boolean) {
    if (ready) {
      stopPress ??= trackGlassPress(source, x => post({ type: 'press', id, x }));
    } else {
      stopPress?.();
      stopPress = undefined;
      stretched?.release();
    }
    show(ready);
  }

  function receive(frame: SurfaceFrame) {
    stretched?.present(frame);
    post({ type: 'presented', id });
  }

  function update() {
    if (failed || width < 2 || height < 2) return;
    if (!visible && (!primeCard || previous)) return;
    const style = getComputedStyle(host);
    const config = normalizeCrystalConfig({
      ...glassPalette(source, style),
      width, height,
      radius: surfaceRadius(style.borderTopLeftRadius, width, height),
      bottomRadius: surfaceRadius(style.borderBottomLeftRadius, width, height),
      bezel: options.bezel,
      dpr: surfaceDpr(width, height, window.devicePixelRatio || 1),
      bodyAlpha: Number(style.getPropertyValue('--glass-body-opacity').trim() || 1),
      refractive: owner.classList.contains('refractive'),
      selected: source.classList.contains('is-active'),
    });
    const signature = JSON.stringify(config);
    if (signature === previous) return;
    try {
      startWorker();
      const surface = previous || stretched ? undefined : canvas.transferControlToOffscreen();
      clients.set(id, { present, receive });
      post({ type: 'surface', id, canvas: surface, config, rim });
      previous = signature;
    } catch {
      clients.delete(id);
      if (!clients.size) releaseWorker();
      present(false);
    }
  }

  function scheduleUpdate() {
    clearTimeout(timer);
    if (previous) timer = window.setTimeout(update, 80);
    else update();
  }

  const resize = new ResizeObserver(([{ contentRect }]) => {
    width = contentRect.width;
    height = contentRect.height;
    stretched?.resize(width, height);
    scheduleUpdate();
  });
  resize.observe(host);
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) update();
  });
  observer.observe(host);
  const theme = new MutationObserver(scheduleUpdate);
  if (scene) theme.observe(scene, { attributes: true, attributeFilter: ['style', 'data-surface'] });
  theme.observe(source, { attributes: true, attributeFilter: ['data-glass-tone', 'data-glass-mixed', 'class'] });
  if (owner !== source) theme.observe(owner, { attributes: true, attributeFilter: ['class', 'style'] });

  return {
    light(next: Uint8Array) {
      if (rim === next) return;
      rim = next;
      if (previous) post({ type: 'light', id, rim });
    },
    destroy() {
      clearTimeout(timer);
      observer.disconnect();
      resize.disconnect();
      theme.disconnect();
      stopPress?.();
      stretched?.release();
      if (clients.delete(id)) post({ type: 'dispose', id });
      if (!clients.size) releaseWorker();
    },
  };
}
