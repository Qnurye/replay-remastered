import { clearCache, layoutWithLines, prepareWithSegments, type LayoutLine } from '@chenglou/pretext';
import { isZhLocale, type Locale } from '../i18n';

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
    if (/\d$/.test(end) && /^[年月日次首岁歲]/.test(start)) penalty += 2;
  }
  const minTail = Math.min(6 * em, width * 0.3);
  penalty += Math.max(0, 1 - last.width / minTail) ** 2 * 8;
  return { penalty, justify };
}

export function prepareParagraph(text: string, font: string, em: number) {
  const variants = new Map<number, ReturnType<typeof prepareWithSegments>>();
  function measure(width: number, tracking: number) {
    const spacing = tracking * em;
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

export function fitReading(root: HTMLElement, locale: Locale, selector?: string) {
  if (!isZhLocale(locale) || typeof ResizeObserver === 'undefined') return;
  const paragraphs = selector ? [...root.querySelectorAll<HTMLElement>(selector)] : [root];
  const measures = new Map<HTMLElement, {
    width: number;
    font: string;
    fit: ReturnType<typeof prepareParagraph>;
  }>();
  let frame = 0;
  const updates = new Map<HTMLElement, { spacing: number; justify: boolean }>();

  function apply() {
    frame = 0;
    for (const [node, { spacing, justify }] of updates) {
      node.style.letterSpacing = spacing ? `${spacing}px` : '';
      node.style.textAlign = justify ? 'justify' : 'start';
    }
    updates.clear();
  }

  const observer = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      const node = target as HTMLElement;
      const width = contentRect.width;
      let measure = measures.get(node);
      if (width <= 0 || measure?.width === width) continue;
      const style = getComputedStyle(node);
      const em = parseFloat(style.fontSize);
      const font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
      if (measure?.font !== font) {
        const copy = node.textContent?.trim() ?? '';
        const tail = node.querySelector('[data-reading-tail]')?.textContent;
        const text = tail ? copy.slice(0, -tail.length) + [...tail].join('\u2060') : copy;
        measure = { width, font, fit: prepareParagraph(text, font, em) };
        measures.set(node, measure);
      }
      measure.width = width;
      const plan = measure.fit(width);
      updates.set(node, { spacing: plan.spacing, justify: plan.justify && node.matches('p, li') });
    }
    if (updates.size && !frame) frame = requestAnimationFrame(apply);
  });
  function observe() {
    updates.clear();
    measures.clear();
    observer.disconnect();
    for (const node of paragraphs) observer.observe(node);
  }
  function onFonts() {
    clearCache();
    observe();
  }
  observe();
  document.fonts.addEventListener('loadingdone', onFonts);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    document.fonts.removeEventListener('loadingdone', onFonts);
    for (const node of paragraphs) {
      node.style.removeProperty('letter-spacing');
      node.style.removeProperty('text-align');
    }
  };
}
