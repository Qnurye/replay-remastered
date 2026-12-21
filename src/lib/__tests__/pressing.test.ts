import { describe, expect, it } from 'vitest';
import { printSleeve, rankLabel, type Sleeve } from '../pressing';
import { APP_TITLE } from '../season';

interface Call {
  name: string;
  args: unknown[];
  stops: [number, string][];
  fillStyle?: unknown;
  composite?: unknown;
}

function recordingContext({ gradients = true } = {}) {
  const calls: Call[] = [];
  const state: Record<string, unknown> = {
    globalCompositeOperation: 'source-over',
    fillStyle: '',
  };
  const ctx = new Proxy(state, {
    get(target, key) {
      if (typeof key !== 'string') return undefined;
      if (key in target) return target[key];
      if (key === 'createLinearGradient' && !gradients) return undefined;
      return (...args: unknown[]) => {
        const call: Call = {
          name: key,
          args,
          stops: [],
          fillStyle: target.fillStyle,
          composite: target.globalCompositeOperation,
        };
        calls.push(call);
        if (!key.startsWith('create')) return undefined;
        return { addColorStop: (offset: number, color: string) => call.stops.push([offset, color]) };
      };
    },
    set(target, key, value) {
      target[key as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  const named = (name: string) => calls.filter((call) => call.name === name);
  const texts = () => named('fillText').map((call) => String(call.args[0]));
  return { ctx, calls, named, texts };
}

const sleeve: Sleeve = {
  year: 2026,
  rank: 1,
  side: 'A',
  colors: ['#2d3a40', '#87978f', '#b85c3e', '#d6aa68', '#5e554d'],
  label: '#b85c3e',
};

describe('printSleeve', () => {
  it('draws only the natural-case app title in the top-left corner', () => {
    for (const side of ['A', 'B'] as const) {
      const recording = recordingContext();
      printSleeve(recording.ctx, { ...sleeve, side, rank: 7 }, 0, 0, 1000);
      expect(APP_TITLE).toBe('Replay ’26 Remastered');
      expect(recording.texts()).toEqual([APP_TITLE]);
      const title = recording.named('fillText')[0];
      expect(title.args.slice(1, 3)).toEqual([60, 82]);
      expect(recording.texts()).not.toContain(APP_TITLE.toUpperCase());
    }
  });

  it('never draws rank numbers, year, catalog, stereo, or horizontal divider lines', () => {
    for (const rank of [1, 7, 91, 100]) {
      for (const options of [undefined, { phase: 1.2, breathe: 0.8, pointerX: 0.7, pointerY: 0.6, energy: 1 }]) {
        const recording = recordingContext();
        printSleeve(recording.ctx, { ...sleeve, rank }, 0, 0, 1000, options);
        const printed = recording.texts().join(' ');
        expect(printed).not.toMatch(/#\d+/);
        expect(printed).not.toContain(rankLabel(rank));
        expect(printed).not.toContain('2026');
        expect(printed).not.toContain('STEREO');
        expect(printed).not.toMatch(/RR[–-]/);
        expect(recording.named('lineTo')).toEqual([]);
        expect(recording.named('strokeRect')).toEqual([]);
        const horizontalRules = recording.named('fillRect').filter((call) => {
          const width = Number(call.args[2]);
          const height = Number(call.args[3]);
          return width >= 400 && height <= 8;
        });
        expect(horizontalRules).toEqual([]);
      }
    }
  });

  it('draws zero vinyl circles or arcs on the sleeve artwork', () => {
    for (const side of ['A', 'B'] as const) {
      const recording = recordingContext();
      printSleeve(recording.ctx, { ...sleeve, side }, 0, 0, 1000);
      expect(recording.named('arc')).toEqual([]);
      expect(recording.named('ellipse')).toEqual([]);
    }
  });

  it('composes archival paper grounds and layered modernist planes for both sides', () => {
    const sideA = recordingContext();
    const sideB = recordingContext();
    printSleeve(sideA.ctx, { ...sleeve, side: 'A' }, 0, 0, 1000);
    printSleeve(sideB.ctx, { ...sleeve, side: 'B' }, 0, 0, 1000);

    expect(sideA.named('fillRect')[0].fillStyle).toBe('#f2ede4');
    expect(sideB.named('fillRect')[0].fillStyle).toBe('#181716');
    expect(sideA.named('fillRect').some((call) => call.composite === 'multiply')).toBe(true);
    expect(sideB.named('fillRect').some((call) => call.composite === 'multiply')).toBe(false);
  });

  it('stays backward-compatible with the five-argument poster call and minimal canvas mocks', () => {
    const recording = recordingContext({ gradients: false });
    expect(() => printSleeve(recording.ctx, { ...sleeve, colors: [] }, 120, 80, 640)).not.toThrow();
    expect(recording.named('save').length).toBe(recording.named('restore').length);
    expect(recording.named('translate')[0].args).toEqual([120, 80]);
    expect(recording.named('scale')[0].args).toEqual([0.64, 0.64]);
    expect(recording.texts()).toEqual([APP_TITLE]);
  });

  it('keeps rankLabel formatted for poster track rows', () => {
    expect(rankLabel(1)).toBe('#01');
    expect(rankLabel(91)).toBe('#91');
  });
});
