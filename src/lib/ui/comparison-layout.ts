import type { Locale } from '../i18n';
import type { DurationComparison } from '../i18n/duration-comparison';
import { onFontsReady } from '../styles/font-loading';
import { clearCache, prepareComparison, type ComparisonPlan } from './comparison-measure';

const CAUTIOUS = 0.97;

export function fitComparison(node: HTMLElement, parts: DurationComparison, locale: Locale) {
  if (typeof ResizeObserver === 'undefined') return;
  const titles = node.querySelectorAll<HTMLElement>('[data-title]');
  let fit: ReturnType<typeof prepareComparison> | undefined;
  let width = 0;
  let frame = 0;

  function reset() {
    node.style.fontSize = '';
    node.style.letterSpacing = '';
    for (const title of titles) delete title.dataset.whole;
  }

  function prepare() {
    reset();
    const css = getComputedStyle(node);
    return prepareComparison(parts, {
      prefix: `${css.fontStyle} ${css.fontWeight}`,
      family: css.fontFamily,
      size: parseFloat(css.fontSize),
      spacing: parseFloat(css.letterSpacing) || 0,
      wordBreak: locale === 'ko' ? 'keep-all' : 'normal',
    });
  }

  function paint({ size, spacing, whole }: ComparisonPlan) {
    node.style.fontSize = size + 'px';
    node.style.letterSpacing = spacing + 'px';
    titles.forEach((title, index) => title.toggleAttribute('data-whole', whole[index]));
  }

  function apply() {
    frame = 0;
    if (!(width > 0)) return;
    fit ??= prepare();
    const plan = fit(width);
    paint(plan);
    const lineHeight = parseFloat(getComputedStyle(node).lineHeight);
    if (node.offsetHeight > (plan.lines.length + 0.5) * lineHeight) paint(fit(width * CAUTIOUS));
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(apply);
  }

  const observer = new ResizeObserver(entries => {
    const next = entries[entries.length - 1].contentRect.width;
    if (Math.abs(next - width) < 0.1) return;
    width = next;
    schedule();
  });
  const stopFonts = onFontsReady(() => {
    clearCache();
    fit = undefined;
    schedule();
  });
  width = parseFloat(getComputedStyle(node).width);
  apply();
  observer.observe(node);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    stopFonts();
    reset();
  };
}
