import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FLAP_CASCADE_MS,
  FLAP_RUN_LIMIT,
  flapRuns,
  flapStep,
  graphemes,
  isBreakingSpace,
  settledFlap,
  splitFlap,
  type FlapRun,
} from '../split-flap';

const words = (runs: FlapRun[]) =>
  runs.map((run) => (run.kind === 'space' ? '_' : run.cells.map((cell) => cell.char).join('')));

describe('graphemes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps emoji sequences and combining marks as single clusters', () => {
    expect(graphemes('é👍🏽🇯🇵', 'en')).toEqual(['é', '👍🏽', '🇯🇵']);
    expect(graphemes('其中《晴天》', 'zh')).toEqual(['其', '中', '《', '晴', '天', '》']);
    expect(graphemes('', 'zh')).toEqual([]);
  });

  it('falls back to code points without Intl.Segmenter', () => {
    vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
    expect(graphemes('a👍b')).toEqual(['a', '👍', 'b']);
  });
});

describe('split flap diff', () => {
  it('keeps a shared prefix stationary and flips only changed slots', () => {
    const cells = splitFlap('其中最常听的是《晴天》', '其中《七里香》发行于 2004 年', { locale: 'zh' });
    expect(cells.slice(0, 2).map((cell) => cell.flip)).toEqual([false, false]);
    expect(cells[2]).toMatchObject({ char: '《', flip: true, delay: 0 });
    expect(cells.map((cell) => cell.char).join('')).toBe('其中《七里香》发行于 2004 年');
  });

  it('flips new slots in from blank and never animates spaces', () => {
    const cells = splitFlap('ab', 'ab cd');
    expect(cells.map((cell) => [cell.char, cell.flip])).toEqual([
      ['a', false],
      ['b', false],
      [' ', false],
      ['c', true],
      ['d', true],
    ]);
  });

  it('skips removed slots, spaces and unchanged clusters in the cascade', () => {
    const cells = splitFlap('ab👍🏽cdef', 'x 👍🏽y');
    expect(cells.map(({ char, flip, delay }) => [char, flip, delay])).toEqual([
      ['x', true, 0],
      [' ', false, 0],
      ['👍🏽', false, 0],
      ['y', true, 12],
    ]);
  });

  it('settles identical text without any flip', () => {
    const text = 'Your most played track is “Song” from 2019.';
    expect(settledFlap(text, 'en').some((cell) => cell.flip)).toBe(false);
    expect(splitFlap(text, text)).toEqual(settledFlap(text));
  });
});

describe('cascade timing', () => {
  it('staggers changed characters by twelve milliseconds', () => {
    const cells = splitFlap('aaaa', 'abcd');
    expect(cells.filter((cell) => cell.flip).map((cell) => cell.delay)).toEqual([0, 12, 24]);
  });

  it('counts the stagger by changed characters, skipping stationary ones', () => {
    const cells = splitFlap('axbxc', 'ayzyw');
    expect(cells.map((cell) => cell.delay)).toEqual([0, 0, 12, 24, 36]);
  });

  it('compresses long cascades so the last flap starts within the budget', () => {
    const cells = splitFlap('', 'x'.repeat(120));
    expect(flapStep(120)).toBeLessThan(12);
    expect(FLAP_CASCADE_MS).toBe(220);
    expect(cells.at(-1)?.delay).toBe(FLAP_CASCADE_MS);
    const delays = cells.map((cell) => cell.delay);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
  });

  it('starts a single change immediately', () => {
    expect(flapStep(1)).toBe(0);
    expect(flapStep(0)).toBe(0);
    expect(splitFlap('a', 'b')[0].delay).toBe(0);
  });
});

describe('flap runs', () => {
  it('glues latin words and wraps only at real spaces', () => {
    const runs = flapRuns(settledFlap('“Bohemian Rhapsody” came out in 1975.', 'en'));
    expect(words(runs)).toEqual(['“Bohemian', '_', 'Rhapsody”', '_', 'came', '_', 'out', '_', 'in', '_', '1975.']);
    expect(runs.filter((run) => run.kind === 'word').every((run) => !run.wrap)).toBe(true);
  });

  it('lets CJK wrap between ideographs while keeping punctuation attached', () => {
    const runs = flapRuns(settledFlap('其中《晴天》，2003 年', 'zh'));
    expect(words(runs)).toEqual(['其', '中', '《晴', '天》，', '2003', '_', '年']);
    expect(runs.map((run) => run.kind === 'word' && run.wrap)).toEqual([false, true, true, true, true, false, false]);
  });

  it('keeps non-breaking spaces inside the surrounding word', () => {
    const runs = flapRuns(settledFlap('écouté : « Titre »', 'fr'));
    expect(words(runs)).toEqual(['écouté :', '_', '« Titre »']);
    expect(isBreakingSpace(' ')).toBe(false);
    expect(isBreakingSpace('　')).toBe(true);
  });

  it('flips the Chinese year and its unit on the same line', () => {
    const runs = flapRuns(splitFlap('来自 1741\u00a0年的作品', '来自 1935\u00a0年的作品', { locale: 'zh' }));
    expect(words(runs)).toEqual(['来', '自', '_', '1935\u00a0年', '的', '作', '品']);
  });

  it('splits runaway words so a single title cannot overflow the line', () => {
    const runs = flapRuns(settledFlap('x'.repeat(FLAP_RUN_LIMIT * 2 + 3)));
    expect(runs.map((run) => (run.kind === 'word' ? run.cells.length : 0))).toEqual([FLAP_RUN_LIMIT, FLAP_RUN_LIMIT, 3]);
  });

  it('lays out the flipping board exactly like the settled sizer', () => {
    const next = '其中《七里香》发行于 2004 年，最能代表你的音乐年龄';
    const live = flapRuns(splitFlap('其中最常听的是《晴天》，2003 年', next, { locale: 'zh' }));
    const sizer = flapRuns(settledFlap(next, 'zh'));
    expect(words(live)).toEqual(words(sizer));
    expect(live.map((run) => run.kind === 'word' && run.wrap)).toEqual(sizer.map((run) => run.kind === 'word' && run.wrap));
  });
});
