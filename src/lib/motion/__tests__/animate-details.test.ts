import { afterEach, expect, it, vi } from 'vitest';
import { animateDetails } from '../animate-details';

function disclosure(open = false) {
  const animations: Array<{ frames: Keyframe[]; reverse: () => void; cancel: () => void; onfinish?: () => void }> = [];
  const attributes = new Set<string>();
  const panel = {
    open,
    children: [] as unknown[],
    removeAttribute(key: string) { attributes.delete(key); },
    toggleAttribute(key: string, active: boolean) { if (active) attributes.add(key); else attributes.delete(key); },
    animate(frames: Keyframe[]) {
      const animation = { frames, reverse: vi.fn(), cancel: vi.fn() };
      animations.push(animation);
      return animation;
    },
  };
  const summary = Object.assign(new EventTarget(), { closest: () => panel, offsetHeight: 46 });
  panel.children.push(summary, { animate: panel.animate });
  const destroy = animateDetails(summary as unknown as HTMLElement);
  const click = () => summary.dispatchEvent(new Event('click', { cancelable: true }));
  return { panel, animations, attributes, click, destroy };
}

afterEach(() => vi.unstubAllGlobals());

it('animates only the content and keeps the content visible through collapse', () => {
  const { panel, animations, attributes, click } = disclosure();
  click();
  expect(animations[0].frames.map(frame => Object.keys(frame))).toEqual([['transform', 'opacity'], ['transform', 'opacity']]);
  animations[0].onfinish?.();
  click();
  expect(panel.open).toBe(true);
  expect(attributes.has('data-closing')).toBe(true);
  animations[1].onfinish?.();
  expect(panel.open).toBe(false);
  expect(attributes.size).toBe(0);
});

it('reverses a closing panel without applying the interrupted completion', () => {
  const { panel, animations, click, destroy } = disclosure(true);
  click();
  click();
  expect(animations[0].reverse).toHaveBeenCalledOnce();
  expect(panel.open).toBe(true);
  destroy?.();
  expect(animations[0].cancel).toHaveBeenCalledOnce();
  expect(click()).toBe(true);
  expect(animations).toHaveLength(1);
});

it('switches immediately when reduced motion is requested', () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
  const { panel, animations, click } = disclosure();
  click();
  expect(panel.open).toBe(true);
  click();
  expect(panel.open).toBe(false);
  expect(animations).toHaveLength(0);
});
