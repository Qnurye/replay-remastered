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
    const { cells, exits } = splitFlap('其中最常听的是《晴天》', '其中《七里香》发行于 2004 年', { locale: 'zh' });
    expect(cells.slice(0, 2).map((cell) => cell.flip)).toEqual([false, false]);
    expect(cells[2]).toMatchObject({ char: '《', flip: true, delay: 0 });
    expect(exits[0]).toEqual({ index: 2, char: '最', delay: 0 });
    expect(cells.map((cell) => cell.char).join('')).toBe('其中《七里香》发行于 2004 年');
  });

  it('pairs every exit with the incoming slot at the same index and delay', () => {
    const { cells, exits } = splitFlap('abcd', 'abXY');
    expect(exits).toEqual([
      { index: 2, char: 'c', delay: 0 },
      { index: 3, char: 'd', delay: 16 },
    ]);
    expect(cells.filter((cell) => cell.flip).map(({ index, delay }) => [index, delay])).toEqual([
      [2, 0],
      [3, 16],
    ]);
  });

  it('flips new slots in from blank and never animates spaces', () => {
    const { cells, exits } = splitFlap('ab', 'ab cd');
    expect(cells.map((cell) => [cell.char, cell.flip])).toEqual([
      ['a', false],
      ['b', false],
      [' ', false],
      ['c', true],
      ['d', true],
    ]);
    expect(exits).toEqual([]);
  });

  it('folds a letter away when its slot becomes a space', () => {
    const { cells, exits } = splitFlap('abc', 'a c');
    expect(cells[1]).toMatchObject({ char: ' ', flip: false });
    expect(exits).toEqual([{ index: 1, char: 'b', delay: 0 }]);
  });

  it('diffs every slot up to the longer string so vacated characters fold to blank', () => {
    const plan = splitFlap('abcdef', 'abX');
    expect(plan.cells).toHaveLength(3);
    expect(plan.cells.filter((cell) => cell.flip).map((cell) => cell.char)).toEqual(['X']);
    expect(plan.exits.map((exit) => [exit.index, exit.char, exit.delay])).toEqual([
      [2, 'c', 0],
      [3, 'd', 16],
      [4, 'e', 32],
      [5, 'f', 48],
    ]);
    expect(plan).toMatchObject({ changes: 4, span: 48 });
  });

  it('settles identical text without any flip or exit', () => {
    const text = 'Your most played track is “Song” from 2019.';
    expect(settledFlap(text, 'en').some((cell) => cell.flip)).toBe(false);
    expect(splitFlap(text, text)).toMatchObject({ exits: [], changes: 0, span: 0 });
  });
});

describe('cascade timing', () => {
  it('staggers changed characters by about sixteen milliseconds', () => {
    const { cells } = splitFlap('aaaa', 'abcd');
    expect(cells.filter((cell) => cell.flip).map((cell) => cell.delay)).toEqual([0, 16, 32]);
  });

  it('counts the stagger by changed characters, skipping stationary ones', () => {
    const { cells } = splitFlap('axbxc', 'ayzyw');
    expect(cells.map((cell) => cell.delay)).toEqual([0, 0, 16, 32, 48]);
  });

  it('compresses long cascades so the last flap starts within the budget', () => {
    const plan = splitFlap('', 'x'.repeat(120));
    expect(flapStep(120)).toBeLessThan(16);
    expect(plan.span).toBeLessThanOrEqual(FLAP_CASCADE_MS);
    expect(plan.span).toBeGreaterThan(FLAP_CASCADE_MS - 4);
    const delays = plan.cells.map((cell) => cell.delay);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
  });

  it('starts a single change immediately', () => {
    expect(flapStep(1)).toBe(0);
    expect(flapStep(0)).toBe(0);
    expect(splitFlap('a', 'b').span).toBe(0);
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

  it('splits runaway words so a single title cannot overflow the line', () => {
    const runs = flapRuns(settledFlap('x'.repeat(FLAP_RUN_LIMIT * 2 + 3)));
    expect(runs.map((run) => (run.kind === 'word' ? run.cells.length : 0))).toEqual([FLAP_RUN_LIMIT, FLAP_RUN_LIMIT, 3]);
  });

  it('lays out the flipping board exactly like the settled sizer', () => {
    const next = '其中《七里香》发行于 2004 年，最能代表你的音乐年龄';
    const live = flapRuns(splitFlap('其中最常听的是《晴天》，2003 年', next, { locale: 'zh' }).cells);
    const sizer = flapRuns(settledFlap(next, 'zh'));
    expect(words(live)).toEqual(words(sizer));
    expect(live.map((run) => run.kind === 'word' && run.wrap)).toEqual(sizer.map((run) => run.kind === 'word' && run.wrap));
  });
});
