import { artworkThumb } from '../../api/apple-artwork';
import { normalizeHex } from '../../color';
import { printSleeve } from '../../pressing';
import type { RankedSong, ReplayReport } from '../../types';
import { paintDisc } from '../disc';
import { posterEdition } from '../edition';
import { createImageLoader } from '../images';

const pixels = 400;
const padding = 48;
const edge = pixels + padding * 2;

export function canvasContext(canvas: HTMLCanvasElement, alpha = false) {
  const context = canvas.getContext('2d', { alpha });
  if (!context) throw new Error('Canvas unavailable');
  return context;
}

function paintCover(ctx: CanvasRenderingContext2D, song: RankedSong, image: HTMLImageElement | null, report: ReplayReport) {
  const label = normalizeHex(song.artwork.bgColor);
  ctx.beginPath();
  ctx.roundRect(padding, padding, pixels, pixels, 15);
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = label;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  if (image) {
    const span = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, (image.naturalWidth - span) / 2, (image.naturalHeight - span) / 2, span, span,
      padding, padding, pixels, pixels);
  } else {
    const colors = report.colorRibbon.map(stop => stop.hex);
    printSleeve(ctx, { label, rank: song.rank, colors, year: report.year, side: 'A' },
      padding, padding, pixels, { imprint: false });
  }
  ctx.beginPath();
  ctx.roundRect(padding, padding, pixels, pixels, 15);
  ctx.strokeStyle = 'rgba(255,255,255,.23)';
  ctx.lineWidth = 3;
  ctx.stroke();
}

export async function prepareArt(songs: RankedSong[], report: ReplayReport, signal: AbortSignal) {
  const load = createImageLoader(signal);
  const canvases: HTMLCanvasElement[] = [];
  function surface() {
    signal.throwIfAborted();
    const canvas = document.createElement('canvas');
    canvases.push(canvas);
    canvas.width = canvas.height = edge;
    return canvasContext(canvas, true);
  }
  function dispose() {
    for (const canvas of canvases) canvas.width = canvas.height = 0;
    canvases.length = 0;
  }
  try {
    const disc = surface();
    paintDisc(disc, {
      x: edge / 2, y: edge / 2, radius: pixels / 2,
      material: posterEdition(report) === 'modern' ? 'optical' : 'vinyl',
    });
    const covers: HTMLCanvasElement[] = [];
    const images = songs.map(({ artwork }) => artwork.isPlaceholder
      ? null
      : load(artworkThumb(artwork.url, pixels), true, report.source, !!report.tierB?.chart?.covers));
    let slice = performance.now();
    for (const [index, song] of songs.entries()) {
      const image = await images[index];
      if (performance.now() - slice >= 10) {
        await new Promise(resolve => setTimeout(resolve, 0));
        slice = performance.now();
      }
      const ctx = surface();
      paintCover(ctx, song, image, report);
      covers.push(ctx.canvas);
    }
    return { disc: disc.canvas, covers, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

export type AlbumArt = Awaited<ReturnType<typeof prepareArt>>;

export function drawSquare(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, x: number, y: number, size: number, degrees: number) {
  const span = size * edge / pixels;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(degrees * Math.PI / 180);
  ctx.drawImage(image, -span / 2, -span / 2, span, span);
  ctx.restore();
}

export function angledCover(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, x: number, y: number,
  width: number, height: number, taper: number, shade: number) {
  const scale = ctx.canvas.width / 400;
  const span = width * edge / pixels;
  const from = Math.round((x - span / 2) * scale);
  const to = Math.round((x + span / 2) * scale);
  const strips = Math.ceil(Math.abs(taper) * height * scale);
  ctx.save();
  ctx.scale(1 / scale, 1 / scale);
  for (let i = 0; i < strips; i++) {
    const left = Math.round(from + i * (to - from) / strips);
    const right = Math.round(from + (i + 1) * (to - from) / strips);
    const h = height * edge / pixels * (1 + taper * ((2 * i + 1) / strips - 1)) * scale;
    ctx.drawImage(image, i * edge / strips, 0, edge / strips, edge, left, y * scale - h / 2, right - left, h);
  }
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(-width / 2, -height / 2 * (1 - taper));
  ctx.lineTo(width / 2, -height / 2 * (1 + taper));
  ctx.lineTo(width / 2, height / 2 * (1 + taper));
  ctx.lineTo(-width / 2, height / 2 * (1 - taper));
  ctx.closePath();
  ctx.globalAlpha = shade;
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.restore();
}
