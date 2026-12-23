import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { squareScaleAtAngle } from '../cover-geometry';
import {
  captureOutgoingHero,
  carryCoverWithFrame,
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
  opacity = '1';
  dataset: Record<string, string> = {};
  style = { visibility: '', boxShadow: 'none', rotate: 'none', transform: 'none' };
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

const first = { key: 'first', artworkUrl: 'first.jpg', rank: 2, hex: '#421234' };
const second = { key: 'second', artworkUrl: 'second.jpg', rank: 8, hex: '#abcdef' };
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
  vi.stubGlobal('getComputedStyle', (element: MockElement) => ({ opacity: element.opacity, ...element.style }));
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  teardown.push(registerRibbonTrack(new MockElement(new Rect(10, 0, 400, 4)).element, rank => (rank - 0.5) / 10));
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

  it('keeps the same edge finish on the way out, on the way in and on a shared cover', () => {
    mount(first);
    const outgoing = captureOutgoingHero();
    mount(first);
    runCoverTransition(outgoing);
    animations[0].onfinish?.();
    const next = captureOutgoingHero();
    mount(second);
    runCoverTransition(next);
    vi.runAllTimers();
    expect(animations).toHaveLength(3);
    for (const { node } of animations) {
      expect(node.element.style.borderRadius).toBe('var(--sleeve-radius)');
      expect(node.children).toHaveLength(2);
      expect(node.children[0].src).toBeTruthy();
      expect(node.children[1].element.className).toBe('cover-glass');
      expect(node.children[1].src).toBe('');
    }
  });

  it('measures the final cover size after the brief delay before drawing', () => {
    const { node } = mount(first);
    runCoverTransition(null);
    node.rect = new Rect(80, 185, 230, 230);
    vi.runAllTimers();
    expect(animations[0].node.style).toMatchObject({ left: '80px', top: '185px', width: '230px', height: '230px' });
  });

  it('captures the newest eligible hero with current options across overlapping mounts', () => {
    const older = mount(first);
    const active = mount(first);
    active.update(second);
    mount(first).node.remove();
    mount({ ...first, disabled: true });
    older.destroy();
    expect(captureOutgoingHero()).toEqual({ ...second, node: active.node, rect: active.node.rect, angle: 0, opacity: 1 });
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
    to.node.style.boxShadow = '0 12px 22px #0004';
    to.node.frame = new MockElement(new Rect(60, 0, 400, 600));
    to.node.frame.parentElement = new MockElement(new Rect(10, 0, 400, 600));
    runCoverTransition(outgoing);
    vi.advanceTimersByTime(1000);
    expect(animations).toHaveLength(1);
    const [glide] = animations;
    expect(glide.timing).toMatchObject({ duration: 620, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    expect(glide.node.style).toMatchObject({ position: 'fixed', left: '80px', top: '160px', width: '100px', height: '150px' });
    expect(glide.node.children[0].src).toBe(first.artworkUrl);
    expect(glide.frames.map((frame) => frame.offset)).toEqual([0, 0.35, 1]);
    expect(glide.node.element.style.boxShadow).toBe(to.node.style.boxShadow);
    expect(glide.frames[0].transform).toBe(`translate3d(-10px, -35px, 0) scale(2, ${4 / 3})`);
    expect(glide.frames[2].transform).toBe('translate3d(0, 0, 0) scale(1, 1)');
    expect(to.node.style.visibility).toBe('hidden');
    from.destroy();
    expect(captureOutgoingHero()?.rect).toEqual(to.node.rect);
    glide.onfinish?.();
    expect(to.node.style.visibility).toBe('');
    expect(body.children).toHaveLength(0);
    expect(pulses).toEqual([]);
  });

  it('enters and leaves a tilted rock cover at its printed angle without inflating the square', () => {
    mount(first);
    const outgoing = captureOutgoingHero();
    const tilted = mount(first);
    tilted.node.style.rotate = '-4deg';
    runCoverTransition(outgoing);
    expect(animations[0].frames.at(-1)?.transform).toContain(`rotate(-4deg) scale(${squareScaleAtAngle(-4)})`);
    animations[0].onfinish?.();
    const back = captureOutgoingHero();
    mount(first);
    runCoverTransition(back);
    expect(animations[1].frames[0].transform).toContain(`rotate(-4deg) scale(${squareScaleAtAngle(-4)})`);
    expect(animations[1].frames.at(-1)?.transform).toContain('rotate(0deg) scale(1)');
  });

  it('finishes from the visible pose when a layout shift moves the landing area', () => {
    mount(first);
    const outgoing = captureOutgoingHero();
    const { node } = mount(first);
    runCoverTransition(outgoing);
    expect(node.dataset.coverMoving).toBe('');
    node.rect = new Rect(40, 130, 160, 160);
    animations[0].onfinish?.();
    expect(node.dataset.coverMoving).toBeUndefined();
    expect(animations[1].node).toBe(node);
    expect(animations[1].frames[0]).toMatchObject({ translate: '0px -10px', scale: '1.25 1.25' });
    expect(animations[1].frames[1]).toMatchObject({ translate: '0px 0px', scale: '1 1' });
    expect(body.children).toHaveLength(0);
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
    expect(pulses).toEqual([{ position: 0.75, hex: second.hex }]);
    returning.onfinish?.();
    expect(pulses[1]).toEqual({ position: 0.15, hex: first.hex });
    expect(node.style.visibility).toBe('hidden');
    drawing.onfinish?.();
    expect(node.style.visibility).toBe('');
    expect(body.children).toHaveLength(0);
  });

  it('reveals the incoming sleeve if the return finishes before its delayed draw runs', () => {
    mount(first);
    const outgoing = captureOutgoingHero();
    const onLanding = vi.fn();
    const { node } = mount({ ...second, onLanding });
    runCoverTransition(outgoing);
    animations[0].onfinish?.();
    expect(node.style.visibility).toBe('');
    expect(node.dataset.coverMoving).toBeUndefined();
    vi.runAllTimers();
    expect(animations).toHaveLength(1);
    expect(onLanding.mock.calls).toEqual([['pending'], ['landed']]);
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

  it('keeps a homebound cover flying and never launches a cover that was not drawn yet', () => {
    const from = mount(first);
    const outgoing = captureOutgoingHero();
    const to = mount(second);
    from.node.inert = true;
    runCoverTransition(outgoing);
    vi.advanceTimersByTime(50);
    const interrupted = captureOutgoingHero();
    to.node.inert = true;
    runCoverTransition(interrupted);
    vi.runAllTimers();
    const [returning] = animations;
    expect(animations).toHaveLength(1);
    expect(returning.cancel).not.toHaveBeenCalled();
    expect(body.children).toEqual([returning.node]);
    expect(to.node.style.visibility).toBe('hidden');
    expect(pulses).toEqual([]);
    returning.onfinish?.();
    expect(from.node.style.visibility).toBe('');
    expect(body.children).toHaveLength(0);
    expect(pulses).toEqual([{ position: 0.15, hex: first.hex }]);
  });

  it('releases a moving cover when a different song gains focus before landing', () => {
    mount(first);
    const outgoing = captureOutgoingHero();
    const target = mount(first);
    runCoverTransition(outgoing);
    const glide = animations[0];
    glide.node.rect = new Rect(10, 70, 180, 180);
    target.update(second);
    expect(glide.cancel).toHaveBeenCalledOnce();
    expect(body.children).toHaveLength(0);
    expect(target.node.style.visibility).toBe('');
    expect(target.node.dataset.coverMoving).toBeUndefined();
    expect(animations[1].node).toBe(target.node);
    expect(captureOutgoingHero()?.key).toBe(second.key);
  });

  it('does not draw an old sleeve after the rack moves during a pending entrance', () => {
    const target = mount(first);
    runCoverTransition(null);
    target.update({ ...first, disabled: true });
    vi.runAllTimers();
    expect(body.children).toHaveLength(0);
    expect(target.node.style.visibility).toBe('');
    expect(animations.every(animation => animation.node === target.node)).toBe(true);
  });

  it('hands a moving sleeve to its page when a drag begins mid-flight', () => {
    const landed = vi.fn();
    const { node } = mount({ ...first, onLanding: landed });
    runCoverTransition(null);
    vi.advanceTimersByTime(80);
    const draw = animations[0];
    draw.node.rect = new Rect(10, 25, 100, 100);
    draw.node.opacity = '0.8';
    carryCoverWithFrame();
    carryCoverWithFrame();
    expect(draw.cancel).toHaveBeenCalledOnce();
    expect(node.style.visibility).toBe('');
    expect(body.children).toHaveLength(0);
    expect(animations).toHaveLength(2);
    expect(animations[1].node).toBe(node);
    expect(animations[1].frames[0]).toMatchObject({ translate: '-60px -125px', scale: '0.5 0.5', opacity: 0.8 });
    expect(landed.mock.calls).toEqual([['pending'], ['landed']]);
  });

  it('hands the current angle to a tilted sleeve without applying its transform twice', () => {
    vi.stubGlobal('DOMMatrixReadOnly', class {
      a = 1;
      b = -1;
    });
    const { node } = mount(first);
    node.style.transform = 'matrix(1, -1, 1, 1, 0, 0)';
    runCoverTransition(null);
    vi.advanceTimersByTime(80);
    animations[0].node.style.rotate = '-15deg';
    carryCoverWithFrame();
    const settle = animations[1];
    expect(settle.node).toBe(node);
    expect(settle.frames[0].rotate).toBe('30deg');
    expect(settle.frames[1].rotate).toBe('0deg');
  });

  it('cancels a queued ribbon drop when the user has already grabbed the page', () => {
    const { node } = mount(first);
    runCoverTransition(null);
    carryCoverWithFrame();
    vi.runAllTimers();
    expect(node.style.visibility).toBe('');
    expect(animations.map(animation => animation.node)).toEqual([node]);
    expect(body.children).toHaveLength(0);
    expect(pulses).toEqual([]);
  });

  it('sends a cover home from where its draw was interrupted', () => {
    const from = mount(first);
    const outgoing = captureOutgoingHero();
    const to = mount(second);
    from.node.inert = true;
    runCoverTransition(outgoing);
    vi.advanceTimersByTime(250);
    const [returning, drawing] = animations;
    drawing.node.rect = new Rect(150, 30, 60, 60);
    const interrupted = captureOutgoingHero();
    to.node.inert = true;
    runCoverTransition(interrupted);
    const homing = animations[2];
    expect(returning.cancel).not.toHaveBeenCalled();
    expect(drawing.cancel).toHaveBeenCalledOnce();
    expect(body.children).toEqual([returning.node, homing.node]);
    expect(homing.timing.duration).toBe(460);
    expect(homing.node.style).toMatchObject({ left: '150px', top: '30px', width: '60px' });
    expect(to.node.style.visibility).toBe('hidden');
    homing.onfinish?.();
    expect(to.node.style.visibility).toBe('');
    expect(pulses).toEqual([{ position: 0.75, hex: second.hex }, { position: 0.75, hex: second.hex }]);
  });

  it('turns a homebound cover around when the turn reverses', () => {
    const back = mount(first);
    const outgoing = captureOutgoingHero();
    const ahead = mount(second);
    runCoverTransition(outgoing);
    vi.advanceTimersByTime(200);
    const [returning, drawing] = animations;
    Object.assign(returning.node, { rect: new Rect(30, 20, 80, 80), opacity: '0.4' });
    const reversing = captureOutgoingHero();
    ahead.node.inert = true;
    runCoverTransition(reversing);
    const [glide, homing] = animations.slice(2);
    expect(returning.cancel).toHaveBeenCalledOnce();
    expect(drawing.cancel).toHaveBeenCalledOnce();
    expect(glide.timing.duration).toBe(620);
    expect(glide.node.children[0].src).toBe(first.artworkUrl);
    expect(glide.frames[0].transform).toBe('translate3d(-50px, -140px, 0) scale(0.4, 0.4)');
    expect(glide.frames[0].opacity).toBe(0.4);
    expect(homing.timing.duration).toBe(460);
    expect(body.children).toEqual([glide.node, homing.node]);
    expect(back.node.style.visibility).toBe('hidden');
    glide.onfinish?.();
    expect(back.node.style.visibility).toBe('');
    expect(pulses).toEqual([{ position: 0.75, hex: second.hex }]);
  });

  it('replaces a mid-draw cover with one glide from where it is when the next page reuses it', () => {
    const old = mount(first);
    const outgoing = captureOutgoingHero();
    const middle = mount(second);
    runCoverTransition(outgoing);
    vi.advanceTimersByTime(200);
    expect(middle.node.style.visibility).toBe('hidden');
    const [returning, drawing] = animations;
    drawing.node.rect = new Rect(60, 40, 50, 50);
    const next = captureOutgoingHero();
    const last = mount(second);
    runCoverTransition(next);
    const glide = animations[2];
    expect(returning.cancel).not.toHaveBeenCalled();
    expect(drawing.cancel).toHaveBeenCalledOnce();
    expect(old.node.style.visibility).toBe('hidden');
    expect(body.children).toEqual([returning.node, glide.node]);
    expect(glide.timing.duration).toBe(620);
    expect(glide.frames[0].transform).toBe('translate3d(-35px, -135px, 0) scale(0.25, 0.25)');
    expect(last.node.style.visibility).toBe('hidden');
    glide.onfinish?.();
    returning.onfinish?.();
    expect(last.node.style.visibility).toBe('');
    expect(middle.node.style.visibility).toBe('');
    expect(old.node.style.visibility).toBe('');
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
    expect(pulses).toEqual([{ position: 0.75, hex: second.hex }]);
  });
});
