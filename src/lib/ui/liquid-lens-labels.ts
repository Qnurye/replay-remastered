import { segmentCenter } from './rida-physics';

export function measureLensLabels(track: HTMLElement, options: readonly { label: string }[]) {
  const width = track.clientWidth;
  const height = track.clientHeight;
  const items = Array.from(track.querySelectorAll('button'), (button, index) => {
    const style = getComputedStyle(button);
    const dot = button.querySelector('.lens-dot');
    return {
      text: options[index]?.label ?? '',
      font: style.font || `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
      spacing: style.letterSpacing === 'normal' ? '0px' : style.letterSpacing,
      primary: style.getPropertyValue('--text-primary').trim() || style.color,
      secondary: style.getPropertyValue('--text-secondary').trim() || style.color,
      dot: dot && {
        width: dot.clientWidth,
        gap: parseFloat(style.columnGap),
        color: getComputedStyle(dot).backgroundColor,
      },
    };
  });
  return { width, height, items };
}

export function rasterizeLensLabels(
  { width, height, items }: ReturnType<typeof measureLensLabels>,
  highlighted: number,
  dpr: number,
) {
  if (!width || !height || !items.length) return undefined;
  const surface = new OffscreenCanvas(Math.round(width * dpr), Math.round(height * dpr));
  const ctx = surface.getContext('2d');
  if (!ctx) return undefined;
  ctx.scale(surface.width / width, surface.height / height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  items.forEach(({ text, font, spacing, primary, secondary, dot }, index) => {
    ctx.font = font;
    if ('letterSpacing' in ctx) {
      try {
        ctx.letterSpacing = spacing;
      } catch {}
    }
    const center = segmentCenter(width, items.length, index);
    const shift = dot ? (dot.width + dot.gap) / 2 : 0;
    if (dot) {
      ctx.fillStyle = dot.color;
      ctx.beginPath();
      ctx.arc(center - (ctx.measureText(text).width + dot.gap) / 2, height / 2, dot.width / 2, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.fillStyle = index === highlighted ? primary : secondary;
    ctx.fillText(text, center + shift, height / 2);
  });
  return surface.transferToImageBitmap();
}
