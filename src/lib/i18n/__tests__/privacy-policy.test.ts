import { describe, expect, it } from 'vitest';
import { LOCALE_LIST } from '../messages';
import { privacyPolicy, privacySections } from '../privacy-policy';

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

it('covers exactly the supported locales', () => {
  expect(Object.keys(privacyPolicy).sort()).toEqual(LOCALE_LIST.map(({ value }) => value).sort());
});

describe.each(LOCALE_LIST)('privacy policy in $value', ({ value: locale }) => {
  const policy = privacyPolicy[locale];

  it('fills every field with trimmed, distinct copy', () => {
    const copy = strings(policy);
    expect(copy.length).toBeGreaterThan(20);
    for (const text of copy) expect(text, text).toBe(text.trim());
    expect(copy.every(Boolean)).toBe(true);
    expect(new Set(copy).size).toBe(copy.length);
  });

  it('matches the shape of the English policy', () => {
    const { en } = privacyPolicy;
    expect(policy.device.paragraphs).toHaveLength(en.device.paragraphs.length);
    expect(policy.never.items).toHaveLength(en.never.items.length);
    expect(policy.storage.paragraphs).toHaveLength(en.storage.paragraphs.length);
    expect(policy.analytics.items).toHaveLength(en.analytics.items.length);
  });

  it('discloses the actual data handling', () => {
    expect(policy.device.paragraphs.join(' ')).toMatch(/MusicKit/);
    expect(policy.device.paragraphs.join(' ')).toMatch(/ZIP/);
    expect(policy.storage.paragraphs.join(' ')).toMatch(/localStorage/);
    expect(policy.storage.paragraphs.join(' ')).toMatch(/30/);
    expect(policy.storage.paragraphs.join(' ')).toContain('48');
    expect(policy.analytics.lead).toMatch(/PostHog/);
    expect(policy.analytics.items.join(' ')).toMatch(/30/);
    expect(policy.analytics.optOut).toMatch(/sessionStorage/);
    expect(policy.analytics.optOut).toMatch(/5/);
    expect(policy.analytics.optOut).toMatch(/GPC/);
    expect(policy.analytics.optOut).toMatch(/DNT/);
    expect(policy.independence.trademark).toMatch(/Apple Inc\./);
  });

  it('orders five sections and swaps analytics details for an off notice', () => {
    const measured = privacySections(locale, true);
    const silent = privacySections(locale, false);
    const ids = ['device', 'never', 'storage', 'analytics', 'independence'];

    expect(measured.map(({ id }) => id)).toEqual(ids);
    expect(silent.map(({ id }) => id)).toEqual(ids);
    expect(measured[3]).toMatchObject({ items: policy.analytics.items, note: policy.analytics.optOut });
    expect(silent[3]).toEqual({ id: 'analytics', title: policy.analytics.title, paragraphs: [policy.analytics.off] });
    expect(measured[4].note).toBe(policy.independence.trademark);
  });
});
