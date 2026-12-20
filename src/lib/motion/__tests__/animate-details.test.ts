import { afterEach, expect, it, vi } from 'vitest';
import { animateDetails } from '../animate-details';

function disclosure(open = false) {
  const animations: Array<{ height: string[]; cancel: () => void; onfinish?: () => void }> = [];
  const attributes = new Set<string>();
  const panel = {
    open,
    get offsetHeight() { return this.open ? 218 : 46; },
    removeAttribute(key: string) { attributes.delete(key); },
    toggleAttribute(key: string, active: boolean) { if (active) attributes.add(key); else attributes.delete(key); },
    animate({ height }: { height: string[] }) {
      const animation = { height, cancel: vi.fn() };
      animations.push(animation);
      return animation;
    },
  };
  const summary = Object.assign(new EventTarget(), { closest: () => panel, offsetHeight: 46 });
  const destroy = animateDetails(summary as unknown as HTMLElement);
  const click = () => summary.dispatchEvent(new Event('click', { cancelable: true }));
  return { panel, animations, attributes, click, destroy };
}

afterEach(() => vi.unstubAllGlobals());

it('measures the natural height and keeps the content visible through collapse', () => {
  const { panel, animations, attributes, click } = disclosure();
  click();
  expect(animations[0].height).toEqual(['46px', '218px']);
  animations[0].onfinish?.();
  click();
  expect(animations[1].height).toEqual(['218px', '46px']);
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
  expect(animations[0].cancel).toHaveBeenCalledOnce();
  animations[0].onfinish?.();
  expect(panel.open).toBe(true);
  destroy?.();
  expect(animations[1].cancel).toHaveBeenCalledOnce();
  expect(click()).toBe(true);
  expect(animations).toHaveLength(2);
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
