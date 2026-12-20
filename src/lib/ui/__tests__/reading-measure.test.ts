import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearCache } from '@chenglou/pretext';
import { paragraphTail, readingUnits } from '../../i18n/typography';
import { lineQuality, prepareParagraph } from '../reading-measure';

describe('Chinese reading measure', () => {
  afterEach(() => {
    clearCache();
    vi.unstubAllGlobals();
  });

  it('keeps units and proper names together without changing surrounding spaces', () => {
    const copy = 'A 面 1935 年与 B 面 2018 年相隔 83 年。Apple Music Replay';
    expect(readingUnits(copy)).toBe('A\u00a0面 1935\u00a0年与 B\u00a0面 2018\u00a0年相隔 83\u00a0年。Apple\u00a0Music Replay');
    expect(readingUnits('播放 3 次，18 歲。')).toBe('播放 3\u00a0次，18\u00a0歲。');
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
    const measureText = vi.fn((text: string) => ({ width: [...text].length * 16 }));
    vi.stubGlobal('OffscreenCanvas', class {
      getContext() {
        return { font: '', measureText };
      }
    });
    const fit = prepareParagraph('报告在本机生成。所有数据都留在你的设备上。', '16px sans-serif', 16);
    const small = fit(160);
    const large = fit(400);
    expect(small.lineCount).toBeGreaterThan(large.lineCount);
    expect(large).toMatchObject({ lineCount: 1, spacing: 0, justify: false });
    const calls = measureText.mock.calls.length;
    expect(fit(160)).toEqual(small);
    expect(measureText).toHaveBeenCalledTimes(calls);
  });
});
