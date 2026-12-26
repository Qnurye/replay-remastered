import { onFontsReady } from '../styles/font-loading';
import { loadReadingMeasure } from '../preload';
import { isZhLocale, type Locale } from '../i18n';

type Style = 'prose' | 'title' | 'caption';

interface Plan {
  spacing: number;
  justify: boolean;
  size?: number;
}

interface Measure {
  text: string;
  plans: Map<number, Plan>;
  font: string;
  width: number;
  fit: (width: number) => Plan;
}

interface Paragraph {
  originalSpacing: string;
  baseSpacing?: number;
  measure?: Measure;
}

function copyOf(node: HTMLElement) {
  const copy = node.textContent?.trim() ?? '';
  const tail = node.querySelector('[data-reading-tail]')?.textContent;
  return tail && copy.endsWith(tail) ? copy.slice(0, -tail.length) + [...tail].join('\u2060') : copy;
}

export function fitReading(root: HTMLElement, locale: Locale, selector = '', style: Style = 'prose', maxHeight?: number) {
  const chinese = isZhLocale(locale);
  if ((!chinese && !maxHeight) || typeof ResizeObserver === 'undefined') return;
  let disposed = false;
  let metrics: typeof import('./reading-measure') | undefined;
  const updates = new Map<HTMLElement, Plan>();
  const paragraphs = new Map<HTMLElement, Paragraph>();
  let frame = 0;

  function reset(node: HTMLElement, paragraph: Paragraph) {
    if (chinese) node.style.letterSpacing = paragraph.originalSpacing;
    node.style.removeProperty('--reading-size');
    delete node.dataset.reading;
    updates.delete(node);
  }

  function apply() {
    frame = 0;
    for (const [node, { spacing, justify, size }] of updates) {
      const paragraph = paragraphs.get(node);
      if (!paragraph) continue;
      if (size) node.style.setProperty('--reading-size', size + 'px');
      if (chinese) {
        const next = spacing === paragraph.baseSpacing ? paragraph.originalSpacing : spacing + 'px';
        if (node.style.letterSpacing !== next) node.style.letterSpacing = next;
      }
      const reading = style === 'prose' && justify ? 'justify' : style;
      if (node.dataset.reading !== reading) node.dataset.reading = reading;
    }
    updates.clear();
  }

  const observer = new ResizeObserver(entries => {
    if (!metrics) return;
    for (const { target, contentRect } of entries) {
      const node = target as HTMLElement;
      const width = contentRect.width;
      const paragraph = paragraphs.get(node);
      if (width <= 0 || !paragraph) continue;
      const css = getComputedStyle(maxHeight && node.parentElement ? node.parentElement : node);
      const em = parseFloat(css.fontSize);
      const font = [css.fontStyle, css.fontWeight, css.fontSize, css.fontFamily].join(' ');
      let measure = paragraph.measure;
      const overHeight = maxHeight !== undefined && contentRect.height > maxHeight + 0.5;
      if (measure?.font !== font) {
        const copy = copyOf(node);
        if (!copy) continue;
        if (maxHeight || paragraph.baseSpacing === undefined || node.style.letterSpacing === paragraph.originalSpacing) {
          paragraph.baseSpacing = parseFloat(css.letterSpacing) || 0;
        }
        const baseSpacing = paragraph.baseSpacing;
        const fit = maxHeight
          ? metrics.prepareTitle(copy, font, em, baseSpacing, parseFloat(css.lineHeight) || em, maxHeight)
          : metrics.prepareParagraph(copy, font, em, baseSpacing);
        measure = { width, font, fit, text: copy, plans: new Map() };
        paragraph.measure = measure;
      } else if (measure.width === width && !overHeight) continue;
      measure.width = width;
      let plan = measure.plans.get(width);
      if (!plan) {
        plan = measure.fit(width);
        if (measure.plans.size >= 8) measure.plans.clear();
        measure.plans.set(width, plan);
      }
      if (overHeight && plan.size) {
        const rendered = parseFloat(getComputedStyle(node).fontSize);
        const scale = Math.sqrt(maxHeight / contentRect.height);
        const size = Math.max(14, Math.floor(rendered * scale * 2) / 2);
        if (size < plan.size) {
          plan.spacing *= size / plan.size;
          plan.size = size;
        }
      }
      updates.set(node, plan);
    }
    if (updates.size && !frame) frame = requestAnimationFrame(apply);
  });

  function observe() {
    const next = new Set(selector ? root.querySelectorAll<HTMLElement>(selector) : [root]);
    for (const [node, paragraph] of paragraphs) {
      const { measure } = paragraph;
      if (next.has(node) && (!measure || measure.text === copyOf(node))) continue;
      observer.unobserve(node);
      reset(node, paragraph);
      paragraphs.delete(node);
    }
    for (const node of next) {
      if (paragraphs.has(node)) continue;
      paragraphs.set(node, { originalSpacing: node.style.letterSpacing });
      node.dataset.reading = style;
      if (metrics) observer.observe(node);
    }
  }

  function onFonts() {
    if (!metrics) return;
    metrics.clearCache();
    updates.clear();
    observer.disconnect();
    for (const [node, paragraph] of paragraphs) {
      paragraph.measure = undefined;
      observer.observe(node);
    }
  }

  const mutations = new MutationObserver(observe);
  mutations.observe(root, { subtree: true, childList: true, characterData: true });
  observe();
  void loadReadingMeasure().then(module => {
    if (disposed) return;
    metrics = module;
    for (const node of paragraphs.keys()) observer.observe(node);
  }, () => undefined);
  const stopFonts = onFontsReady(onFonts);
  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    mutations.disconnect();
    observer.disconnect();
    stopFonts();
    for (const [node, paragraph] of paragraphs) reset(node, paragraph);
  };
}
