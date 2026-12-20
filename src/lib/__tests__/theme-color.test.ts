import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { concreteThemeColor, scheduleThemeColorRefresh, syncThemeColor } from '../theme-color';

class FakeMeta {
  readonly attributes = new Map<string, string>();
  constructor(private readonly head: FakeHead) {}
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  remove() {
    this.head.nodes = this.head.nodes.filter((node) => node !== this);
  }
}

class FakeHead {
  nodes: FakeMeta[] = [];
  append(node: FakeMeta) {
    this.nodes.push(node);
  }
  named(name: string) {
    return this.nodes.filter((node) => node.getAttribute('name') === name);
  }
}

function fakeStyle() {
  const properties = new Map<string, string>();
  return {
    colorScheme: '',
    backgroundColor: '',
    transition: '',
    setProperty: (name: string, value: string) => properties.set(name, value),
    getPropertyValue: (name: string) => properties.get(name) ?? '',
  };
}

function installDocument() {
  const head = new FakeHead();
  const documentElement = { style: fakeStyle() };
  const body = { style: fakeStyle() };
  const doc = {
    head,
    documentElement,
    body,
    createElement: () => new FakeMeta(head),
    querySelectorAll: (selector: string) => head.named(selector.match(/name="([^"]+)"/)?.[1] ?? ''),
  };
  vi.stubGlobal('document', doc);
  return doc;
}

function seedMeta(head: FakeHead, name: string, content: string) {
  const meta = new FakeMeta(head);
  meta.setAttribute('name', name);
  meta.setAttribute('content', content);
  head.append(meta);
  return meta;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('concreteThemeColor', () => {
  it('expands shorthand and lowercases hex', () => {
    expect(concreteThemeColor('#ABC')).toBe('#aabbcc');
    expect(concreteThemeColor(' #A1B2C3 ')).toBe('#a1b2c3');
  });

  it('drops alpha from eight digit hex', () => {
    expect(concreteThemeColor('#11223380')).toBe('#112233');
  });

  it('falls back for values Safari ignores', () => {
    expect(concreteThemeColor('var(--bg)')).toBe('#11100f');
    expect(concreteThemeColor('transparent')).toBe('#11100f');
    expect(concreteThemeColor('', '#FFF')).toBe('#ffffff');
  });
});

describe('syncThemeColor', () => {
  it('toggles color scheme and paints the root with a concrete hex', () => {
    const doc = installDocument();
    syncThemeColor('#F4F0E8', false);
    expect(doc.documentElement.style.colorScheme).toBe('light');
    expect(doc.documentElement.style.getPropertyValue('--bg')).toBe('#f4f0e8');
    expect(doc.documentElement.style.backgroundColor).toBe('#f4f0e8');
    expect(doc.body.style.backgroundColor).toBe('#f4f0e8');
    expect(doc.body.style.transition).toBe('none');

    syncThemeColor('#101820', true);
    expect(doc.documentElement.style.colorScheme).toBe('dark');
    expect(doc.body.style.backgroundColor).toBe('#101820');
  });

  it('replaces every theme-color meta with a single fresh node', () => {
    const doc = installDocument();
    const original = seedMeta(doc.head, 'theme-color', '#11100f');
    seedMeta(doc.head, 'theme-color', '#000000');
    seedMeta(doc.head, 'apple-mobile-web-app-status-bar-style', 'black-translucent');

    syncThemeColor('#336699', false);

    const theme = doc.head.named('theme-color');
    expect(theme).toHaveLength(1);
    expect(theme[0]).not.toBe(original);
    expect(theme[0].getAttribute('content')).toBe('#336699');
    const status = doc.head.named('apple-mobile-web-app-status-bar-style');
    expect(status).toHaveLength(1);
    expect(status[0].getAttribute('content')).toBe('default');

    syncThemeColor('#0a0a0a', true);
    expect(doc.head.named('apple-mobile-web-app-status-bar-style')[0].getAttribute('content')).toBe('black-translucent');
  });
});

describe('scheduleThemeColorRefresh', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 16));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('refreshes at 80ms and 560ms after the first frame', () => {
    const doc = installDocument();
    scheduleThemeColorRefresh('#224466', true);
    vi.advanceTimersByTime(16 + 79);
    expect(doc.head.named('theme-color')).toHaveLength(0);
    vi.advanceTimersByTime(1);
    const first = doc.head.named('theme-color')[0];
    expect(first.getAttribute('content')).toBe('#224466');
    vi.advanceTimersByTime(479);
    expect(doc.head.named('theme-color')[0]).toBe(first);
    vi.advanceTimersByTime(1);
    const second = doc.head.named('theme-color')[0];
    expect(second).not.toBe(first);
    expect(second.getAttribute('content')).toBe('#224466');
    expect(vi.getTimerCount()).toBe(0);
    expect(doc.documentElement.style.colorScheme).toBe('dark');
  });

  it('cancels before the first frame', () => {
    const doc = installDocument();
    const cancel = scheduleThemeColorRefresh('#224466', true);
    cancel();
    vi.runAllTimers();
    expect(doc.head.named('theme-color')).toHaveLength(0);
  });

  it('keeps a newer palette when cancelled between refreshes', () => {
    const doc = installDocument();
    const cancel = scheduleThemeColorRefresh('#224466', true);
    vi.advanceTimersByTime(16 + 80);
    cancel();
    syncThemeColor('#fff', false);
    vi.runAllTimers();
    expect(doc.head.named('theme-color')[0].getAttribute('content')).toBe('#ffffff');
    expect(doc.documentElement.style.colorScheme).toBe('light');
  });

  it('cancels both deferred timers after the first frame', () => {
    const doc = installDocument();
    const cancel = scheduleThemeColorRefresh('#224466', true);
    vi.advanceTimersByTime(16);
    cancel();
    vi.runAllTimers();
    expect(doc.head.named('theme-color')).toHaveLength(0);
  });
});
