import { expect, it } from 'vitest';
import { comparisonRole } from '../comparison';
import { LOCALE_LIST, t } from '../index';

it.each(LOCALE_LIST)('distinguishes annual ranks from year extremes in $value', ({ value: locale }) => {
  expect(t('slide06.kickerCurrent', undefined, locale)).not.toMatch(/[{}0-9]/);
  expect(comparisonRole(locale, 10, 'earlier')).toContain('#10');
  expect(comparisonRole(locale, 11, 'current')).toContain('#11');
  expect(comparisonRole(locale, 10, 'current')).not.toEqual(comparisonRole(locale, 10, 'earlier'));
  expect(comparisonRole(locale, 10, 'oldest')).not.toContain('#');
  expect(comparisonRole(locale, 11, 'newest')).not.toEqual(comparisonRole(locale, 10, 'oldest'));
});
