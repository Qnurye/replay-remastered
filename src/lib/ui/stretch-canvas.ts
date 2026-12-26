import { resizeCanvas, surfaceDpr, surfacePixels, type SurfaceFrame } from './glass-surface';

export function stretchCanvas(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let latest: SurfaceFrame | undefined;
  let width = 0;
  let height = 0;

  const draw = () => {
    if (!latest || width < 2 || height < 2) return;
    const { frame, cap, dpr } = latest;
    const scale = surfaceDpr(width, height, dpr);
    const w = surfacePixels(width, scale);
    const h = surfacePixels(height, scale);
    resizeCanvas(canvas, w, h);
    ctx.clearRect(0, 0, w, h);
    if (w === frame.width && h === frame.height) {
      ctx.drawImage(frame, 0, 0);
      return;
    }
    const edge = Math.min(Math.round(cap * scale / dpr), Math.floor((h - 1) / 2));
    ctx.drawImage(frame, 0, 0, frame.width, cap, 0, 0, w, edge);
    ctx.drawImage(frame, 0, cap, frame.width, frame.height - 2 * cap, 0, edge, w, h - 2 * edge);
    ctx.drawImage(frame, 0, frame.height - cap, frame.width, cap, 0, h - edge, w, edge);
  };

  function release() {
    latest?.frame.close();
    latest = undefined;
  }

  return {
    present(next: SurfaceFrame) {
      release();
      latest = next;
      draw();
    },
    resize(nextWidth: number, nextHeight: number) {
      width = nextWidth;
      height = nextHeight;
      draw();
    },
    release,
  };
}
