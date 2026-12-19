import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  captureOutgoingHero,
  dropFromRibbon,
  heroCover,
  registerRibbonTrack,
  runCoverTransition,
  subscribeRibbonPulse,
  triggerRibbonCloneDrop,
  triggerRibbonDrop,
  type HeroCoverOptions,
  type RibbonPulseEvent,
} from '../motion/ribbon-drop';

class Rect {
  constructor(public left: number, public top: number, public width: number, public height: number) {}
}

class MockAnimation {
  onfinish: (() => void) | null = null;
  oncancel: (() => void) | null = null;
  cancel = vi.fn(() => this.oncancel?.());

  constructor(public node: MockElement, public frames: Keyframe[], public timing: KeyframeAnimationOptions) {}
}

class MockElement {
  isConnected = true;
  inert = false;
  style = { visibility: '' };
  children: MockElement[] = [];
  parentElement?: MockElement;
  frame?: MockElement;
  src = '';
  setAttribute = vi.fn();

  constructor(public rect = new Rect(20, 100, 200, 200)) {}

  getBoundingClientRect() {
    return this.rect;
  }

  closest(selector: string) {
    if (selector === '[inert]') return this.inert ? this : null;
    return selector === '.slide-frame' ? this.frame : null;
  }

  append(child: MockElement) {
    child.parentElement = this;
    this.children.push(child);
  }

  remove() {
    this.isConnected = false;
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
  }

  animate(frames: Keyframe[], timing: KeyframeAnimationOptions) {
    const animation = new MockAnimation(this, frames, timing);
    animations.push(animation);
    return animation;
  }

  get element() {
    return this as unknown as HTMLElement;
  }
}

const first = { key: 'first', artworkUrl: 'first.jpg', rank: 2, total: 10, hex: '#421234' };
const second = { key: 'second', artworkUrl: 'second.jpg', rank: 8, total: 10, hex: '#abcdef' };
const animations: MockAnimation[] = [];
const pulses: RibbonPulseEvent[] = [];
const teardown: (() => void)[] = [];
let body: MockElement;
let reduced: boolean;

function mount(options: HeroCoverOptions, rect?: Rect) {
  const node = new MockElement(rect);
  const action = heroCover(node.element, options);
  teardown.push(action.destroy);
  return { node, ...action };
}

beforeEach(() => {
  vi.useFakeTimers();
  body = new MockElement();
  reduced = false;
  vi.stubGlobal('Element', MockElement);
  vi.stubGlobal('DOMRect', Rect);
  vi.stubGlobal('document', { body, createElement: () => new MockElement() });
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) });
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  teardown.push(registerRibbonTrack(new MockElement(new Rect(10, 0, 400, 4)).element));
  teardown.push(subscribeRibbonPulse((event) => pulses.push(event)));
});

afterEach(() => {
  for (const destroy of teardown.splice(0)) destroy();
  animations.length = 0;
  pulses.length = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ribbon cover transitions', () => {
  it('animates only transforms and opacity on every cover path', () => {
    mount(first);
    const outgoing = captureOutgoingHero();
    mount(first);
    runCoverTransition(outgoing);
    const next = captureOutgoingHero();
    mount(second);
    runCoverTransition(next);
    triggerRibbonCloneDrop(new MockElement().element, first);
    triggerRibbonDrop(new MockElement().element, second);
    vi.runAllTimers();

    expect(animations.map(({ timing }) => timing.duration)).toEqual([620, 460, 740, 740, 740]);
    for (const { frames } of animations) {
      expect(frames.length).toBeGreaterThan(1);
      for (const frame of frames) {
        expect(frame.transform).toBeDefined();
        expect(Object.keys(frame).filter((key) => !['transform', 'opacity', 'offset'].includes(key))).toEqual([]);
      }
    }
  });

  it('captures the newest eligible hero with current options across overlapping mounts', () => {
    const older = mount(first);
    const active = mount(first);
    active.update(second);
    mount(first).node.remove();
    mount({ ...first, disabled: true });
    older.destroy();
    expect(captureOutgoingHero()).toEqual({ ...second, rect: active.node.rect });
    active.node.inert = true;
    expect(captureOutgoingHero()).toBeNull();
    active.node.inert = false;
    active.node.rect.width = 0;
    expect(captureOutgoingHero()).toBeNull();
  });

  it('lifts one matching cover and lands at the settled position of the entering frame', () => {
    const from = mount(first);
    const outgoing = captureOutgoingHero();
    const to = mount(first, new Rect(130, 160, 100, 150));
    to.node.frame = new MockElement(new Rect(60, 0, 400, 600));
    to.node.frame.parentElement = new MockElement(new Rect(10, 0, 400, 600));
    runCoverTransition(outgoing);
    vi.advanceTimersByTime(1000);
    expect(animations).toHaveLength(1);
    const [glide] = animations;
    expect(glide.timing).toMatchObject({ duration: 620, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    expect(glide.node.style).toMatchObject({ position: 'fixed', left: '20px', top: '100px', width: '200px' });
    expect(glide.node.children[0].src).toBe(first.artworkUrl);
    expect(glide.frames.map((frame) => frame.offset)).toEqual([0, 0.35, 1]);
    expect(glide.node.element.style.boxShadow).toBe('0 22px 48px -18px rgba(0, 0, 0, 0.55)');
    expect(glide.frames[2].transform).toBe('translate3d(10px, 35px, 0) scale(0.5, 0.75)');
    expect(to.node.style.visibility).toBe('hidden');
    from.destroy();
    expect(captureOutgoingHero()?.rect).toEqual(to.node.rect);
    glide.onfinish?.();
    expect(to.node.style.visibility).toBe('');
    expect(body.children).toHaveLength(0);
    expect(pulses).toEqual([]);
  });

  it('returns and draws different covers at their own ribbon pixels and pulses on draw and return', () => {
    mount(first);
    const outgoing = captureOutgoingHero();
    const { node } = mount(second);
    runCoverTransition(outgoing);
    expect(node.style.visibility).toBe('hidden');
    vi.advanceTimersByTime(119);
    expect(animations).toHaveLength(1);
    expect(pulses).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(body.children).toHaveLength(2);
    const [returning, drawing] = animations;
    expect(returning.timing.duration).toBe(460);
    expect(returning.frames[2].transform).toBe('translate3d(-50px, -198px, 0) scale(0.04, 0.03)');
    expect(drawing.timing.duration).toBe(740);
    expect(drawing.frames[0].transform).toBe('translate3d(190px, -198px, 0) scale(0.04, 0.025) rotate(0deg)');
    expect(drawing.frames.map((frame) => frame.offset)).toEqual([0, 0.26, 0.72, 1]);
    expect(pulses).toEqual([{ index: 7, total: 10, hex: second.hex }]);
    returning.onfinish?.();
    expect(pulses[1]).toEqual({ index: 1, total: 10, hex: first.hex });
    expect(node.style.visibility).toBe('hidden');
    drawing.onfinish?.();
    expect(node.style.visibility).toBe('');
    expect(body.children).toHaveLength(0);
  });

  it('tells only the entering hero when its cover is pending and when it has landed', () => {
    const leaving = vi.fn();
    const entering = vi.fn();
    mount({ ...first, onLanding: leaving });
    const outgoing = captureOutgoingHero();
    const { node } = mount({ ...second, onLanding: entering });
    runCoverTransition(outgoing);
    expect(entering.mock.calls).toEqual([['pending']]);
    vi.advanceTimersByTime(120);
    const drawing = animations[1];
    expect(entering.mock.calls).toEqual([['pending']]);
    drawing.onfinish?.();
    expect(node.style.visibility).toBe('');
    expect(entering.mock.calls).toEqual([['pending'], ['landed']]);
    expect(leaving).not.toHaveBeenCalled();

    const glidingFrom = captureOutgoingHero();
    const glidingTo = vi.fn();
    mount({ ...second, onLanding: glidingTo });
    runCoverTransition(glidingFrom);
    expect(glidingTo.mock.calls).toEqual([['pending']]);
    animations.at(-1)?.cancel();
    expect(glidingTo.mock.calls).toEqual([['pending'], ['landed']]);

    const cancelled = vi.fn();
    mount({ ...first, onLanding: cancelled });
    runCoverTransition(null);
    runCoverTransition(null);
    expect(cancelled.mock.calls).toEqual([['pending'], ['landed'], ['pending']]);
  });

  it('never draws the still-mounted outgoing node on a hero-free slide', () => {
    mount(first);
    runCoverTransition(captureOutgoingHero());
    vi.runAllTimers();
    expect(animations.map(({ timing }) => timing.duration)).toEqual([460]);
  });

  it('draws after a short beat without an outgoing cover and restores visibility on cancel', () => {
    const { node } = mount(first);
    runCoverTransition(null);
    vi.advanceTimersByTime(59);
    expect(animations).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(animations[0].timing.duration).toBe(740);
    animations[0].cancel();
    expect(body.children).toHaveLength(0);
    expect(node.style.visibility).toBe('');
  });

  it.each([50, 250])('cleans up a pending or active draw on a new turn after %i ms', (elapsed) => {
    const from = mount(first);
    const outgoing = captureOutgoingHero();
    const to = mount(second);
    runCoverTransition(outgoing);
    vi.advanceTimersByTime(elapsed);
    const previous = [...animations];
    from.node.inert = true;
    to.node.inert = true;
    runCoverTransition(captureOutgoingHero());
    vi.runAllTimers();
    expect(body.children).toHaveLength(0);
    expect(from.node.style.visibility).toBe('');
    expect(to.node.style.visibility).toBe('');
    for (const animation of previous) expect(animation.cancel).toHaveBeenCalledOnce();
    expect(pulses.map(({ index }) => index)).toEqual(elapsed < 120 ? [] : [7]);
  });

  it('replaces both active clones with one glide when the next page reuses the hidden cover', () => {
    const old = mount(first);
    const outgoing = captureOutgoingHero();
    const middle = mount(second);
    runCoverTransition(outgoing);
    vi.advanceTimersByTime(200);
    expect(middle.node.style.visibility).toBe('hidden');
    const next = captureOutgoingHero();
    const last = mount(second);
    runCoverTransition(next);
    const [returning, drawing, glide] = animations;
    expect(returning.cancel).toHaveBeenCalledOnce();
    expect(drawing.cancel).toHaveBeenCalledOnce();
    expect(old.node.style.visibility).toBe('');
    expect(body.children).toEqual([glide.node]);
    expect(glide.timing.duration).toBe(620);
    expect(last.node.style.visibility).toBe('hidden');
    glide.onfinish?.();
    expect(last.node.style.visibility).toBe('');
    expect(middle.node.style.visibility).toBe('');
    expect(body.children).toHaveLength(0);
  });

  it('cancels a glide when motion is reduced and bypasses all new animations', () => {
    mount(first);
    const outgoing = captureOutgoingHero();
    const to = mount(first);
    runCoverTransition(outgoing);
    reduced = true;
    const next = captureOutgoingHero();
    const last = mount(second);
    runCoverTransition(next);
    triggerRibbonDrop(last.node.element, second);
    vi.runAllTimers();
    expect(animations).toHaveLength(1);
    expect(body.children).toHaveLength(0);
    expect(to.node.style.visibility).toBe('');
    expect(last.node.style.visibility).toBe('');
    expect(pulses).toEqual([]);
  });

  it('uses the four-step standalone draw only on unmanaged nodes', () => {
    const hero = mount(first);
    const thumbnail = new MockElement();
    dropFromRibbon(hero.node.element, first);
    dropFromRibbon(thumbnail.element, { ...second, delay: 120 });
    vi.runAllTimers();
    expect(animations).toHaveLength(1);
    expect(animations[0].node).toBe(thumbnail);
    expect(animations[0].timing).toMatchObject({ duration: 740, delay: 120 });
    expect(animations[0].frames.map((frame) => frame.offset)).toEqual([0, 0.26, 0.72, 1]);
    expect(pulses).toEqual([{ index: 7, total: 10, hex: second.hex }]);
  });
});
