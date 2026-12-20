import { afterEach, describe, expect, it, vi } from 'vitest';
import { concreteThemeColor, syncThemeColor } from '../theme-color';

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

  it('does not replace browser metadata for an unchanged palette', () => {
    const doc = installDocument();
    syncThemeColor('#334455', true);
    const theme = doc.head.named('theme-color')[0];
    const status = doc.head.named('apple-mobile-web-app-status-bar-style')[0];
    syncThemeColor('#345', true);
    expect(doc.head.named('theme-color')[0]).toBe(theme);
    expect(doc.head.named('apple-mobile-web-app-status-bar-style')[0]).toBe(status);
  });

  it('keeps the most recent focus color on both edges through rapid navigation', () => {
    const doc = installDocument();
    syncThemeColor('#4d5b3a', true);
    syncThemeColor('#c08c31', false);
    syncThemeColor('#101418', true);
    syncThemeColor('#e4dccb', false);
    expect(doc.head.named('theme-color')).toHaveLength(1);
    expect(doc.head.named('theme-color')[0].getAttribute('content')).toBe('#e4dccb');
    expect(doc.documentElement.style.getPropertyValue('--bg')).toBe('#e4dccb');
    expect(doc.documentElement.style.backgroundColor).toBe('#e4dccb');
    expect(doc.body.style.backgroundColor).toBe('#e4dccb');
    expect(doc.documentElement.style.colorScheme).toBe('light');
  });

  it('updates the scheme independently of the color', () => {
    const doc = installDocument();
    syncThemeColor('#808080', false);
    const theme = doc.head.named('theme-color')[0];
    syncThemeColor('#808080', true);
    expect(doc.head.named('theme-color')[0]).toBe(theme);
    expect(doc.documentElement.style.colorScheme).toBe('dark');
    expect(doc.head.named('apple-mobile-web-app-status-bar-style')[0].getAttribute('content')).toBe('black-translucent');
  });

  it('removes duplicate metadata even when the first entry already matches', () => {
    const doc = installDocument();
    seedMeta(doc.head, 'theme-color', '#4d5b3a');
    seedMeta(doc.head, 'theme-color', '#ffffff');
    syncThemeColor('#4d5b3a', true);
    expect(doc.head.named('theme-color')).toHaveLength(1);
    expect(doc.head.named('theme-color')[0].getAttribute('content')).toBe('#4d5b3a');
  });
});
