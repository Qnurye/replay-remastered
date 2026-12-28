import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DurationComparison } from '../../i18n/duration-comparison';
import { clearCache, prepareComparison } from '../comparison-measure';

const comparison = (longest: string, shortest: string, plays: string): DurationComparison =>
  [longest, '', '7\u00a0分\u00a031\u00a0秒，', '可以循环', shortest, plays, ''];
const short = comparison('《夜曲》', '', '《晴天》3\u00a0次。');
const long = comparison('《漫长的夜里等一班车》', '《一首名字特别特别长的歌叫做在漫长的夜里等一班不会来的末班', '电车》3\u00a0次。');
const prepare = (parts: DurationComparison) =>
  prepareComparison(parts, { prefix: 'normal 400', family: 'Test', size: 15, spacing: 0, wordBreak: 'normal' });
const plain = (lines: readonly { text: string }[]) => lines.map(({ text }) => text.replaceAll('\u00a0', ' '));

describe('comparison measure', () => {
  beforeEach(() => {
    vi.stubGlobal('OffscreenCanvas', class {
      getContext() {
        return {
          font: '',
          measureText(text: string) {
            const size = parseFloat(this.font.match(/([\d.]+)px/)![1]);
            return { width: [...text].reduce((width, letter) => width + (/[\u2e80-\uffef]/.test(letter) ? size : size / 2), 0) };
          },
        };
      }
    });
  });

  afterEach(() => {
    clearCache();
    vi.unstubAllGlobals();
  });

  it('stays on one line at its own size when there is room', () => {
    const { lines, size, spacing } = prepare(short)(480);
    expect(plain(lines)).toEqual(['《夜曲》7 分 31 秒，可以循环《晴天》3 次。']);
    expect({ size, spacing }).toEqual({ size: 15, spacing: 0 });
  });

  it('tightens a sentence that almost fits instead of stranding its end', () => {
    const { lines, size } = prepare(short)(prepare(short)(480).lines[0].width - 8);
    expect(lines).toHaveLength(1);
    expect(size).toBeGreaterThanOrEqual(14);
  });

  it('fills the first line and keeps a short title whole with its plays', () => {
    expect(plain(prepare(short)(240).lines)).toEqual(['《夜曲》7 分 31 秒，可以循环', '《晴天》3 次。']);
  });

  it.each([240, 288, 324, 350, 382])('fills %i pixels line by line with a long title', width => {
    const { lines } = prepare(long)(width);
    expect(lines.map(({ text }) => text).join('')).toBe(long.join(''));
    for (const line of lines) {
      expect(line.width).toBeLessThanOrEqual(width);
      expect(line.text).not.toMatch(/^[》，。]|《$/);
    }
    for (const line of lines.slice(0, -1)) expect(line.width / width).toBeGreaterThan(0.75);
    expect(lines.at(-1)!.text).toContain('电车》3\u00a0次。');
  });

  it('breaks a single word only when it is wider than the page', () => {
    const word = 'Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch';
    const { lines } = prepare(comparison('《夜曲》', '', `《${word}》3\u00a0次。`))(288);
    expect(lines.length).toBeGreaterThan(2);
    for (const line of lines) expect(line.width).toBeLessThanOrEqual(288);
  });
});
