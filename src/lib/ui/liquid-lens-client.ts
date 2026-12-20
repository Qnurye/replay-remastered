export type LensInput =
  | { type: 'down' | 'move'; x: number; y?: number; index?: number; time: number }
  | { type: 'up'; x?: number; y?: number; dragged?: boolean; time: number; index?: number }
  | { type: 'select'; index: number }
  | { type: 'tick'; seconds: number };

export type LensSettings =
  | { mode: 'segmented'; count: number; index: number; bgColor: string; inkColor: string; accentColor: string; isDark: boolean; labels: string }
  | { mode: 'handle'; leftColor: string; rightColor: string; dragging: boolean; velocity: number; seamPercent: number };

export type LensLayout = LensSettings & { width: number; height: number; dpr: number; reducedChroma: boolean };
export type LensMessage = LensInput | { type: 'layout'; layout: LensLayout; canvas?: OffscreenCanvas; labelBitmap?: ImageBitmap };

export function segmentPress(
  options: readonly { value: string }[],
  button: Pick<HTMLButtonElement, 'value' | 'offsetWidth'> | null,
  width: number,
  x: number,
) {
  const count = Math.max(1, options.length);
  const slot = Math.max(1, (width - 6) / count);
  if (button) {
    const hit = options.findIndex(option => option.value === button.value);
    if (hit >= 0) return { index: hit, extent: button.offsetWidth || slot };
  }
  return { index: Math.max(0, Math.min(count - 1, Math.floor((x - 3) / slot))), extent: slot };
}

export function connectLens(
  canvas: HTMLCanvasElement,
  makeWorker: () => Worker,
  settings: () => LensSettings,
  show: (active: boolean) => void,
  rasterize?: (dpr: number) => ImageBitmap | undefined,
) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const transparency = matchMedia('(prefers-reduced-transparency: reduce)');
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  let worker: Worker | undefined;
  let failed = false;
  function stop() {
    worker?.terminate();
    worker = undefined;
    failed = true;
    show(false);
  }
  let lastLayout = '';
  function update() {
    const config = settings();
    if (failed || typeof OffscreenCanvas === 'undefined' || typeof canvas.transferControlToOffscreen !== 'function') return;
    if (motion.matches) {
      lastLayout = '';
      show(false);
      worker?.postMessage({ type: 'pause' });
      return;
    }
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const host = canvas.parentElement;
    if (!width || !height || (host && (!host.clientWidth || !host.clientHeight))) return;
    const minPadding = config.mode === 'handle' ? 28 : 48;
    if (width <= minPadding || height <= minPadding) return;
    try {
      const layout = { ...config, width, height, dpr: devicePixelRatio, reducedChroma: transparency.matches };
      const key = JSON.stringify(layout);
      if (key === lastLayout) return;
      const labelBitmap = rasterize?.(layout.dpr);
      if (rasterize && !labelBitmap) return;
      lastLayout = key;
      const transfer: Transferable[] = labelBitmap ? [labelBitmap] : [];
      let surface: OffscreenCanvas | undefined;
      if (!worker) {
        worker = makeWorker();
        worker.onerror = stop;
        worker.onmessage = ({ data }) => {
          if (data === 'ready') show(!motion.matches);
          if (data === 'failed') stop();
        };
        surface = canvas.transferControlToOffscreen();
        transfer.push(surface);
      }
      worker.postMessage({ type: 'layout', layout, canvas: surface, labelBitmap }, transfer);
    } catch {
      stop();
    }
  }
  const resize = new ResizeObserver(update);
  resize.observe(canvas);
  const theme = new MutationObserver(update);
  for (let node = canvas.parentElement; node; node = node.parentElement) {
    theme.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-surface'] });
  }
  const queries = [motion, transparency, scheme];
  for (const query of queries) query.addEventListener('change', update);
  window.addEventListener('resize', update);
  update();
  return {
    update,
    input(event: LensInput) {
      if (!motion.matches) worker?.postMessage(event);
    },
    destroy() {
      resize.disconnect();
      theme.disconnect();
      for (const query of queries) query.removeEventListener('change', update);
      window.removeEventListener('resize', update);
      stop();
    },
  };
}
