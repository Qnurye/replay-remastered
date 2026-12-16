import type { PosterVariant, ReplayReport, ResolvedArtwork } from '../types';

export const POSTER_WIDTH = 1080;
export const POSTER_HEIGHT = 1920;

const display = '"Ogg", "Instrument Serif", "YanSong", "Noto Serif SC", Georgia, serif';
const body = '"Inter", "YouHei", "Noto Sans SC", sans-serif';
const mono = '"IBM Plex Mono", "IBM Plex Sans", monospace';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

type PosterBlock = Box & (
  | { kind: 'text'; text: string; font: string; align: 'left' | 'right'; color: string }
  | { kind: 'cover'; artwork: ResolvedArtwork }
  | { kind: 'spectrum'; colors: string[] }
  | { kind: 'rule' }
);

function posterText(value: string) {
  return value.replace(/[0-9#*]\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F]/gu, '').trim();
}

export function computePosterLayout(report: ReplayReport, variant: PosterVariant) {
  const blocks: PosterBlock[] = [];
  const { textPrimary, textSecondary } = report.sharePalette;
  const { topSong, identity, artistsAndAlbums, tierB } = report;
  const tracks = [topSong, ...report.topSongs.slice(1, 5)];
  const colors = report.colorRibbon.map((stop) => stop.hex);
  const averageYear = report.releaseEra.averageYear ? String(Math.round(report.releaseEra.averageYear)) : '暂无';
  const minutes = tierB?.totalMinutes.toLocaleString('zh-CN');
  const left = 72;
  const width = variant === 'a-front' ? 936 : 858;
  const right = left + width;

  function text(value: string, x: number, y: number, width: number, size: number,
    family = body, align: 'left' | 'right' = 'left', color = textPrimary) {
    blocks.push({
      kind: 'text', text: posterText(value), x, y, width, height: Math.ceil(size * 1.25),
      font: `${size}px ${family}`, align, color,
    });
  }

  function rule(y: number, x = left, length = width) {
    blocks.push({ kind: 'rule', x, y, width: length, height: 2 });
  }

  function cover(artwork: ResolvedArtwork, x: number, y: number, size: number) {
    blocks.push({ kind: 'cover', artwork, x, y, width: size, height: size });
  }

  text('REPLAY, REWRITTEN', left, 68, 560, 36, mono);
  text(variant === 'a-front' ? 'A 在前' : 'B 在前', right - 232, 74, 232, 28, body, 'right');
  rule(142);

  if (variant === 'a-front') {
    text(String(report.year), left, 152, 360, 142, display);
    text(identity.label, 450, 222, 558, 50, display, 'right');
    blocks.push({ kind: 'spectrum', colors, x: left, y: 348, width: 186, height: 714 });
    cover(topSong.artwork, 294, 348, 714);
    text('01   SONG OF THE YEAR', left, 1096, 630, 27, mono, 'left', textSecondary);
    text(`${colors.length} 首歌的颜色`, 720, 1096, 288, 27, body, 'right', textSecondary);
    text(topSong.name, left, 1140, width, 78, display);
    text(topSong.artistName, left, 1244, 444, 34);
    text(topSong.albumName, 540, 1244, 468, 34, body, 'right', textSecondary);
    rule(1320);

    const others = tracks.slice(1);
    const paired = others.length <= 2;
    const step = paired ? 484 : (width - 210) / (others.length - 1);
    others.forEach((track, index) => {
      const x = left + index * step;
      cover(track.artwork, x, 1348, 210);
      text(String(track.rank).padStart(2, '0'), x, 1570, 210, 26, mono);
      if (paired) {
        text(track.name, x + 230, 1400, 222, 36, display);
        text(track.artistName, x + 230, 1460, 222, 26, body, 'left', textSecondary);
      }
      if (index > 0) {
        blocks.push({ kind: 'rule', x: x - (paired ? 16 : (step - 210) / 2), y: 1348, width: 1, height: 210 });
      }
    });

    rule(1626);
    function metric(label: string, value: string, x: number, space: number) {
      text(label, x, 1664, space, 25, body, 'left', textSecondary);
      text(value, x, 1712, space, 42);
    }

    metric('平均发行年份', averageYear, left, 186);
    metric('收听倾向', artistsAndAlbums.isAlbumListener ? '专辑型' : '单曲型', 290, 148);
    metric('Top 歌手', artistsAndAlbums.artists[0]?.name ?? topSong.artistName, 470, minutes ? 302 : 538);
    if (minutes) metric('收听分钟', minutes, 804, 204);
  } else {
    blocks.push({ kind: 'spectrum', colors, x: 970, y: 68, width: 38, height: 1784 });
    cover(topSong.artwork, left, 188, 582);
    text(String(report.year), 686, 188, 244, 94, display, 'right');
    rule(360, 686, 244);
    text('平均发行年份', 686, 402, 244, 26, body, 'right', textSecondary);
    text(averageYear, 686, 450, 244, 62, mono, 'right');
    text(minutes ? '收听分钟' : '收录歌曲', 686, 626, 244, 26, body, 'right', textSecondary);
    text(minutes ?? String(colors.length), 686, 674, 244, 52, mono, 'right');
    text(identity.label, left, 816, width, 68, display);
    text(identity.subtitle, left, 918, width, 30, body, 'left', textSecondary);
    text('TRACK INDEX', left, 1020, 500, 27, mono);
    text('发行年份', 714, 1020, 216, 26, body, 'right');
    const rowHeight = Math.floor(710 / tracks.length);
    tracks.forEach((track, index) => {
      const y = 1080 + index * rowHeight;
      const center = y + rowHeight / 2;
      rule(y);
      text(String(track.rank).padStart(2, '0'), left, center - 28, 84, 44, mono);
      text(track.name, 172, center - 52, 606, 44, body);
      text(track.artistName, 172, center + 12, 606, 30, body, 'left', textSecondary);
      text(track.releaseYear ? String(track.releaseYear) : '暂无', 790, center - 21, 140, 33, mono, 'right');
    });
  }

  rule(1790);
  text('Replay, Rewritten · 数据仅在本地生成 · 与 Apple 无关', left, 1818, width, 26, body, 'left', textSecondary);
  return { width: POSTER_WIDTH, height: POSTER_HEIGHT, blocks };
}

function fitText(ctx: CanvasRenderingContext2D, value: string, width: number) {
  if (/^[\d,]+$/.test(value) || ctx.measureText(value).width <= width) return value;
  const characters = Array.from(value);
  let low = 0;
  let high = characters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    const prefix = characters.slice(0, middle).join('');
    if (ctx.measureText(prefix + '…').width <= width) low = middle;
    else high = middle - 1;
  }
  return characters.slice(0, low).join('') + '…';
}

function loadCover(url: string): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

async function loadFonts(blocks: PosterBlock[]) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const fonts = document.fonts;
  if (fonts.load) {
    await Promise.allSettled(blocks.flatMap((block) =>
      block.kind === 'text' ? [fonts.load(block.font, block.text)] : [],
    ));
  }
  await fonts.ready;
}

export async function renderSharePoster(
  canvas: HTMLCanvasElement,
  report: ReplayReport,
  variant: PosterVariant = 'a-front',
): Promise<void> {
  const layout = computePosterLayout(report, variant);
  const covers = layout.blocks.filter((block) => block.kind === 'cover');
  const [images] = await Promise.all([
    Promise.all(covers.map((block) => loadCover(block.artwork.url))),
    loadFonts(layout.blocks),
  ]);
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const palette = report.sharePalette;
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.strokeRect(30, 30, canvas.width - 60, canvas.height - 60);
  ctx.textBaseline = 'middle';

  for (const block of layout.blocks) {
    const { x, y, width, height } = block;
    switch (block.kind) {
      case 'text':
        ctx.font = block.font;
        ctx.fillStyle = block.color;
        ctx.textAlign = block.align;
        ctx.fillText(fitText(ctx, block.text, width), block.align === 'right' ? x + width : x, y + height / 2, width);
        break;
      case 'rule':
        ctx.fillStyle = palette.border;
        ctx.fillRect(x, y, width, height);
        break;
      case 'cover': {
        const image = images.shift();
        if (image) {
          ctx.drawImage(image, x, y, width, height);
        } else {
          ctx.fillStyle = block.artwork.bgColor;
          ctx.fillRect(x, y, width, height);
          ctx.strokeStyle = block.artwork.textColor1;
          ctx.strokeRect(x + 10, y + 10, width - 20, height - 20);
        }
        break;
      }
      case 'spectrum': {
        const step = height / Math.max(1, block.colors.length);
        block.colors.forEach((color, index) => {
          const start = Math.round(index * step);
          ctx.fillStyle = color;
          ctx.fillRect(x, y + start, width, Math.round((index + 1) * step) - start);
        });
        break;
      }
    }
  }
}
