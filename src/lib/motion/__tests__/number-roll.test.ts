import { describe, expect, it } from 'vitest';
import { changeReel, initialReel, numberParts, type Digit, type Reel } from '../number-roll';

const digits = (value: string | number) => numberParts(value).filter((part): part is Digit => 'place' in part);

function frame(reel: Reel, progress: number) {
  const position = reel.start + progress * (reel.end - reel.start);
  return {
    glyphs: reel.glyphs.slice(Math.floor(position), Math.ceil(position) + 1),
    offset: position - Math.floor(position),
  };
}

describe('number rolls', () => {
  it.each(['#03', '1,022 分钟', '99.010 min', '12\u202f300 min', '−0:06', '下午 2 至 3 点', '晚上11点至凌晨1点', '全天', ''])(
    'keeps the visible and accessible value intact for %s',
    value => {
      const parts = numberParts(value);
      expect(parts.map(part => part.text).join('')).toBe(value);
      expect(new Set(parts.map(part => part.key)).size).toBe(parts.length);
    },
  );

  it('keeps units in the same column when digit count or grouping changes', () => {
    const keys = (value: string) => digits(value).map(digit => digit.key);
    expect(keys('1,000').slice(1)).toEqual(keys('999'));
    expect(keys('10–11').slice(1)).toEqual(keys('9–10'));
    expect(keys('11:10').slice(1)).toEqual(keys('0:59'));
    expect(digits('12\u00a0300 min').map(digit => digit.group)).toEqual(Array(5).fill(12300));
    expect(digits('上午 10 至 11 点').map(digit => digit.group)).toEqual([10, 10, 11, 11]);
  });

  it.each([[37895, 0], [129171, 0], [30000, 0], [30, 18], [18, 18], [13, 18]])(
    'starts each column at its own digit and spins at most once for %i from %i',
    (value, from) => {
      const rolls = digits(value).map(digit => initialReel(digit, from));
      const start = String(Math.min(value, from)).padStart(rolls.length, '0');
      expect(rolls.map(roll => frame(roll, 0).glyphs).join('')).toBe(start);
      expect(rolls.map(roll => frame(roll, 1).glyphs).join('')).toBe(String(value));
      expect(rolls.every(roll => roll.end <= 10)).toBe(true);
    },
  );

  it('rolls in the tens place at 10 without adding zeroes to the page count', () => {
    const nine = numberParts(9, 2);
    const ten = numberParts(10, 2);
    expect(nine.map(part => part.text).join('')).toBe('9');
    expect(nine.map(part => part.key)).toEqual(ten.map(part => part.key));
    expect(changeReel('', '1', true)).toEqual({ glyphs: '\u00a01', start: 0, end: 1 });
    expect(changeReel('1', '', false)).toEqual({ glyphs: '\u00a01', start: 1, end: 0 });
  });

  it('previews the real total behind the entry notice without changing the landing digits', () => {
    const rolls = digits('129,171').map(digit => initialReel(digit, 0, true));
    expect(rolls.map(roll => frame(roll, 0).glyphs).join('')).toBe('129171');
    expect(rolls.map(roll => frame(roll, 1).glyphs).join('')).toBe('129171');
    expect(rolls.every(roll => roll.end === 10)).toBe(true);
  });

  it('follows the direction of the entire value even when a digit wraps', () => {
    expect(changeReel('9', '0', true)).toEqual({ glyphs: '90', start: 0, end: 1 });
    expect(changeReel('0', '9', false)).toEqual({ glyphs: '90', start: 1, end: 0 });
  });

  it('retargets from the two visible glyphs with no jump even during an intro', () => {
    let reel = initialReel(digits(1000).at(-1)!, 0);
    let before = '0';
    for (const [index, after] of [...'17180317809345765'].entries()) {
      const progress = [0.358, 0.2, 0.72, 0, 1][index % 5];
      const visible = frame(reel, progress);
      reel = changeReel(before, after, after > before, reel, progress);
      expect(frame(reel, 0).glyphs).toBe(visible.glyphs);
      expect(frame(reel, 0).offset).toBeCloseTo(visible.offset, 9);
      expect(frame(reel, 1).glyphs).toBe(after);
      expect(reel.glyphs.length).toBeLessThanOrEqual(3);
      before = after;
    }
  });
});
