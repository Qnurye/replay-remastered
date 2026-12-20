import { layout, layoutWithLines, prepareWithSegments, type LayoutLine } from '@chenglou/pretext';

type Line = Pick<LayoutLine, 'text' | 'width'>;

const TRACKING_STEPS = [-0.01, 0.012, -0.02, 0.024];
const MAX_JUSTIFIED_GAP = 0.075;

export function lineQuality(lines: readonly Line[], width: number, em: number) {
  const last = lines.at(-1);
  if (!last || lines.length < 2) return { penalty: 0, justify: false };
  let penalty = 0;
  let justify = true;
  for (let i = 0; i < lines.length - 1; i++) {
    const gap = Math.max(0, width - lines[i].width) / width;
    const end = lines[i].text.trimEnd();
    const start = lines[i + 1].text.trimStart();
    if (gap > MAX_JUSTIFIED_GAP) justify = false;
    penalty += gap * gap * 16;
    if (/[「『《【（]$/.test(end) || /^[」』》】），。、；：！？]/.test(start)) penalty += 6;
    if (/\d$/.test(end) && /^(?:[年月日天次首岁歲张張位]|分[钟鐘])/.test(start)) penalty += 2;
  }
  const minTail = Math.min(6 * em, width * 0.3);
  penalty += Math.max(0, 1 - last.width / minTail) ** 2 * 8;
  return { penalty, justify };
}

export function prepareParagraph(text: string, font: string, em: number, baseSpacing = 0) {
  const variants = new Map<number, ReturnType<typeof prepareWithSegments>>();
  function measure(width: number, tracking: number) {
    const spacing = baseSpacing + tracking * em;
    let prepared = variants.get(tracking);
    if (!prepared) {
      prepared = prepareWithSegments(text, font, { letterSpacing: spacing });
      variants.set(tracking, prepared);
    }
    const { lines, lineCount } = layoutWithLines(prepared, width, em);
    const { penalty, justify } = lineQuality(lines, width, em);
    const cost = lineCount * 12 + penalty + 8 * Math.abs(tracking);
    return { cost, penalty, spacing, justify, lineCount };
  }
  return (width: number) => {
    let best = measure(width, 0);
    if (best.penalty < 0.08) return best;
    for (const tracking of TRACKING_STEPS) {
      const attempt = measure(width, tracking);
      if (attempt.cost < best.cost) best = attempt;
    }
    return best;
  };
}

export { clearCache } from '@chenglou/pretext';

export function prepareTitle(text: string, font: string, em: number, spacing: number, lineHeight: number, height: number) {
  const prepared = prepareWithSegments(text, font, { letterSpacing: spacing });
  return (width: number) => {
    const fits = (size: number) => {
      const scale = size / em;
      const rows = layout(prepared, width / scale, 1).lineCount;
      return rows * lineHeight * scale <= height;
    };
    let low = Math.min(16, em);
    let high = em;
    if (fits(em)) low = em;
    while (high - low > 0.5) {
      const mid = (low + high) / 2;
      if (fits(mid)) low = mid;
      else high = mid;
    }
    return { size: low, spacing: spacing * low / em, justify: false };
  };
}

export function balancedLines(text: string, font: string, width: number, limit: number, letterSpacing = 0) {
  if (!text || width <= 0 || limit < 2) return null;
  const prepared = prepareWithSegments(text, font, { letterSpacing });
  const count = (size: number) => layout(prepared, size, 1).lineCount;
  const lines = count(width);
  if (lines < 2 || lines > limit) return null;
  let low = width / lines;
  let high = width;
  while (high - low > 1) {
    const mid = (low + high) / 2;
    if (count(mid) > lines) low = mid;
    else high = mid;
  }
  const result = layoutWithLines(prepared, high, 1).lines.map(line => line.text.trim());
  return result.length === lines && result.every(Boolean) ? result : null;
}
