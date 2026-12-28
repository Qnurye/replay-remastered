import {
  materializeRichInlineLineRange, measureRichInlineStats, prepareRichInline, walkRichInlineLineRanges, type RichInlineItem,
} from '@chenglou/pretext/rich-inline';
import type { DurationComparison } from '../i18n/duration-comparison';
import { lineQuality } from './reading-measure';

export { clearCache } from './reading-measure';

export interface ComparisonFont {
  prefix: string;
  family: string;
  size: number;
  spacing: number;
  wordBreak: 'normal' | 'keep-all';
}

export interface ComparisonLine {
  text: string;
  width: number;
}

export interface ComparisonPlan {
  size: number;
  spacing: number;
  whole: readonly [longest: boolean, shortest: boolean];
  lines: readonly ComparisonLine[];
}

const SIZES = [0, -0.5, -1];
const TRACKING = [0, -0.01, 0.012, -0.02, 0.024];
const HOLDS = [[true, true], [false, true], [true, false], [false, false]] as const;

export function prepareComparison(parts: DurationComparison, font: ComparisonFont) {
  const [longest, verb, length, lead, shortest, plays, ending] = parts;

  function setting(size: number, tracking: number) {
    const spacing = font.spacing + tracking * size;
    const style = { font: `${font.prefix} ${size}px ${font.family}`, letterSpacing: spacing };
    const widths = new Map<string, number>();
    const prepare = (items: RichInlineItem[]) => prepareRichInline(items.filter(({ text }) => text), { wordBreak: font.wordBreak });
    const flow = (text: string): RichInlineItem => ({ text, ...style });
    const hold = (text: string): RichInlineItem => ({ text, ...style, break: 'never' });
    function fits(text: string, width: number) {
      let own = widths.get(text);
      if (own === undefined) {
        own = measureRichInlineStats(prepare([hold(text)]), Infinity).maxLineWidth;
        widths.set(text, own);
      }
      return own <= width;
    }
    const unit = (text: string, width: number) => fits(text, width) ? hold(text) : flow(text);

    return (width: number, [holdLongest, holdShortest]: ComparisonPlan['whole']) => {
      if (holdLongest && !fits(longest, width) || holdShortest && !fits(shortest + plays, width)) return;
      const prepared = prepare([
        holdLongest ? hold(longest) : flow(longest),
        flow(verb),
        unit(length, width),
        flow(lead),
        ...holdShortest ? [hold(shortest + plays)] : [flow(shortest), unit(plays, width)],
        flow(ending),
      ]);
      const lines: ComparisonLine[] = [];
      walkRichInlineLineRanges(prepared, width, range => {
        const { fragments, width } = materializeRichInlineLineRange(prepared, range);
        lines.push({ text: fragments.map(({ text, gapBefore }) => (gapBefore ? ' ' : '') + text).join('').trim(), width });
      });
      return { spacing, lines };
    };
  }

  const settings = SIZES.flatMap(step => TRACKING.map(tracking => ({
    size: font.size + step,
    distortion: 8 * Math.abs(tracking) - step,
    lay: setting(font.size + step, tracking),
  })));

  return (available: number): ComparisonPlan => {
    const width = available - 0.5;
    let best: ComparisonPlan | undefined;
    let least = Infinity;
    for (const { size, distortion, lay } of settings) {
      for (const whole of HOLDS) {
        const laid = lay(width, whole);
        if (!laid) continue;
        const { penalty } = lineQuality(laid.lines, width, size);
        const cost = laid.lines.length * 12 + penalty + distortion + whole.filter(held => !held).length;
        if (cost < least) {
          least = cost;
          best = { size, whole, ...laid };
        }
        if (laid.lines.length === 1) return best!;
      }
    }
    return best!;
  };
}
