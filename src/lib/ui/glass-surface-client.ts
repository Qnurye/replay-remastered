import { normalizeCrystalConfig, type SurfaceMessage, type SurfaceTarget } from './glass-surface';

export function createGlassWorker() {
  return new Worker(new URL('./liquid-lens.worker.ts', import.meta.url), { type: 'module' });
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
  const [top, middle, bottom] = canvas.parentElement!.querySelectorAll('canvas');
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
  options: { radius?: number; bezel?: number; rim?: Uint8Array },
) {
  const id = ++serial;
  const host = canvas.parentElement!;
  const owner = host.parentElement!;
  const source = owner.hasAttribute('data-glass-lens') ? owner.parentElement! : owner;
  const scene = owner.closest<HTMLElement>('[data-surface]');
  let visible = false;
  let width = 0;
  let height = 0;
  let rim = options.rim;
  let timer: number | undefined;
  let previous = '';

  function update() {
    if (!visible || failed || width < 2 || height < 2) return;
    const style = getComputedStyle(owner);
    const tone = source.dataset.glassTone;
    const config = normalizeCrystalConfig({
      width, height,
      radius: options.radius ?? parseFloat(style.borderTopLeftRadius),
      bezel: options.bezel,
      dpr: Math.min(window.devicePixelRatio || 1, Math.sqrt(960000 / (width * height))),
      bgColor: style.getPropertyValue('--bg').trim(),
      isDark: (tone ?? scene?.dataset.surface) !== 'light',
    });
    const signature = JSON.stringify(config);
    if (signature === previous) return;
    try {
      startWorker();
      const surface = previous ? undefined : transferSurface(canvas);
      clients.set(id, show);
      post({ type: 'surface', id, canvas: surface, config, rim });
      previous = signature;
    } catch {
      clients.delete(id);
      if (!clients.size) releaseWorker();
      show(false);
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
  theme.observe(source, { attributes: true, attributeFilter: ['data-glass-tone'] });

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
      if (clients.delete(id)) post({ type: 'dispose', id });
      if (!clients.size) releaseWorker();
    },
  };
}
