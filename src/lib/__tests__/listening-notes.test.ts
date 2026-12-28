import { describe, expect, it } from 'vitest';
import { clockRange, monthStory, peakPeriod } from '../listening-insights';
import { clockHourLabel, clockLabels, clockRangeLabel } from '../i18n/clock';
import { listeningNotes, monthNote } from '../i18n/listening-notes';
import { LOCALE_LIST } from '../i18n';

describe('listening notes', () => {
  it('speaks only about an identifiable peak and an available song', () => {
    expect(monthStory([0, 0, 90], 2, true)).toBeNull();
    expect(monthStory([98, 99, 100, 100], 2, true)).toBeNull();
    expect(monthStory([98, 99, 100], 2, true)).toBeNull();
    expect(monthStory([40, 100, 5], 1, false)).toBeNull();
    expect(monthStory([40, 100, 5], 1, true)).toEqual({ kind: 'song' });
    expect(peakPeriod(Array(24).fill(5), 0)).toBeNull();
    expect(peakPeriod([1, 2], 1)).toBeNull();
  });

  it('looks on both sides of the peak without joining December to January', () => {
    expect(monthStory([10, 91, 100, 99], 2, true)).toEqual({ kind: 'streak' });
    expect(monthStory([100, 92, 91, 40], 0, false)).toEqual({ kind: 'streak' });
    expect(monthStory([91, 30, 94, 100], 3, true)).toBeNull();
    expect(monthStory([98, 40, 99, 100], 3, true)).toEqual({ kind: 'close', runner: 2 });
    expect(monthNote({ kind: 'close', runner: 7 }, 'zh')).toBe('差一点 8 月就追上了。');
  });

  it('uses the approved time windows and never inserts a comma', () => {
    const day = Array.from({ length: 24 }, (_, hour) => peakPeriod(Array.from({ length: 24 }, (_, h) => h === hour ? 2 : 1), hour));
    expect(listeningNotes.zh.afternoon).toBe('听完这首还需要喝咖啡吗？');
    expect(listeningNotes['zh-TW'].afternoon).toBe('聽完這首還需要喝咖啡嗎？');
    expect(day).toEqual('late late late late late wake wake wake wake morning morning morning lunch lunch afternoon afternoon afternoon commute commute commute evening evening evening late'.split(' '));
    for (const { value: locale } of LOCALE_LIST) {
      expect(Object.values(listeningNotes[locale]).join('')).not.toMatch(/[,，、]/);
      expect(monthNote({ kind: 'close', runner: 0 }, locale)).not.toContain('{month}');
    }
  });
});

describe('clock range labels', () => {
  it.each([
    [14, 0, '下午 2 至 3 点'],
    [18, 2, '晚上 6 至 9 点'],
    [23, 1, '晚上11点至凌晨1点'],
    [0, -1, '晚上11点至凌晨1点'],
    [0, 0, '午夜至凌晨1点'],
    [23, 0, '晚上11点至午夜'],
    [11, 0, '上午11点至中午12点'],
    [12, 0, '中午12点至下午1点'],
    [18, 21, '晚上6点至下午4点'],
    [17, -23, '全天'],
  ] as const)('includes the final hour of a selection starting at %i with %i steps', (anchor, steps, expected) => {
    expect(clockRangeLabel(clockRange(anchor, steps), 'zh')).toBe(expected);
  });

  it('uses local conventions and preserves both ends across midnight', () => {
    expect(clockRangeLabel([14], 'zh-TW')).toBe('下午 2 至 3 點');
    expect(clockRangeLabel([23, 0], 'zh-TW')).toBe('晚上11點至凌晨1點');
    expect(clockRangeLabel([23, 0], 'en')).toBe('11 PM–1 AM');
    expect(clockRangeLabel([23, 0], 'ja')).toBe('23時〜翌1時');
    expect(clockRangeLabel([23, 0], 'ko')).toBe('오후 11시~오전 1시');
    expect(clockRangeLabel([14, 15], 'fr')).toBe('14–16 h');
    expect(clockRangeLabel([23], 'es')).toBe('23–24 h');
    for (const { value: locale } of LOCALE_LIST) {
      for (let hour = 0; hour < 24; hour++) {
        expect(clockRangeLabel([hour], locale)).not.toMatch(/:00|undefined|NaN/);
        expect(clockRangeLabel(clockRange(hour, 23), locale)).toBe(clockLabels[locale].day);
      }
    }
  });

  it('names 24 distinct hours for the pickers in every language', () => {
    expect([0, 2, 12, 20].map(hour => clockHourLabel(hour, 'zh'))).toEqual(['午夜', '凌晨2点', '中午12点', '晚上8点']);
    expect([0, 2, 12, 20].map(hour => clockHourLabel(hour, 'en'))).toEqual(['midnight', '2 AM', '12 PM', '8 PM']);
    for (const { value: locale } of LOCALE_LIST) {
      const names = Array.from({ length: 24 }, (_, hour) => clockHourLabel(hour, locale));
      expect(new Set(names).size).toBe(24);
      expect(names.join('')).not.toMatch(/undefined|NaN/);
    }
  });

  it('uses 至 for every Chinese range shorter than a day', () => {
    for (const locale of ['zh', 'zh-TW'] as const) {
      for (let start = 0; start < 24; start++) {
        for (let steps = 0; steps < 23; steps++) {
          const label = clockRangeLabel(clockRange(start, steps), locale);
          expect(label).toContain('至');
          expect(label).not.toMatch(/[-–—]/);
        }
      }
    }
  });
});
