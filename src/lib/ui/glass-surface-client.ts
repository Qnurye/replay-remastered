import { CRYSTAL_MARGIN, normalizeCrystalConfig, surfaceRadius, type GlassPalette, type SurfaceMessage, type SurfaceTarget } from './glass-surface';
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

function surfaceLayers(canvas: HTMLCanvasElement) {
  return canvas.dataset.glassSlice ? [...canvas.parentElement!.querySelectorAll('canvas')] : [canvas];
}

const edgeSpan = 4 * CRYSTAL_MARGIN;
let probe: CanvasRenderingContext2D | null | undefined;

function painted(strip: ImageBitmap, width: number, height: number) {
  if (probe === undefined) {
    const sample = document.createElement('canvas');
    sample.width = sample.height = edgeSpan;
    probe = sample.getContext('2d', { willReadFrequently: true });
  }
  if (!probe) return true;
  probe.globalCompositeOperation = 'copy';
  probe.drawImage(strip, 0, 0);
  const { data } = probe.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
  return false;
}

async function presentLayer(canvas: HTMLCanvasElement) {
  const { glassSlice, glassRenderer } = canvas.dataset;
  const side = glassSlice === 'middle';
  const width = side ? Math.min(canvas.width, edgeSpan) : 1;
  const height = glassSlice && !side ? Math.min(canvas.height, edgeSpan) : 1;
  const x = side ? 0 : Math.floor(canvas.width / 2);
  const y = glassSlice === 'bottom' ? canvas.height - height : glassSlice === 'top' ? 0 : Math.floor(canvas.height / 2);
  const strip = await createImageBitmap(canvas, x, y, width, height);
  try {
    return glassRenderer === 'handle' || painted(strip, width, height);
  } finally {
    strip.close();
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
    let pending: HTMLCanvasElement[] | undefined;
    async function reveal() {
      if (!mounted()) return;
      if (canvas.dataset.glassRenderer !== 'surface' && (canvas.width <= 1 || canvas.height <= 1)) {
        if (performance.now() < deadline) requestAnimationFrame(reveal);
        else show(false);
        return;
      }
      const layers = pending ?? surfaceLayers(canvas);
      const samples = await Promise.allSettled(layers.map(presentLayer));
      if (!mounted()) return;
      pending = layers.filter((_, index) => {
        const sample = samples[index];
        return sample.status === 'rejected' || !sample.value;
      });
      if (!pending.length) {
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

const clients = new Map<number, (ready: boolean) => void>();
let worker: Worker | undefined;
let serial = 0;
let failed = false;

function post(message: SurfaceMessage) {
  const canvas = message.type === 'surface' && message.canvas;
  worker?.postMessage(message, canvas ? [canvas].flat() : []);
}

function transferSurface(canvas: HTMLCanvasElement): SurfaceTarget {
  if (!canvas.dataset.glassSlice) return canvas.transferControlToOffscreen();
  const [top, middle, bottom] = surfaceLayers(canvas);
  return [top.transferControlToOffscreen(), middle.transferControlToOffscreen(), bottom.transferControlToOffscreen()];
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
  for (const notify of clients.values()) notify(false);
}

function startWorker() {
  if (worker || failed) return;
  worker = createGlassWorker();
  worker.onmessage = ({ data }) => {
    if (data === 'failed') fail();
    else if (data.type === 'ready') clients.get(data.id)?.(true);
  };
  worker.onerror = fail;
  document.addEventListener('visibilitychange', visibility);
  if (document.hidden) visibility();
}

export function connectSurface(
  canvas: HTMLCanvasElement,
  show: (ready: boolean) => void,
  options: { bezel?: number; rim?: Uint8Array },
) {
  if (failed) return;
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
    }
    show(ready);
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
      dpr: Math.min(window.devicePixelRatio || 1, Math.sqrt(960000 / (width * height))),
      bodyAlpha: Number(style.getPropertyValue('--glass-body-opacity').trim() || 1),
      refractive: owner.classList.contains('refractive'),
      selected: source.classList.contains('is-active'),
    });
    const signature = JSON.stringify(config);
    if (signature === previous) return;
    try {
      startWorker();
      const surface = previous ? undefined : transferSurface(canvas);
      clients.set(id, present);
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
      if (clients.delete(id)) post({ type: 'dispose', id });
      if (!clients.size) releaseWorker();
    },
  };
}
