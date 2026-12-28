import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearCache } from '@chenglou/pretext';
import { paragraphTail, readingUnits } from '../../i18n/typography';
import { balancedLines, lineQuality, prepareParagraph, prepareTitle } from '../reading-measure';

function useFixedWidthFont() {
  const measureText = vi.fn((text: string) => ({ width: [...text].length * 16 }));
  vi.stubGlobal('OffscreenCanvas', class {
    getContext() {
      return { font: '', measureText };
    }
  });
  return measureText;
}

describe('Chinese reading measure', () => {
  afterEach(() => {
    clearCache();
    vi.unstubAllGlobals();
  });

  it('keeps units and proper names together without changing surrounding spaces', () => {
    const copy = 'A 面 1935 年与 B 面 2018 年相隔 83 年。Apple Music Replay';
    expect(readingUnits(copy)).toBe('A\u00a0面 1935\u00a0年与 B\u00a0面 2018\u00a0年相隔 83\u00a0年。Apple\u00a0Music Replay');
    expect(readingUnits('Apple Accountをご確認ください。')).toBe('Apple\u00a0Accountをご確認ください。');
    expect(readingUnits('播放 3 次，18 歲。')).toBe('播放 3\u00a0次，18\u00a0歲。');
    expect(readingUnits('3-5 天，12 分钟，19 分鐘，8 份。')).toBe('3-5\u00a0天，12\u00a0分钟，19\u00a0分鐘，8 份。');
  });

  it('keeps a rank, an artist count and a month with their units in report captions', () => {
    expect(readingUnits('第 3 名，1 组演奏者，7 月。')).toBe('第\u00a03\u00a0名，1\u00a0组演奏者，7\u00a0月。');
    expect(readingUnits('第 10 名，2 組演奏者。')).toBe('第\u00a010\u00a0名，2\u00a0組演奏者。');
    expect(readingUnits('有 10 首歌上榜。')).toBe('有 10\u00a0首\u2060歌上榜。');
    expect(readingUnits('第 4 乐章，2026 的歌。')).toBe('第 4 乐章，2026 的歌。');
  });

  it('groups whole closing words without pulling a title onto the final line', () => {
    expect(paragraphTail('我们只记录匿名的使用事件。')).toBe('使用事件。');
    expect(paragraphTail('来自《晴天》。')).toBe('');
    expect(paragraphTail('Apple Music')).toBe('');
    vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
    expect(paragraphTail('由浏览器生成。')).toBe('器生成。');
  });

  it('justifies only multiline copy with small gaps before its last line', () => {
    const last = { text: '报告在本机生成。', width: 128 };
    expect(lineQuality([last], 320, 16).justify).toBe(false);
    expect(lineQuality([{ text: '第一行', width: 304 }, last], 320, 16).justify).toBe(true);
    expect(lineQuality([{ text: '第一行', width: 260 }, last], 320, 16).justify).toBe(false);
  });

  it('penalizes hanging punctuation, detached units and stranded tails', () => {
    const score = (left: string, right: string, width = 144) =>
      lineQuality([{ text: left, width: 320 }, { text: right, width }], 320, 16).penalty;
    const clean = score('最常听的是', '《晴天》。');
    expect(score('最常听的是《', '晴天》。')).toBeGreaterThan(clean);
    expect(score('听过《晴天》', '，还听过')).toBeGreaterThan(clean);
    expect(score('来自 1935', '年的作品')).toBeGreaterThan(clean);
    expect(score('在本机生', '成。', 32)).toBeGreaterThan(clean);
  });

  it('remeasures at a new width without preparing the same glyphs on every resize', () => {
    const measureText = useFixedWidthFont();
    const fit = prepareParagraph('报告在本机生成。所有数据都留在你的设备上。', '16px sans-serif', 16);
    const small = fit(160);
    const large = fit(400);
    expect(small.lineCount).toBeGreaterThan(large.lineCount);
    expect(large).toMatchObject({ lineCount: 1, spacing: 0, justify: false });
    const calls = measureText.mock.calls.length;
    expect(fit(160)).toEqual(small);
    expect(measureText).toHaveBeenCalledTimes(calls);
  });

  it('preserves tracking from the display font when the title fits', () => {
    useFixedWidthFont();
    const fit = prepareParagraph('作品年代', '16px sans-serif', 16, -0.28);
    expect(fit(160)).toMatchObject({ spacing: -0.28, lineCount: 1, justify: false });
  });

  it('fits a name into the space above the composer controls and restores its size on wider screens', () => {
    const measureText = useFixedWidthFont();
    const fit = prepareTitle('德意志柏林交响乐团与法国国家广播爱乐乐团', '32px serif', 32, -0.32, 40, 80);
    const calls = measureText.mock.calls.length;
    const narrow = fit(96);
    expect(narrow.size).toBeLessThan(32);
    expect(narrow.spacing).toBeCloseTo(-0.01 * narrow.size);
    expect(fit(480).size).toBe(32);
    expect(measureText).toHaveBeenCalledTimes(calls);
  });

  it('balances a short poster tail without losing characters or adding a line', () => {
    useFixedWidthFont();
    const title = '古尔德演奏哥德堡变奏曲';
    const lines = balancedLines(title, '16px sans-serif', 144, 2);
    expect(lines).toHaveLength(2);
    expect(lines?.join('')).toBe(title);
    expect(lines?.every(line => line.length >= 5 && line.length <= 6)).toBe(true);
  });

  it('leaves the existing poster fit in charge of single lines and overflow', () => {
    useFixedWidthFont();
    const font = '16px sans-serif';
    expect(balancedLines('晴天', font, 120, 2)).toBeNull();
    expect(balancedLines('古尔德演奏哥德堡变奏曲', font, 64, 2)).toBeNull();
    expect(balancedLines('这是一首歌', font, 48, 1)).toBeNull();
    expect(balancedLines('', font, 0, 3)).toBeNull();
  });
});
