import { describe, expect, it } from 'vitest';
import { createScrollLock } from '../scroll-lock';

describe('scroll lock', () => {
  function harness() {
    const events: string[] = [];
    const acquire = createScrollLock(() => {
      events.push('freeze');
      return () => events.push('thaw');
    });
    return { events, acquire };
  }

  it('freezes once for overlapping holders and thaws after the last release', () => {
    const { events, acquire } = harness();
    const closing = acquire();
    const opening = acquire();
    expect(events).toEqual(['freeze']);
    closing();
    expect(events).toEqual(['freeze']);
    opening();
    expect(events).toEqual(['freeze', 'thaw']);
  });

  it('ignores repeated releases from the same holder', () => {
    const { events, acquire } = harness();
    const first = acquire();
    const second = acquire();
    first();
    first();
    expect(events).toEqual(['freeze']);
    second();
    expect(events).toEqual(['freeze', 'thaw']);
  });

  it('freezes again after a full release', () => {
    const { events, acquire } = harness();
    acquire()();
    acquire()();
    expect(events).toEqual(['freeze', 'thaw', 'freeze', 'thaw']);
  });
});
