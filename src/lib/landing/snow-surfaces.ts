import { snowbank, type Snowbank } from './snowpack';

function glyphProfile(context: CanvasRenderingContext2D, letter: string) {
  const metrics = context.measureText(letter);
  const width = Math.ceil(metrics.width) + 8;
  const height = context.canvas.height;
  const baseline = Math.floor(height * 0.76);
  context.clearRect(0, 0, width, height);
  context.fillText(letter, 4, baseline);
  const pixels = context.getImageData(0, 0, width, height).data;
  const edge = Array.from({ length: width }, (_, x) => {
    for (let y = 0; y < height; y++) {
      if (pixels[(y * width + x) * 4 + 3] > 110) return y - baseline;
    }
    return NaN;
  });
  const center = (metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2;
  return { edge, center };
}

export function letterBanks(heading: HTMLElement, origin: DOMRect) {
  const style = getComputedStyle(heading);
  const em = parseFloat(style.fontSize);
  const mask = document.createElement('canvas');
  mask.height = mask.width = Math.ceil(em * 1.8);
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
  const glyphs = new Map<string, ReturnType<typeof glyphProfile>>();
  const banks: Snowbank[] = [];
  const range = new Range();
  const texts = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const text = node.textContent ?? '';
    let end = 0;
    for (const letter of text) {
      end += letter.length;
      if (!letter.trim()) continue;
      range.setStart(node, end - letter.length);
      range.setEnd(node, end);
      const box = range.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const glyph = glyphs.get(letter) ?? glyphProfile(ctx, letter);
      glyphs.set(letter, glyph);
      const baseline = box.top - origin.top + box.height / 2 + (glyph.center || em * 0.32);
      let start = 0;
      for (let i = 0; i <= glyph.edge.length; i++) {
        const y = glyph.edge[i];
        if (Number.isFinite(y) && (i === start || Math.abs(y - glyph.edge[i - 1]) <= 2)) continue;
        const length = i - start;
        if (length >= 3) {
          const left = Math.round(box.left - origin.left) + start - 4;
          const edge = glyph.edge.slice(start, i).map(offset => baseline + offset);
          const limit = Math.min(em * 0.15, 8, 2.6 + length * 0.17);
          banks.push(snowbank(left, edge, limit));
        }
        start = Number.isFinite(y) ? i : i + 1;
      }
    }
  }
  return banks;
}

export function buttonBank(
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  origin: Pick<DOMRect, 'left' | 'top'>,
) {
  const radius = Math.min(rect.height, rect.width) / 2;
  const inset = Math.ceil(radius * 0.32);
  const edge = Array.from({ length: Math.max(0, Math.floor(rect.width) - inset * 2) }, (_, i) => {
    const x = i + inset;
    const dx = Math.max(0, radius - x, radius - (rect.width - x));
    return rect.top - origin.top + radius - Math.sqrt(radius ** 2 - dx ** 2);
  });
  return snowbank(Math.round(rect.left - origin.left) + inset, edge, 6, true);
}
