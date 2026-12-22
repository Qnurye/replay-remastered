import { onFontsReady } from '../styles/font-loading';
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

function copyOf(node: HTMLElement) {
  const copy = node.textContent?.trim() ?? '';
  const tail = node.querySelector('[data-reading-tail]')?.textContent;
  return tail && copy.endsWith(tail) ? copy.slice(0, -tail.length) + [...tail].join('\u2060') : copy;
}

export function fitReading(root: HTMLElement, locale: Locale, selector = '', style: Style = 'prose', maxHeight?: number) {
  if ((!isZhLocale(locale) && !maxHeight) || typeof ResizeObserver === 'undefined') return;
  let disposed = false;
  let disconnect: (() => void) | undefined;
  void import('./reading-measure').then(metrics => {
    if (!disposed) disconnect = observeText(root, selector, style, metrics, maxHeight);
  }, () => undefined);
  return () => {
    disposed = true;
    disconnect?.();
  };
}

function observeText(root: HTMLElement, selector: string, style: Style, metrics: typeof import('./reading-measure'), maxHeight?: number) {
  const measures = new Map<HTMLElement, Measure>();
  const updates = new Map<HTMLElement, Plan>();
  const paragraphs = new Set<HTMLElement>();
  let frame = 0;

  function reset(node: HTMLElement) {
    node.style.removeProperty('--reading-spacing');
    node.style.removeProperty('--reading-size');
    delete node.dataset.reading;
    updates.delete(node);
    measures.delete(node);
  }

  function apply() {
    frame = 0;
    for (const [node, { spacing, justify, size }] of updates) {
      if (size) node.style.setProperty('--reading-size', size + 'px');
      node.style.setProperty('--reading-spacing', spacing + 'px');
      node.dataset.reading = style === 'prose' && justify ? 'justify' : style;
    }
    updates.clear();
  }

  const observer = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      const node = target as HTMLElement;
      const width = contentRect.width;
      if (width <= 0 || !paragraphs.has(node)) continue;
      const css = getComputedStyle(maxHeight && node.parentElement ? node.parentElement : node);
      const em = parseFloat(css.fontSize);
      const font = [css.fontStyle, css.fontWeight, css.fontSize, css.fontFamily].join(' ');
      let measure = measures.get(node);
      const overHeight = maxHeight !== undefined && contentRect.height > maxHeight + 0.5;
      if (measure?.font === font && measure.width === width && !overHeight) continue;
      if (measure?.font !== font) {
        const copy = copyOf(node);
        if (!copy) continue;
        const baseSpacing = parseFloat(css.letterSpacing) || 0;
        const fit = maxHeight
          ? metrics.prepareTitle(copy, font, em, baseSpacing, parseFloat(css.lineHeight) || em, maxHeight)
          : metrics.prepareParagraph(copy, font, em, baseSpacing);
        measure = { width, font, fit, text: copy, plans: new Map() };
        measures.set(node, measure);
      }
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
    for (const node of paragraphs) {
      const measure = measures.get(node);
      if (next.has(node) && (!measure || measure.text === copyOf(node))) continue;
      observer.unobserve(node);
      reset(node);
      paragraphs.delete(node);
    }
    for (const node of next) {
      if (paragraphs.has(node)) continue;
      paragraphs.add(node);
      observer.observe(node);
    }
  }

  function onFonts() {
    metrics.clearCache();
    observer.disconnect();
    for (const node of paragraphs) reset(node);
    paragraphs.clear();
    observe();
  }

  const mutations = new MutationObserver(observe);
  mutations.observe(root, { subtree: true, childList: true, characterData: true });
  observe();
  const stopFonts = onFontsReady(onFonts);
  return () => {
    cancelAnimationFrame(frame);
    mutations.disconnect();
    observer.disconnect();
    stopFonts();
    for (const node of paragraphs) reset(node);
  };
}
