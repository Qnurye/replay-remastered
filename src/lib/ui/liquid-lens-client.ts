import { SEGMENT_INSET, segmentWidth, targetDock, type createDockSimulation } from './rida-physics';
import type { GlassPalette } from './glass-surface';
import { lightweightReport } from '../report-recovery';

export type LensInput =
  | { type: 'down' | 'move'; x: number; y?: number; index?: number; time: number }
  | { type: 'up'; x?: number; y?: number; dragged?: boolean; time: number; index?: number }
  | { type: 'select'; index: number; labelBitmap?: ImageBitmap }
  | { type: 'tick'; seconds: number };

export type LensSettings =
  | (GlassPalette & { mode: 'segmented'; count: number; index: number; labels: string })
  | { mode: 'handle'; leftColor: string; rightColor: string; dragging: boolean; velocity: number; seamPercent: number };

export type LensLayout = LensSettings & { width: number; height: number; dpr: number; reducedChroma: boolean };
export type LensMessage =
  | LensInput
  | { type: 'layout'; generation: number; layout: LensLayout; canvas?: OffscreenCanvas; labelBitmap?: ImageBitmap }
  | { type: 'labels'; labelBitmap: ImageBitmap }
  | { type: 'pause' | 'park' };

type Dock = ReturnType<typeof createDockSimulation>;

export function settleOn(dock: Dock, index: number) {
  if (dock.pressed || dock.x.target === dock.start + index * dock.extent) return false;
  targetDock(dock, index);
  return true;
}

function splitLayout(layout: LensLayout) {
  if (layout.mode !== 'segmented') return { frame: JSON.stringify(layout), labels: '', index: undefined };
  const { index, labels, ...frame } = layout;
  return { frame: JSON.stringify(frame), labels, index };
}

export function segmentPress(
  options: readonly { value: string }[],
  button: Pick<HTMLButtonElement, 'value' | 'offsetWidth'> | null,
  width: number,
  x: number,
) {
  const count = Math.max(1, options.length);
  const slot = Math.max(1, segmentWidth(width, count));
  if (button) {
    const hit = options.findIndex(option => option.value === button.value);
    if (hit >= 0) return { index: hit, extent: button.offsetWidth || slot };
  }
  return { index: Math.max(0, Math.min(count - 1, Math.floor((x - SEGMENT_INSET) / slot))), extent: slot };
}

let nextGeneration = 0;

export function connectLens(
  canvas: HTMLCanvasElement,
  makeWorker: () => Worker,
  settings: () => LensSettings,
  show: (active: boolean) => void,
  rasterize?: (dpr: number) => ImageBitmap | undefined,
  reuse?: { worker?: Worker; release: (worker: Worker) => void },
) {
  const flat = matchMedia('(prefers-reduced-motion: reduce), (prefers-contrast: more), (forced-colors: active)');
  const transparency = matchMedia('(prefers-reduced-transparency: reduce)');
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  const host = canvas.parentElement;
  let width = canvas.clientWidth;
  let height = canvas.clientHeight;
  let hosted = !host || (host.clientWidth > 0 && host.clientHeight > 0);
  let worker: Worker | undefined;
  let failed = false;
  let generation = ++nextGeneration;
  let interacting = false;
  let pendingLayout = false;
  function stop() {
    worker?.terminate();
    worker = undefined;
    failed = true;
    show(false);
  }
  const unsent = { frame: '', labels: '', index: undefined as number | undefined };
  let sent = { ...unsent };
  function post(message: LensMessage, transfer: Transferable[] = []) {
    worker?.postMessage(message, transfer);
  }
  function refresh(next: typeof sent, dpr: number) {
    const labelBitmap = next.labels !== sent.labels ? rasterize?.(dpr) : undefined;
    if (labelBitmap) sent.labels = next.labels;
    if (!interacting && next.index !== undefined && next.index !== sent.index) {
      sent.index = next.index;
      post({ type: 'select', index: next.index, labelBitmap }, labelBitmap ? [labelBitmap] : []);
    } else if (labelBitmap) {
      post({ type: 'labels', labelBitmap }, [labelBitmap]);
    }
  }
  function update() {
    const config = settings();
    if (failed || typeof OffscreenCanvas === 'undefined' || typeof canvas.transferControlToOffscreen !== 'function') return;
    if (flat.matches || lightweightReport()) {
      generation = ++nextGeneration;
      sent = { ...unsent };
      show(false);
      post({ type: 'pause' });
      return;
    }
    if (!width || !height || !hosted) return;
    const minPadding = config.mode === 'handle' ? 28 : 48;
    if (width <= minPadding || height <= minPadding) return;
    try {
      const layout: LensLayout = { ...config, width, height, dpr: devicePixelRatio, reducedChroma: transparency.matches };
      const next = splitLayout(layout);
      if (interacting) {
        pendingLayout ||= next.frame !== sent.frame || next.index !== sent.index;
        if (worker) refresh(next, layout.dpr);
        return;
      }
      if (worker && next.frame === sent.frame) {
        refresh(next, layout.dpr);
        return;
      }
      const labelBitmap = rasterize?.(layout.dpr);
      if (rasterize && !labelBitmap) return;
      sent = next;
      const transfer: Transferable[] = labelBitmap ? [labelBitmap] : [];
      let surface: OffscreenCanvas | undefined;
      if (!worker) {
        worker = reuse?.worker ?? makeWorker();
        worker.onerror = stop;
        worker.onmessage = ({ data }) => {
          if (data?.type === 'ready' && data.generation === generation) show(!flat.matches);
          if (data === 'failed') stop();
        };
        if (!reuse?.worker) {
          surface = canvas.transferControlToOffscreen();
          transfer.push(surface);
        }
      }
      post({ type: 'layout', generation, layout, canvas: surface, labelBitmap }, transfer);
    } catch {
      stop();
    }
  }
  const resize = new ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      if (target === canvas) {
        width = Math.round(contentRect.width);
        height = Math.round(contentRect.height);
      } else {
        hosted = contentRect.width > 0 && contentRect.height > 0;
      }
    }
    update();
  });
  resize.observe(canvas);
  const theme = new MutationObserver(update);
  const scene = host?.closest('[data-surface]');
  if (host) {
    resize.observe(host);
    theme.observe(host, { attributes: true, attributeFilter: ['data-glass-tone'] });
  }
  if (scene) theme.observe(scene, { attributes: true, attributeFilter: ['data-surface', 'style'] });
  const queries = [flat, transparency, scheme];
  for (const query of queries) query.addEventListener('change', update);
  window.addEventListener('resize', update);
  update();
  return {
    update,
    setInteracting(active: boolean) {
      interacting = active;
      if (!active && pendingLayout) {
        pendingLayout = false;
        update();
      }
    },
    input(event: LensInput) {
      if (!flat.matches) post(event);
    },
    destroy() {
      resize.disconnect();
      theme.disconnect();
      for (const query of queries) query.removeEventListener('change', update);
      window.removeEventListener('resize', update);
      if (!failed && reuse) {
        const retained = worker ?? reuse.worker;
        if (retained) reuse.release(retained);
        worker = undefined;
      }
      stop();
    },
  };
}
