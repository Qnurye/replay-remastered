import type { GenreDesign } from '../genre-design';
import type { SlidePalette } from '../types';

type Frame = { x: number; y: number; width: number; height: number };

const serif = '400 200px "Instrument Serif", Georgia, serif';
const black = '900 200px Inter, "Arial Black", sans-serif';

export function letteringFont({ treatment }: GenreDesign) {
  return ['classical', 'jazz', 'soul', 'folk', 'cityPop', 'ambient'].includes(treatment) ? serif : black;
}

export function paintGenre(
  ctx: CanvasRenderingContext2D, design: GenreDesign, palette: SlidePalette, frame: Frame,
) {
  const { name, treatment } = design;
  const { textPrimary: ink, bg: paper, isDark } = palette;
  ctx.save();
  ctx.translate(frame.x, frame.y);
  ctx.scale(frame.width / 1000, frame.height / 300);
  ctx.font = letteringFont(design);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.lineJoin = 'round';
  ctx.letterSpacing = '-9px';

  function line(value: string, x: number, y: number, w: number, h: number, color = ink, outline = 0) {
    const metrics = ctx.measureText(value);
    const ascent = metrics.actualBoundingBoxAscent;
    const left = metrics.actualBoundingBoxLeft;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w / (metrics.actualBoundingBoxRight + left), h / (ascent + metrics.actualBoundingBoxDescent));
    if (outline) {
      ctx.strokeStyle = color;
      ctx.lineWidth = outline;
      ctx.strokeText(value, left, ascent);
    } else {
      ctx.fillStyle = color;
      ctx.fillText(value, left, ascent);
    }
    ctx.restore();
  }

  switch (treatment) {
    case 'classical':
      ctx.transform(1, 0, -0.16, 1, 32, 0);
      ctx.letterSpacing = '-6px';
      line(name, 0, 10, 954, 280);
      break;
    case 'rock':
    case 'metal': {
      const metal = treatment === 'metal';
      const accent = isDark ? '#ff5f36' : '#fff2d2';
      ctx.transform(1, -0.045, -0.21, 1, 54, 44);
      ctx.letterSpacing = name.length > 7 ? '-5px' : '-10px';
      line(name, 18, 13, 918, 232, accent);
      line(name, 0, 0, 918, 232);
      ctx.beginPath();
      ctx.moveTo(0, 150);
      ctx.lineTo(940, 75);
      ctx.lineTo(940, metal ? 113 : 89);
      ctx.lineTo(0, 155);
      ctx.clip();
      line(name, 24, 0, 918, 232, paper);
      line(name, 0, 0, 918, 232, paper);
      line(name, 42, 0, 918, 232);
      break;
    }
    case 'hipHop': {
      const middle = name.includes(' ') ? name.indexOf(' ') : Math.ceil(name.length / 2);
      const first = name.slice(0, middle);
      const second = name.slice(middle).trim();
      ctx.letterSpacing = '-10px';
      ctx.transform(1, 0, -0.055, 1, 17, 0);
      ctx.fillStyle = ink;
      ctx.fillRect(0, 0, 451, 300);
      line(first, 14, 14, 423, 272, paper);
      line(second, 466, 0, 515, 300);
      break;
    }
    case 'jazz': {
      const color = isDark ? '#ffb744' : '#da462c';
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(741, 151, 145, 0, Math.PI * 2);
      ctx.fill();
      ctx.letterSpacing = '-6px';
      const gap = name.includes(' ') ? 26 : 0;
      const pivot = gap ? name.indexOf(' ') : Math.ceil(name.length / 2);
      line(name.slice(0, pivot).trim(), 2, 0, 488 - gap, 254);
      const tail = name.slice(pivot).trim();
      line(tail, 498, 46, 500, 254);
      ctx.clip();
      line(tail, 498, 46, 500, 254, isDark ? '#161313' : '#ffffff');
      break;
    }
    case 'electronic': {
      ctx.letterSpacing = '-7px';
      for (let i = 0; i < 4; i++) {
        ctx.globalAlpha = 0.34 + i * 0.18;
        line(name, 3, 3 + i * 27, 994, 185, ink, 1.75);
      }
      ctx.globalAlpha = 1;
      line(name, 3, 111, 994, 185);
      break;
    }
    case 'pop': {
      const lengths = Array.from(name, c => c === ' ' ? 0.46 : c === '-' ? 0.48 : c === 'I' ? 0.45 : 1);
      const unit = 930 / lengths.reduce((a, b) => a + b, 0);
      const accent = isDark ? '#f999cb' : '#fffbad';
      let x = 23;
      lengths.forEach((size, i) => {
        const dash = name[i] === '-';
        const width = size * unit;
        if (name[i] === ' ') {
          x += width;
          return;
        }
        const height = dash ? 48 : i % 2 ? 252 : 236;
        const angle = Math.min(0.105, unit / 2000);
        const inset = name.length > 6 ? 9 : 6;
        const left = -width / 2 + inset;
        const face = width - 2 * inset;
        ctx.save();
        ctx.translate(x + width / 2, (dash ? 147 : i % 2 ? 138 : 157));
        ctx.rotate(i % 2 ? angle : -angle);
        line(name[i], left + inset, -height / 2 + 9, face, height, accent, 4);
        line(name[i], left, -height / 2, face, height, ink, 4);
        line(name[i], left, -height / 2, face, height);
        ctx.restore();
        x += width;
      });
      break;
    }
    case 'soul': {
      ctx.letterSpacing = '-11px';
      ctx.transform(1, -0.03, -0.245, 1, 66, 29);
      if (name === 'R&B') {
        line('R', 0, 0, 351, 264);
        line('B', 579, 0, 351, 264);
        line('&', 302, 54, 317, 188, paper, 9);
        line('&', 302, 54, 317, 188, isDark ? '#ffbf99' : '#942346');
      } else {
        line(name, 0, 0, 928, 266);
      }
      break;
    }
    case 'cityPop':
      ctx.transform(1, -0.04, -0.28, 1, 74, 40);
      ctx.letterSpacing = '1px';
      line(name, 10, 10, 901, 242, isDark ? '#fc618f' : '#fef7e2');
      line(name, 0, 0, 901, 242);
      break;
    case 'cinema':
      ctx.letterSpacing = '14px';
      line(name, 3, 0, 994, 300);
      break;
    case 'ambient':
      ctx.letterSpacing = '10px';
      line(name, 4, 40, 992, 220);
      break;
    case 'folk':
      ctx.letterSpacing = '-3px';
      line(name, 2, 1, 996, 297);
      break;
  }
  ctx.restore();
}
