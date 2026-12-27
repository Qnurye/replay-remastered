import { afterEach, expect, it, vi } from 'vitest';
import { mountCoverRibbon } from '../landing/ribbon-client';
import type { RibbonInit, RibbonMessage } from '../landing/ribbon-messages';

afterEach(() => vi.unstubAllGlobals());

it.each([true, false])('wakes a touch-only ribbon before any input, preserving animated=%s', animated => {
  const messages: (RibbonInit | RibbonMessage)[] = [];
  class Observer {
    observe() {}
    disconnect() {}
  }
  class RibbonWorker extends EventTarget {
    postMessage(message: RibbonInit | RibbonMessage) { messages.push(message); }
    terminate() {}
  }
  const surface = Object.assign(new EventTarget(), {
    dataset: {}, querySelectorAll: () => [], replaceChildren() {}, append() {},
  }) as unknown as HTMLElement;
  const document = Object.assign(new EventTarget(), {
    hidden: false, createElement: () => ({ style: {}, transferControlToOffscreen: () => ({}) }),
  });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', document);
  vi.stubGlobal('Worker', RibbonWorker);
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('MutationObserver', Observer);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  const client = mountCoverRibbon(surface, { surface, headline: surface, animated });
  try {
    expect(messages[0]).toMatchObject({ type: 'init', animated });
    expect(messages[1]).toEqual({ type: 'awake', value: true });
    client.setCovered(true);
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    client.setCovered(false);
    expect(messages.at(-1)).toEqual({ type: 'awake', value: false });
    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(messages.slice(2)).toEqual([{ type: 'awake', value: false }, { type: 'awake', value: true }]);
    client.setLights(true);
    client.setLights(true);
    client.setLights(false);
    expect(messages.slice(4)).toEqual([{ type: 'lights', value: true }, { type: 'lights', value: false }]);
  } finally {
    client.destroy();
  }
});
