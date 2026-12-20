import { describe, expect, it } from 'vitest';
import { printSleeve, rankLabel, type Sleeve } from '../pressing';
import { APP_TITLE } from '../season';

interface Call {
  name: string;
  args: unknown[];
  stops: [number, string][];
}

function recordingContext({ conic = true } = {}) {
  const calls: Call[] = [];
  const state: Record<string, unknown> = {};
  const ctx = new Proxy(state, {
    get(target, key) {
      if (typeof key !== 'string') return undefined;
      if (key in target) return target[key];
      if (key === 'createConicGradient' && !conic) return undefined;
      return (...args: unknown[]) => {
        const call: Call = { name: key, args, stops: [] };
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

const segments = (calls: Call[]) => calls.filter((call) => call.name === 'arc' && call.args[0] === 0 && call.args[3] !== 0);
const grooves = (calls: Call[]) => calls.filter((call) => call.name === 'arc' && call.args[3] === 0 && Number(call.args[2]) > 207 && Number(call.args[2]) < 369);
const alpha = (color: string) => Number(/([\d.]+)\)$/.exec(color)?.[1]);

const sleeve: Sleeve = {
  year: 2026,
  rank: 1,
  side: 'A',
  colors: ['#ba492f', '#f4bd61', '#9caeaa', '#283b45'],
  label: '#d96440',
};

describe('printSleeve', () => {
  it('prints the natural-case app title in the top-left corner', () => {
    const recording = recordingContext();
    printSleeve(recording.ctx, sleeve, 0, 0, 1000);
    const title = recording.named('fillText').find((call) => call.args[0] === APP_TITLE);
    expect(APP_TITLE).toBe('Replay ’26 Remastered');
    expect(title?.args.slice(1, 3)).toEqual([43, 66]);
    expect(recording.texts()).not.toContain(APP_TITLE.toUpperCase());
  });

  it('keeps the center rank and drops every other corner marking', () => {
    for (const side of ['A', 'B'] as const) {
      const recording = recordingContext();
      printSleeve(recording.ctx, { ...sleeve, side }, 0, 0, 1000);
      expect(recording.texts()).toEqual([APP_TITLE, rankLabel(1)]);
      const printed = recording.texts().join(' ');
      expect(printed).not.toContain('2026');
      expect(printed).not.toContain('STEREO');
      expect(printed).not.toMatch(/RR[–-]/);
    }
  });

  it('draws no divider lines across the sleeve', () => {
    for (const options of [undefined, { phase: 1.2, breathe: 1, pointerX: 0.8, pointerY: 0.7, energy: 1 }]) {
      const recording = recordingContext();
      printSleeve(recording.ctx, sleeve, 0, 0, 1000, options);
      expect(recording.named('fillRect').map((call) => call.args)).toEqual([[0, 0, 1000, 1000]]);
      expect(recording.named('lineTo')).toEqual([]);
      expect(recording.named('strokeRect')).toEqual([]);
    }
  });

  it('stays compatible with the five-argument poster call', () => {
    const recording = recordingContext();
    printSleeve(recording.ctx, sleeve, 120, 80, 640);
    expect(recording.named('save')).toHaveLength(1);
    expect(recording.named('restore')).toHaveLength(1);
    expect(recording.named('translate')[0].args).toEqual([120, 80]);
    expect(recording.named('scale')[0].args).toEqual([0.64, 0.64]);
    expect(recording.calls.some((call) => call.name.startsWith('create'))).toBe(false);
  });

  it('renders the same wheel geometry when animation options rest at zero phase and no breath', () => {
    const plain = recordingContext();
    const resting = recordingContext();
    printSleeve(plain.ctx, sleeve, 0, 0, 1000);
    printSleeve(resting.ctx, sleeve, 0, 0, 1000, { phase: 0, breathe: 0 });
    expect(segments(resting.calls)).toEqual(segments(plain.calls));
    expect(grooves(resting.calls)).toEqual(grooves(plain.calls));
  });

  it('turns the chromatic wheel and breathes its segments and grooves when animated', () => {
    const still = recordingContext();
    const living = recordingContext();
    printSleeve(still.ctx, sleeve, 0, 0, 1000);
    printSleeve(living.ctx, sleeve, 0, 0, 1000, { phase: 0.4, breathe: 1 });
    const [first] = segments(still.calls);
    const [turned] = segments(living.calls);
    expect(Number(turned.args[3]) - Number(first.args[3])).toBeCloseTo(0.4);
    expect(Number(turned.args[2])).toBeLessThan(Number(first.args[2]));
    expect(grooves(living.calls).map((call) => call.args[2])).not.toEqual(grooves(still.calls).map((call) => call.args[2]));
  });

  it('aims the groove sheen at the pointer and glows brighter with energy', () => {
    const calm = recordingContext();
    const lit = recordingContext();
    printSleeve(calm.ctx, sleeve, 0, 0, 1000, { pointerX: 1, pointerY: 0.499, energy: 0 });
    printSleeve(lit.ctx, sleeve, 0, 0, 1000, { pointerX: 0.5, pointerY: 1, energy: 1 });
    const [calmSheen] = calm.named('createConicGradient');
    const [litSheen] = lit.named('createConicGradient');
    expect(Number(calmSheen.args[0])).toBeCloseTo(0);
    expect(Number(litSheen.args[0])).toBeCloseTo(Math.PI / 2, 2);
    expect(alpha(litSheen.stops[0][1])).toBeGreaterThan(alpha(calmSheen.stops[0][1]));
    expect(litSheen.stops.at(-1)).toEqual([1, litSheen.stops[0][1]]);
  });

  it('falls back gracefully when conic gradients are unavailable', () => {
    const recording = recordingContext({ conic: false });
    expect(() => printSleeve(recording.ctx, sleeve, 0, 0, 1000, { energy: 1 })).not.toThrow();
    expect(recording.named('createRadialGradient').length).toBeGreaterThan(0);
    expect(recording.texts()).toEqual([APP_TITLE, rankLabel(1)]);
  });
});
