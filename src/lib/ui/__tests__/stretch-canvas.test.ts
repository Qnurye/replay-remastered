import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CRYSTAL_MARGIN, surfaceDpr, surfacePixels, type SurfaceFrame, type SurfaceMessage } from '../glass-surface';
import { stretchCanvas } from '../stretch-canvas';

type Row = { source: number; painted: number };

function raster() {
  let width = 300;
  let height = 150;
  let rows: Row[] = [];
  const blank = () => { rows = Array.from({ length: height }, () => ({ source: NaN, painted: 0 })); };
  const drawImage = vi.fn((
    frame: ImageBitmap,
    sx: number, sy: number, sw = frame.width, sh = frame.height,
    x = 0, y = 0, w = sw, h = sh,
  ) => {
    if (vi.mocked(frame.close).mock.calls.length) throw new Error('Drew a closed frame');
    expect([sx, sw, x, w]).toEqual([0, frame.width, 0, width]);
    for (const edge of [sy, sh, y, h]) expect(Number.isInteger(edge)).toBe(true);
    for (let row = y; row < y + h; row++) {
      rows[row].source = sy + (row + 0.5 - y) * sh / h;
      rows[row].painted++;
    }
  });
  const transferControlToOffscreen = vi.fn();
  const canvas = {
    get width() { return width; },
    set width(next) { width = next; blank(); },
    get height() { return height; },
    set height(next) { height = next; blank(); },
    getContext: () => ({ drawImage, clearRect: blank }),
    transferControlToOffscreen,
  };
  return { canvas: canvas as unknown as HTMLCanvasElement, drawImage, transferControlToOffscreen, rows: () => rows };
}

function rendered(width: number, height: number, density = 3, radius = 18) {
  const dpr = surfaceDpr(width, height, density);
  const close = vi.fn();
  const frame = { width: surfacePixels(width, dpr), height: surfacePixels(height, dpr), close } as unknown as ImageBitmap;
  return { frame, dpr, close, cap: Math.ceil((CRYSTAL_MARGIN + radius) * dpr) };
}

function rims(rows: Row[], { frame, dpr }: SurfaceFrame, height: number) {
  const scale = rows.length / (height + 2 * CRYSTAL_MARGIN);
  const top = rows.findIndex(row => row.source >= CRYSTAL_MARGIN * dpr);
  const bottom = [...rows].reverse().findIndex(row => row.source <= frame.height - CRYSTAL_MARGIN * dpr);
  return [top, bottom].map(offset => offset / scale - CRYSTAL_MARGIN);
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('keeps one gapless image with pinned rims while a panel opens, reverses and closes', () => {
  const { canvas, rows } = raster();
  const stretched = stretchCanvas(canvas)!;
  const frame = rendered(350, 65);
  stretched.resize(350, 65);
  stretched.present(frame);
  expect(rows().map(row => row.source)).toEqual(Array.from({ length: frame.frame.height }, (_, row) => row + 0.5));
  for (const height of [65.5625, 91.3, 182.72, 334.28125, 612.4, 287.9, 104.0625, 420.5, 65]) {
    stretched.resize(350, height);
    expect(rows().every(row => row.painted === 1)).toBe(true);
    for (const offset of rims(rows(), frame, height)) expect(Math.abs(offset)).toBeLessThan(1);
  }
  expect(canvas).toMatchObject({ width: frame.frame.width, height: frame.frame.height });
  expect(rows().map(row => row.source)).toEqual(Array.from({ length: frame.frame.height }, (_, row) => row + 0.5));
});

it('holds the pixel budget of the next repaint while a sharper frame is still cached', () => {
  const { canvas } = raster();
  const stretched = stretchCanvas(canvas)!;
  const collapsed = rendered(350, 65);
  expect(collapsed.dpr).toBe(3);
  stretched.present(collapsed);
  for (const [width, height] of [[350, 240], [350, 900], [844, 700]]) {
    stretched.resize(width, height);
    const repaint = rendered(width, height);
    expect(canvas).toMatchObject({ width: repaint.frame.width, height: repaint.frame.height });
  }
  const expanded = rendered(350, 900);
  stretched.present(expanded);
  stretched.resize(350, 65);
  expect(canvas).toMatchObject({ width: expanded.frame.width, height: surfacePixels(65, expanded.dpr) });
});

it('squeezes both edges evenly when a panel is shorter than its corners', () => {
  const { canvas, rows } = raster();
  const stretched = stretchCanvas(canvas)!;
  stretched.present(rendered(350, 65));
  stretched.resize(350, 12);
  expect(rows().every(row => row.painted === 1)).toBe(true);
  expect(rows().map(row => row.source)).toEqual(rows().map(row => row.source).sort((a, b) => a - b));
});

it('owns a single cached frame and closes it on replacement and release', () => {
  const { canvas, drawImage } = raster();
  const stretched = stretchCanvas(canvas)!;
  const [first, second] = [rendered(350, 65), rendered(350, 65)];
  stretched.present(first);
  stretched.resize(350, 65);
  stretched.present(second);
  expect([first.close, second.close].map(close => close.mock.calls.length)).toEqual([1, 0]);
  stretched.release();
  stretched.release();
  expect(second.close).toHaveBeenCalledTimes(1);
  drawImage.mockClear();
  stretched.resize(350, 200);
  expect(drawImage).not.toHaveBeenCalled();
});

it('leaves the CSS surface alone when the canvas has no 2D context', () => {
  expect(stretchCanvas({ getContext: () => null } as unknown as HTMLCanvasElement)).toBeUndefined();
});

class Observer {
  observe = vi.fn();
  disconnect = vi.fn();
}

async function panel() {
  vi.resetModules();
  const { connectSurface } = await import('../glass-surface-client');
  const posted: SurfaceMessage[] = [];
  const workers: { onmessage(event: { data: unknown }): void; onerror(): void; terminate: () => void }[] = [];
  vi.stubGlobal('Worker', class {
    onmessage = () => {};
    onerror = () => {};
    terminate = vi.fn();
    constructor() { workers.push(this); }
    postMessage(message: SurfaceMessage) { posted.push(message); }
  });
  vi.stubGlobal('window', { devicePixelRatio: 3, setTimeout });
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('getComputedStyle', () => ({
    borderTopLeftRadius: '18px', borderBottomLeftRadius: '18px', getPropertyValue: () => '',
  }));
  vi.stubGlobal('MutationObserver', Observer);
  vi.stubGlobal('IntersectionObserver', class extends Observer {
    constructor(notify: (entries: { isIntersecting: boolean }[]) => void) {
      super();
      this.observe.mockImplementation(() => notify([{ isIntersecting: true }]));
    }
  });
  let resize!: (width: number, height: number) => void;
  vi.stubGlobal('ResizeObserver', class extends Observer {
    constructor(notify: (entries: { contentRect: { width: number; height: number } }[]) => void) {
      super();
      resize = (width, height) => notify([{ contentRect: { width, height } }]);
    }
  });
  const owner = {
    dataset: {}, hasAttribute: () => false, closest: () => null, matches: () => false,
    classList: { contains: (name: string) => name === 'lg-card' },
  };
  const target = raster();
  const show = vi.fn();
  Object.assign(target.canvas, { parentElement: { parentElement: owner } });
  const surface = connectSurface(target.canvas, show, { stretch: true })!;
  const deliver = (frame: SurfaceFrame, id = 1) => workers[0].onmessage({ data: { type: 'frame', id, ...frame } });
  return { ...target, surface, show, posted, workers, deliver, resize };
}

beforeEach(() => {
  vi.useFakeTimers();
});

it('redraws the cached frame in the resize callback and asks for one sharp repaint once settled', async () => {
  const { canvas, posted, deliver, resize, drawImage, transferControlToOffscreen } = await panel();
  resize(350, 65);
  expect(posted).toMatchObject([{ type: 'surface', id: 1, canvas: undefined, config: { height: 65, dpr: 3 } }]);
  deliver(rendered(350, 65));
  expect(posted.at(-1)).toEqual({ type: 'presented', id: 1 });
  posted.length = 0;
  for (const height of [120, 260, 400]) {
    drawImage.mockClear();
    resize(350, height);
    expect(canvas.height).toBe(surfacePixels(height, surfaceDpr(350, height, 3)));
    expect(drawImage).toHaveBeenCalled();
    vi.advanceTimersByTime(16);
  }
  expect(posted).toHaveLength(0);
  drawImage.mockClear();
  vi.runAllTimers();
  expect(posted).toMatchObject([{ type: 'surface', id: 1, config: { height: 400 } }]);
  expect(drawImage).not.toHaveBeenCalled();
  expect(transferControlToOffscreen).not.toHaveBeenCalled();
});

it('fits a late frame to the size on screen instead of the size it was rendered for', async () => {
  const { canvas, rows, deliver, resize } = await panel();
  resize(350, 65);
  resize(350, 180.5);
  const late = rendered(350, 65);
  deliver(late);
  expect(canvas.height).toBe(surfacePixels(180.5, 3));
  for (const offset of rims(rows(), late, 180.5)) expect(Math.abs(offset)).toBeLessThan(1);
});

it('closes the cached frame and any frame still in flight when the surface goes away', async () => {
  const { surface, deliver, resize, workers, posted } = await panel();
  resize(350, 65);
  const [cached, late] = [rendered(350, 65), rendered(350, 65)];
  deliver(cached);
  surface.destroy();
  expect(cached.close).toHaveBeenCalledTimes(1);
  expect(posted.at(-1)).toEqual({ type: 'dispose', id: 1 });
  expect(workers[0].terminate).toHaveBeenCalledTimes(1);
  deliver(late);
  expect(late.close).toHaveBeenCalledTimes(1);
});

it('returns to the CSS surface and frees the cached frame when the worker fails', async () => {
  const { show, deliver, resize, workers, drawImage } = await panel();
  resize(350, 65);
  const cached = rendered(350, 65);
  deliver(cached);
  workers[0].onerror();
  expect(cached.close).toHaveBeenCalledTimes(1);
  drawImage.mockClear();
  const late = rendered(350, 65);
  deliver(late);
  workers[0].onmessage({ data: { type: 'ready', id: 1 } });
  resize(350, 200);
  vi.runAllTimers();
  expect(late.close).toHaveBeenCalledTimes(1);
  expect(show.mock.calls).toEqual([[false]]);
  expect(drawImage).not.toHaveBeenCalled();
  expect(workers).toHaveLength(1);
});
